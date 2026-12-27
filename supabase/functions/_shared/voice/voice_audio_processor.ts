// Processamento de audio em PCM 16-bit mono: ganho, fades (evita cliques),
// pausas/silencio, concatenacao com continuidade, resample e efeitos
// aproximados usados apenas quando o provedor nao oferece o recurso nativo.

export interface PcmPart {
  pcm: Uint8Array;
  rate: number;
  pauseAfterMs?: number;
  gainDb?: number;
  fadeMs?: number;
}

export function pcmToInt16(pcm: Uint8Array): Int16Array {
  const n = Math.floor(pcm.length / 2);
  const out = new Int16Array(n);
  const dv = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true);
  return out;
}

export function int16ToPcm(samples: Int16Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < samples.length; i++) dv.setInt16(i * 2, samples[i], true);
  return out;
}

export function pcmDurationMs(pcm: Uint8Array, rate: number): number {
  const n = Math.floor(pcm.length / 2);
  return rate > 0 ? Math.round((n / rate) * 1000) : 0;
}

export function applyGainDb(pcm: Uint8Array, db: number): Uint8Array {
  if (!pcm.length || !Number.isFinite(db) || Math.abs(db) < 0.05) return pcm;
  const mul = Math.pow(10, db / 20);
  const s = pcmToInt16(pcm);
  for (let i = 0; i < s.length; i++) {
    s[i] = Math.max(-32768, Math.min(32767, Math.round(s[i] * mul)));
  }
  return int16ToPcm(s);
}

export function applyFadeInOut(pcm: Uint8Array, rate: number, ms = 12): Uint8Array {
  const n = Math.floor(pcm.length / 2);
  const fadeSamples = Math.min(Math.floor(n / 2), Math.round((rate * Math.max(0, ms)) / 1000));
  if (fadeSamples <= 1) return pcm;
  const s = pcmToInt16(pcm);
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    s[i] = Math.round(s[i] * g);
    s[n - 1 - i] = Math.round(s[n - 1 - i] * g);
  }
  return int16ToPcm(s);
}

export function makeSilence(ms: number, rate: number): Uint8Array {
  const samples = Math.max(0, Math.round((rate * Math.max(0, ms)) / 1000));
  return new Uint8Array(samples * 2);
}

export function resamplePcm16Mono(pcm: Uint8Array, fromRate: number, toRate: number): Uint8Array {
  if (fromRate === toRate || fromRate <= 0 || toRate <= 0) return pcm;
  const inN = Math.floor(pcm.length / 2);
  if (inN <= 1) return pcm;
  const outN = Math.max(1, Math.round((inN * toRate) / fromRate));
  const src = pcmToInt16(pcm);
  const dst = new Int16Array(outN);
  const ratio = (inN - 1) / Math.max(1, outN - 1);
  for (let i = 0; i < outN; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(inN - 1, i0 + 1);
    const frac = pos - i0;
    dst[i] = Math.max(-32768, Math.min(32767, Math.round(src[i0] * (1 - frac) + src[i1] * frac)));
  }
  return int16ToPcm(dst);
}

/** Muda o tom por semitons via reamostragem (altera tambem a duracao).
 *  Usado apenas como alternativa aproximada quando o provedor nao tem controle de pitch. */
export function pitchShiftResample(pcm: Uint8Array, semitones: number): Uint8Array {
  if (!pcm.length || !Number.isFinite(semitones) || Math.abs(semitones) < 0.05) return pcm;
  const factor = Math.pow(2, semitones / 12);
  const inN = Math.floor(pcm.length / 2);
  const outN = Math.max(1, Math.round(inN / factor));
  const src = pcmToInt16(pcm);
  const dst = new Int16Array(outN);
  const ratio = (inN - 1) / Math.max(1, outN - 1);
  for (let i = 0; i < outN; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(inN - 1, i0 + 1);
    const frac = pos - i0;
    dst[i] = Math.max(-32768, Math.min(32767, Math.round(src[i0] * (1 - frac) + src[i1] * frac)));
  }
  return int16ToPcm(dst);
}

/** Efeito aproximado de sussurro: reduz graves (high-pass simples) e volume.
 *  Nao substitui um sussurro real; usar somente quando o provedor nao suporta. */
export function whisperApprox(pcm: Uint8Array, rate: number): Uint8Array {
  if (!pcm.length) return pcm;
  const s = pcmToInt16(pcm);
  const out = new Int16Array(s.length);
  const rc = 1 / (2 * Math.PI * 180);
  const dt = 1 / Math.max(1, rate);
  const alpha = rc / (rc + dt);
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < s.length; i++) {
    const x = s[i];
    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(y * 0.62)));
  }
  return int16ToPcm(out);
}

/** Normaliza o pico do PCM com limite seguro de ganho e soft-limiter suave
 *  (evita clipagem e uniformiza o volume entre segmentos e provedores). */
export function normalizePcmSafe(pcm: Uint8Array, targetPeak = 0.88, maxGainDb = 9): Uint8Array {
  if (!pcm.length) return pcm;
  const s = pcmToInt16(pcm);
  let peak = 0;
  for (let i = 0; i < s.length; i++) {
    const a = Math.abs(s[i]);
    if (a > peak) peak = a;
  }
  if (peak < 64) return pcm; // silencio ou ruido muito baixo: nao amplifica ruido
  const maxMul = Math.pow(10, Math.max(0, maxGainDb) / 20);
  const desiredPeak = Math.max(0.2, Math.min(0.95, targetPeak)) * 32767;
  const mul = Math.min(maxMul, desiredPeak / peak);
  if (Math.abs(mul - 1) < 0.04) return pcm;
  const out = new Int16Array(s.length);
  for (let i = 0; i < s.length; i++) {
    let v = (s[i] * mul) / 32767;
    // Soft-limiter acima de 0.92 para evitar distorcao dura
    if (v > 0.92) v = 0.92 + 0.08 * Math.tanh((v - 0.92) / 0.08);
    else if (v < -0.92) v = -0.92 + 0.08 * Math.tanh((v + 0.92) / 0.08);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }
  return int16ToPcm(out);
}

export function concatPcmWithPauses(parts: PcmPart[]): { pcm: Uint8Array; rate: number } {
  const valid = parts.filter((p) => p && p.pcm && p.pcm.length);
  if (!valid.length) return { pcm: new Uint8Array(0), rate: 24000 };
  const rate = valid[0].rate || 24000;
  const chunks: Uint8Array[] = [];
  for (const p of valid) {
    let pcm = p.rate && p.rate !== rate ? resamplePcm16Mono(p.pcm, p.rate, rate) : p.pcm;
    if (p.gainDb) pcm = applyGainDb(pcm, p.gainDb);
    pcm = applyFadeInOut(pcm, rate, p.fadeMs ?? 12);
    chunks.push(pcm);
    const pause = Math.max(0, Math.min(3000, Math.round(p.pauseAfterMs || 0)));
    if (pause >= 30) chunks.push(makeSilence(pause, rate));
  }
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return { pcm: out, rate };
}
