// festive_audio.ts: gera vinheta musical festiva curta (abertura + encerramento suave)
// em PCM 16-bit mono para envolver mensagens de audio comemorativas do WhatsApp,
// garantindo sonoridade festiva autentica sem dependencias externas nem falhas de rede.

import type { FestiveTheme } from '../phone_region.ts';
import { int16ToPcm, pcmToInt16 } from './voice_audio_processor.ts';

interface NoteEvent {
  startSec: number;
  durSec: number;
  freqHz: number;
  amp: number;
  bright?: number; // brilho harmonico (0.15..0.55)
}

function renderChimeNotes(notes: NoteEvent[], totalSec: number, rate: number): Int16Array {
  const n = Math.max(1, Math.round(totalSec * rate));
  const mix = new Float32Array(n);

  for (const ev of notes) {
    const startIdx = Math.max(0, Math.round(ev.startSec * rate));
    const len = Math.max(1, Math.round(ev.durSec * rate));
    const endIdx = Math.min(n, startIdx + len);
    const bright = ev.bright ?? 0.3;
    const attackSamples = Math.max(1, Math.round(0.012 * rate));

    for (let i = startIdx; i < endIdx; i++) {
      const k = i - startIdx;
      const t = k / rate;
      const envAttack = k < attackSamples ? k / attackSamples : 1;
      const envDecay = Math.exp(-t * (4.2 / Math.max(0.18, ev.durSec)));
      const env = envAttack * envDecay;
      const w = 2 * Math.PI * ev.freqHz * t;
      // Timbre quente tipo celesta/marimba festiva (fundamental + 2a + 3a harmonica suave)
      const s =
        Math.sin(w) * 0.72 +
        Math.sin(w * 2) * (0.22 * bright * 2) +
        Math.sin(w * 3) * (0.09 * bright * 2);
      mix[i] += s * ev.amp * env;
    }
  }

  // Soft-clipping musical suave e fade-out nos ultimos 40 ms
  const out = new Int16Array(n);
  const fadeOut = Math.min(n, Math.round(0.04 * rate));
  for (let i = 0; i < n; i++) {
    let v = Math.tanh(mix[i] * 1.15);
    if (i >= n - fadeOut) v *= (n - i) / Math.max(1, fadeOut);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 21000)));
  }
  return out;
}

function buildIntroNotes(theme: FestiveTheme): { notes: NoteEvent[]; totalSec: number } {
  switch (theme) {
    case 'ano_novo':
      // Fanfarra cintilante ascendente de virada (C5-E5-G5-B5-C6 + acorde final luminoso)
      return {
        totalSec: 1.55,
        notes: [
          { startSec: 0.00, durSec: 0.42, freqHz: 523.25, amp: 0.34, bright: 0.42 },
          { startSec: 0.14, durSec: 0.42, freqHz: 659.25, amp: 0.34, bright: 0.44 },
          { startSec: 0.28, durSec: 0.44, freqHz: 783.99, amp: 0.36, bright: 0.46 },
          { startSec: 0.42, durSec: 0.48, freqHz: 987.77, amp: 0.35, bright: 0.48 },
          { startSec: 0.58, durSec: 0.92, freqHz: 1046.50, amp: 0.38, bright: 0.50 },
          { startSec: 0.58, durSec: 0.90, freqHz: 523.25, amp: 0.20, bright: 0.25 },
          { startSec: 0.58, durSec: 0.90, freqHz: 659.25, amp: 0.18, bright: 0.25 },
          { startSec: 0.58, durSec: 0.90, freqHz: 783.99, amp: 0.18, bright: 0.25 },
        ],
      };
    case 'natal':
      // Arpejo caloroso de sinos natalinos (G4-B4-D5-G5-F#5-G5)
      return {
        totalSec: 1.60,
        notes: [
          { startSec: 0.00, durSec: 0.45, freqHz: 392.00, amp: 0.30, bright: 0.48 },
          { startSec: 0.18, durSec: 0.45, freqHz: 493.88, amp: 0.32, bright: 0.50 },
          { startSec: 0.36, durSec: 0.45, freqHz: 587.33, amp: 0.34, bright: 0.52 },
          { startSec: 0.54, durSec: 0.55, freqHz: 783.99, amp: 0.36, bright: 0.55 },
          { startSec: 0.76, durSec: 0.80, freqHz: 987.77, amp: 0.28, bright: 0.55 },
          { startSec: 0.76, durSec: 0.80, freqHz: 587.33, amp: 0.20, bright: 0.30 },
          { startSec: 0.76, durSec: 0.80, freqHz: 392.00, amp: 0.18, bright: 0.22 },
        ],
      };
    case 'junino':
      // Motivo alegre nordestino/sanfona-marimba (D5-F#5-A5-B5-A5-D6)
      return {
        totalSec: 1.45,
        notes: [
          { startSec: 0.00, durSec: 0.28, freqHz: 587.33, amp: 0.34, bright: 0.35 },
          { startSec: 0.16, durSec: 0.28, freqHz: 739.99, amp: 0.34, bright: 0.35 },
          { startSec: 0.32, durSec: 0.28, freqHz: 880.00, amp: 0.36, bright: 0.38 },
          { startSec: 0.48, durSec: 0.26, freqHz: 987.77, amp: 0.34, bright: 0.38 },
          { startSec: 0.64, durSec: 0.78, freqHz: 1174.66, amp: 0.34, bright: 0.42 },
          { startSec: 0.64, durSec: 0.76, freqHz: 587.33, amp: 0.22, bright: 0.22 },
          { startSec: 0.64, durSec: 0.76, freqHz: 880.00, amp: 0.18, bright: 0.22 },
        ],
      };
    case 'carnaval':
      // Sincope festiva brasileira animada
      return {
        totalSec: 1.40,
        notes: [
          { startSec: 0.00, durSec: 0.24, freqHz: 523.25, amp: 0.34, bright: 0.40 },
          { startSec: 0.14, durSec: 0.22, freqHz: 659.25, amp: 0.34, bright: 0.42 },
          { startSec: 0.30, durSec: 0.22, freqHz: 783.99, amp: 0.36, bright: 0.42 },
          { startSec: 0.44, durSec: 0.24, freqHz: 880.00, amp: 0.36, bright: 0.44 },
          { startSec: 0.62, durSec: 0.72, freqHz: 1046.50, amp: 0.36, bright: 0.46 },
          { startSec: 0.62, durSec: 0.72, freqHz: 659.25, amp: 0.22, bright: 0.26 },
        ],
      };
    case 'pascoa':
      // Arpejo sereno e luminoso de harpa/sino suave
      return {
        totalSec: 1.45,
        notes: [
          { startSec: 0.00, durSec: 0.55, freqHz: 440.00, amp: 0.26, bright: 0.28 },
          { startSec: 0.22, durSec: 0.55, freqHz: 554.37, amp: 0.28, bright: 0.30 },
          { startSec: 0.44, durSec: 0.55, freqHz: 659.25, amp: 0.30, bright: 0.32 },
          { startSec: 0.66, durSec: 0.75, freqHz: 880.00, amp: 0.30, bright: 0.35 },
          { startSec: 0.66, durSec: 0.75, freqHz: 440.00, amp: 0.16, bright: 0.20 },
        ],
      };
    case 'estadual':
    case 'celebracao':
    default:
      // Vinheta celebrativa calorosa brasileira (F4-A4-C5-F5 com acorde acolhedor)
      return {
        totalSec: 1.45,
        notes: [
          { startSec: 0.00, durSec: 0.38, freqHz: 440.00, amp: 0.30, bright: 0.34 },
          { startSec: 0.16, durSec: 0.38, freqHz: 523.25, amp: 0.32, bright: 0.36 },
          { startSec: 0.32, durSec: 0.42, freqHz: 659.25, amp: 0.34, bright: 0.38 },
          { startSec: 0.50, durSec: 0.90, freqHz: 783.99, amp: 0.34, bright: 0.40 },
          { startSec: 0.50, durSec: 0.90, freqHz: 523.25, amp: 0.20, bright: 0.24 },
          { startSec: 0.50, durSec: 0.90, freqHz: 659.25, amp: 0.18, bright: 0.24 },
        ],
      };
  }
}

function buildOutroNotes(theme: FestiveTheme): { notes: NoteEvent[]; totalSec: number } {
  const high = theme === 'natal' ? 987.77 : (theme === 'junino' ? 1174.66 : 1046.50);
  const mid = theme === 'natal' ? 783.99 : (theme === 'junino' ? 880.00 : 783.99);
  const root = theme === 'natal' ? 587.33 : (theme === 'junino' ? 587.33 : 523.25);
  return {
    totalSec: 1.05,
    notes: [
      { startSec: 0.00, durSec: 0.32, freqHz: root, amp: 0.24, bright: 0.34 },
      { startSec: 0.14, durSec: 0.36, freqHz: mid, amp: 0.26, bright: 0.38 },
      { startSec: 0.28, durSec: 0.74, freqHz: high, amp: 0.28, bright: 0.42 },
      { startSec: 0.28, durSec: 0.74, freqHz: root, amp: 0.16, bright: 0.22 },
    ],
  };
}

/**
 * Envolve a fala PCM 16-bit mono com uma abertura festiva curta (overlap suave de 280 ms
 * no final do chime) e um encerramento musical festivo leve, preservando a clareza da voz.
 */
export function wrapSpeechWithFestiveTheme(
  speechPcm: Uint8Array,
  rate: number,
  theme: FestiveTheme,
): Uint8Array {
  if (!speechPcm.length || rate <= 0) return speechPcm;
  const speech = pcmToInt16(speechPcm);
  if (!speech.length) return speechPcm;

  const introSpec = buildIntroNotes(theme);
  const outroSpec = buildOutroNotes(theme);
  const intro = renderChimeNotes(introSpec.notes, introSpec.totalSec, rate);
  const outro = renderChimeNotes(outroSpec.notes, outroSpec.totalSec, rate);

  const introOverlap = Math.min(Math.round(0.32 * rate), Math.floor(intro.length / 2), speech.length);
  const outroGap = Math.round(0.10 * rate);

  const speechStart = intro.length - introOverlap;
  const outroStart = speechStart + speech.length + outroGap;
  const totalLen = outroStart + outro.length;
  const out = new Int16Array(totalLen);

  // 1) Intro festiva
  for (let i = 0; i < intro.length; i++) out[i] = intro[i];

  // 2) Fala humana com mistura limpa sobre a cauda do chime inicial
  for (let i = 0; i < speech.length; i++) {
    const idx = speechStart + i;
    const base = out[idx] * 0.65;
    const sum = Math.round(base + speech[i]);
    out[idx] = Math.max(-32768, Math.min(32767, sum));
  }

  // 3) Encerramento festivo suave
  for (let i = 0; i < outro.length; i++) {
    const idx = outroStart + i;
    const sum = Math.round(out[idx] + outro[i]);
    out[idx] = Math.max(-32768, Math.min(32767, sum));
  }

  return int16ToPcm(out);
}
