// Codificador PCM -> OGG/Opus para mensagens de voz nativas do WhatsApp.
// Usa libopus-wasm (MIT, vendorizado em ./vendor/libopus) e um muxer Ogg proprio.
import { Application, createEncoder, loadLibopus, Signal } from './vendor/libopus/index.js';

const RATE_48K = 48000;
const ALLOWED_RATES = new Set([8000, 12000, 16000, 24000, 48000]);

let libopusPromise: Promise<unknown> | null = null;
function ensureLibopus(): Promise<unknown> {
  if (!libopusPromise) libopusPromise = loadLibopus();
  return libopusPromise;
}

function writeU32LE(buf: Uint8Array, off: number, v: number): void {
  buf[off] = v & 0xff;
  buf[off + 1] = (v >>> 8) & 0xff;
  buf[off + 2] = (v >>> 16) & 0xff;
  buf[off + 3] = (v >>> 24) & 0xff;
}

function writeU16LE(buf: Uint8Array, off: number, v: number): void {
  buf[off] = v & 0xff;
  buf[off + 1] = (v >>> 8) & 0xff;
}

function writeI64LE(buf: Uint8Array, off: number, value: number | bigint): void {
  let x = BigInt(value);
  if (x < 0n) x = (1n << 64n) + x;
  writeU32LE(buf, off, Number(x & 0xffffffffn));
  writeU32LE(buf, off + 4, Number((x >> 32n) & 0xffffffffn));
}

// CRC-32 do Ogg: polinomio 0x04C11DB7, sem reflexao, init 0, xor final 0.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) {
      r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1);
    }
    t[i] = r >>> 0;
  }
  return t;
})();

function oggCrc(data: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < data.length; i++) {
    crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ data[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

function lacingFor(len: number): number[] {
  const out: number[] = [];
  let rem = len;
  while (rem >= 255) {
    out.push(255);
    rem -= 255;
  }
  out.push(rem);
  return out;
}

function buildPage(
  packets: Uint8Array[],
  granule: number | bigint,
  headerType: number,
  serial: number,
  seq: number,
): Uint8Array {
  const lacing: number[] = [];
  let payloadLen = 0;
  for (const p of packets) {
    const l = lacingFor(p.length);
    for (const v of l) lacing.push(v);
    payloadLen += p.length;
  }
  if (lacing.length > 255) throw new Error('pagina Ogg excede 255 segmentos');
  const page = new Uint8Array(27 + lacing.length + payloadLen);
  page[0] = 0x4f; // O
  page[1] = 0x67; // g
  page[2] = 0x67; // g
  page[3] = 0x53; // S
  page[4] = 0; // versao
  page[5] = headerType & 0xff;
  writeI64LE(page, 6, granule);
  writeU32LE(page, 14, serial);
  writeU32LE(page, 18, seq);
  writeU32LE(page, 22, 0); // CRC zerado durante o calculo
  page[26] = lacing.length;
  for (let i = 0; i < lacing.length; i++) page[27 + i] = lacing[i];
  let off = 27 + lacing.length;
  for (const p of packets) {
    page.set(p, off);
    off += p.length;
  }
  const crc = oggCrc(page);
  writeU32LE(page, 22, crc);
  return page;
}

function buildOpusHead(channels: number, preSkip: number, inputRate: number): Uint8Array {
  const h = new Uint8Array(19);
  h.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0); // "OpusHead"
  h[8] = 1; // versao
  h[9] = channels & 0xff;
  writeU16LE(h, 10, Math.max(0, Math.min(65535, preSkip)));
  writeU32LE(h, 12, inputRate >>> 0);
  writeU16LE(h, 16, 0); // output gain
  h[18] = 0; // channel mapping family 0 (mono)
  return h;
}

function buildOpusTags(vendor = 'CanalQb'): Uint8Array {
  const v = new TextEncoder().encode(vendor);
  const out = new Uint8Array(8 + 4 + v.length + 4);
  out.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0); // "OpusTags"
  writeU32LE(out, 8, v.length);
  out.set(v, 12);
  writeU32LE(out, 12 + v.length, 0); // sem comentarios
  return out;
}

function randomSerial(): number {
  try {
    const b = new Uint8Array(4);
    crypto.getRandomValues(b);
    return (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
  } catch (_) {
    return (Date.now() ^ 0x5a17c0de) >>> 0;
  }
}

/** Reamostra PCM 16-bit mono por interpolacao linear (usado so se a taxa nao for suportada pelo Opus). */
export function resamplePcm16(pcm: Uint8Array, fromRate: number, toRate: number): Uint8Array {
  if (fromRate === toRate || fromRate <= 0 || toRate <= 0) return pcm;
  const inN = Math.floor(pcm.length / 2);
  if (inN <= 1) return pcm;
  const outN = Math.max(1, Math.round(inN * toRate / fromRate));
  const src = new Int16Array(inN);
  const dv = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i < inN; i++) src[i] = dv.getInt16(i * 2, true);
  const dst = new Int16Array(outN);
  const ratio = (inN - 1) / Math.max(1, outN - 1);
  for (let i = 0; i < outN; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(inN - 1, i0 + 1);
    const frac = pos - i0;
    dst[i] = Math.max(-32768, Math.min(32767, Math.round(src[i0] * (1 - frac) + src[i1] * frac)));
  }
  return new Uint8Array(dst.buffer);
}

/**
 * Codifica PCM 16-bit little-endian mono em um arquivo OGG/Opus valido (voz, mono, 20 ms/frame).
 * O resultado e aceito pelo WhatsApp como mensagem de voz nativa (audio/ogg + voice: true).
 */
export async function encodePcmToOggOpus(
  pcm: Uint8Array,
  inputRate = 24000,
  opts?: { bitrate?: number; complexity?: number },
): Promise<Uint8Array> {
  if (!pcm || pcm.length < 2) throw new Error('PCM vazio');
  let rate = Math.round(Number(inputRate) || 24000);
  let pcmUse = pcm;
  if (!ALLOWED_RATES.has(rate)) {
    pcmUse = resamplePcm16(pcm, rate, 24000);
    rate = 24000;
  }
  if (pcmUse.length % 2 === 1) pcmUse = pcmUse.subarray(0, pcmUse.length - 1);
  const sampleCount = Math.floor(pcmUse.length / 2);
  if (!sampleCount) throw new Error('PCM sem amostras');

  await ensureLibopus();
  const encoder = await createEncoder({
    application: Application.Voip,
    sampleRate: rate as 8000 | 12000 | 16000 | 24000 | 48000,
    channels: 1,
    bitrate: Math.max(16000, Math.min(64000, opts?.bitrate ?? 24000)),
    complexity: Math.max(0, Math.min(10, opts?.complexity ?? 5)),
    signal: Signal.Voice,
    vbr: true,
    fec: false,
    dtx: false,
  });
  let packets: Uint8Array[] = [];
  let frameSize = 0;
  let preSkip48 = 0;
  try {
    frameSize = encoder.frameSize || 480;
    const lookahead = typeof encoder.getLookahead === 'function' ? encoder.getLookahead() : 0;
    preSkip48 = Math.max(0, Math.round((Number(lookahead) || 0) * RATE_48K / rate));
    const samples = new Int16Array(sampleCount);
    const dv = new DataView(pcmUse.buffer, pcmUse.byteOffset, pcmUse.byteLength);
    for (let i = 0; i < sampleCount; i++) samples[i] = dv.getInt16(i * 2, true);
    const totalFrames = Math.ceil(sampleCount / frameSize);
    const padded = new Int16Array(totalFrames * frameSize);
    padded.set(samples);
    const frames: Int16Array[] = [];
    for (let i = 0; i < padded.length; i += frameSize) frames.push(padded.subarray(i, i + frameSize));
    packets = encoder.encodeFrames(frames);
  } finally {
    try { encoder.free(); } catch (_) { /* ignore */ }
  }
  if (!packets.length) throw new Error('libopus nao gerou pacotes');

  const serial = randomSerial();
  const pages: Uint8Array[] = [];
  let seq = 0;
  pages.push(buildPage([buildOpusHead(1, preSkip48, rate)], 0, 0x02, serial, seq++));
  pages.push(buildPage([buildOpusTags('CanalQb')], 0, 0x00, serial, seq++));

  const samplesPerPacket48 = Math.round(frameSize * RATE_48K / rate);
  const exactSamples48 = Math.round(sampleCount * RATE_48K / rate);
  const MAX_PAYLOAD = 8000;
  let group: Uint8Array[] = [];
  let groupSegs = 0;
  let groupBytes = 0;
  let packetsDone = 0;

  const flush = (isLast: boolean) => {
    if (!group.length) return;
    const granule = preSkip48 + (isLast ? exactSamples48 : packetsDone * samplesPerPacket48);
    pages.push(buildPage(group, granule, isLast ? 0x04 : 0x00, serial, seq++));
    group = [];
    groupSegs = 0;
    groupBytes = 0;
  };

  for (let i = 0; i < packets.length; i++) {
    const p = packets[i];
    const segs = Math.floor(p.length / 255) + 1;
    if (group.length && (groupSegs + segs > 255 || groupBytes + p.length > MAX_PAYLOAD)) {
      flush(false);
    }
    group.push(p);
    groupSegs += segs;
    groupBytes += p.length;
    packetsDone = i + 1;
  }
  flush(true);

  const total = pages.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of pages) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
