// festive_card_png.ts: gerador nativo de cartoes comemorativos festivos em PNG (640x640)
// sem dependencias externas, usando CompressionStream('deflate') nativo do Deno.
// Garante que toda data festiva (Ano Novo, Natal, Feriados Estaduais, Sao Joao, Pascoa)
// sempre tenha uma imagem festiva bonita e valida para envio no WhatsApp.

import type { FestiveTheme, PhoneRegionInfo, RegionalHolidaySpec } from './phone_region.ts';

// Fonte bitmap 5x7 limpa para titulos no cartao festivo (A-Z, 0-9, espaco, !, -, /)
const FONT_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function foldAsciiUpper(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 !\/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// CRC-32 padrao PNG (polinomio refletido 0xEDB88320)
const PNG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function pngCrc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = PNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = pngCrc32(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc, false);
  return out;
}

async function zlibDeflate(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const chunks: Uint8Array[] = [];
  const reader = cs.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

interface Palette {
  bgTop: [number, number, number];
  bgBot: [number, number, number];
  accent1: [number, number, number];
  accent2: [number, number, number];
  accent3: [number, number, number];
  gold: [number, number, number];
}

function paletteForTheme(theme: FestiveTheme, variant: number): Palette {
  if (theme === 'ano_novo') {
    return variant % 2 === 0
      ? { bgTop: [10, 16, 46], bgBot: [28, 16, 62], accent1: [255, 215, 90], accent2: [255, 130, 80], accent3: [120, 210, 255], gold: [255, 224, 115] }
      : { bgTop: [8, 26, 48], bgBot: [14, 52, 68], accent1: [255, 220, 105], accent2: [110, 235, 195], accent3: [255, 155, 190], gold: [255, 230, 130] };
  }
  if (theme === 'natal') {
    return { bgTop: [18, 42, 32], bgBot: [92, 18, 24], accent1: [255, 215, 95], accent2: [255, 95, 95], accent3: [120, 230, 150], gold: [255, 226, 125] };
  }
  if (theme === 'junino') {
    return { bgTop: [22, 18, 56], bgBot: [92, 34, 24], accent1: [255, 185, 55], accent2: [255, 95, 75], accent3: [85, 215, 135], gold: [255, 220, 95] };
  }
  if (theme === 'pascoa') {
    return { bgTop: [36, 28, 72], bgBot: [88, 56, 118], accent1: [255, 225, 135], accent2: [255, 175, 210], accent3: [165, 230, 255], gold: [255, 235, 155] };
  }
  return { bgTop: [12, 42, 58], bgBot: [18, 78, 58], accent1: [255, 215, 75], accent2: [80, 220, 135], accent3: [110, 195, 255], gold: [255, 225, 110] };
}

function makePrng(seed: number): () => number {
  let s = (seed >>> 0) || 1234567;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export async function renderFestiveCardPng(opts: {
  holiday: RegionalHolidaySpec;
  region: PhoneRegionInfo;
  year: number;
  variant?: number;
}): Promise<Uint8Array> {
  const W = 640;
  const H = 640;
  const rgb = new Uint8Array(W * H * 3);
  const variant = Math.abs(Number(opts.variant || 0));
  const pal = paletteForTheme(opts.holiday.festiveTheme, variant);
  const rand = makePrng(opts.year * 997 + opts.holiday.month * 61 + opts.holiday.day * 13 + variant * 7919);

  const blend = (x: number, y: number, c: [number, number, number], alpha: number) => {
    if (x < 0 || x >= W || y < 0 || y >= H || alpha <= 0) return;
    const a = alpha > 1 ? 1 : alpha;
    const idx = (y * W + x) * 3;
    rgb[idx] = Math.min(255, Math.round(rgb[idx] * (1 - a) + c[0] * a));
    rgb[idx + 1] = Math.min(255, Math.round(rgb[idx + 1] * (1 - a) + c[1] * a));
    rgb[idx + 2] = Math.min(255, Math.round(rgb[idx + 2] * (1 - a) + c[2] * a));
  };

  const addGlow = (cx: number, cy: number, radius: number, c: [number, number, number], strength: number) => {
    const x0 = Math.max(0, Math.floor(cx - radius));
    const x1 = Math.min(W - 1, Math.ceil(cx + radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const y1 = Math.min(H - 1, Math.ceil(cy + radius));
    const r2 = radius * radius;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const k = Math.pow(1 - Math.sqrt(d2) / radius, 2.2) * strength;
        const idx = (y * W + x) * 3;
        rgb[idx] = Math.min(255, Math.round(rgb[idx] + c[0] * k));
        rgb[idx + 1] = Math.min(255, Math.round(rgb[idx + 1] + c[1] * k));
        rgb[idx + 2] = Math.min(255, Math.round(rgb[idx + 2] + c[2] * k));
      }
    }
  };

  // 1) Fundo gradiente luminoso com brilho radial central
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const br = pal.bgTop[0] + (pal.bgBot[0] - pal.bgTop[0]) * t;
    const bg = pal.bgTop[1] + (pal.bgBot[1] - pal.bgTop[1]) * t;
    const bb = pal.bgTop[2] + (pal.bgBot[2] - pal.bgTop[2]) * t;
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 3;
      rgb[idx] = Math.round(br);
      rgb[idx + 1] = Math.round(bg);
      rgb[idx + 2] = Math.round(bb);
    }
  }
  addGlow(W * 0.5, H * 0.48, 290, pal.accent1, 0.22);

  // 2) Luzes bokeh festivas suaves ao fundo
  const colors: [number, number, number][] = [pal.accent1, pal.accent2, pal.accent3, pal.gold];
  for (let i = 0; i < 36; i++) {
    const bx = 30 + rand() * (W - 60);
    const by = 30 + rand() * (H - 60);
    const br = 12 + rand() * 34;
    addGlow(bx, by, br, colors[i % colors.length], 0.16 + rand() * 0.18);
  }

  // 3) Fogos de artificio / explosoes estelares luminosas
  const bursts = [
    { x: 135, y: 145, r: 95, c: pal.accent1 },
    { x: 505, y: 155, r: 90, c: pal.accent2 },
    { x: 320, y: 108, r: 78, c: pal.accent3 },
    { x: 130, y: 505, r: 70, c: pal.accent3 },
    { x: 515, y: 500, r: 75, c: pal.accent1 },
  ];
  for (const b of bursts) {
    addGlow(b.x, b.y, b.r * 0.72, b.c, 0.45);
    const rays = 20;
    for (let r = 0; r < rays; r++) {
      const ang = (r / rays) * Math.PI * 2 + variant * 0.19;
      const rayLen = b.r * (0.68 + 0.32 * (r % 2));
      for (let s = 8; s <= rayLen; s += 2) {
        const px = Math.round(b.x + Math.cos(ang) * s);
        const py = Math.round(b.y + Math.sin(ang) * s);
        const fade = 1 - s / rayLen;
        blend(px, py, b.c, 0.85 * fade);
        blend(px + 1, py, [255, 255, 255], 0.35 * fade);
        blend(px, py + 1, b.c, 0.55 * fade);
      }
      const tx = Math.round(b.x + Math.cos(ang) * rayLen);
      const ty = Math.round(b.y + Math.sin(ang) * rayLen);
      addGlow(tx, ty, 6, [255, 250, 220], 0.7);
    }
  }

  // 4) Estrelinhas cintilantes
  for (let i = 0; i < 65; i++) {
    const sx = Math.floor(24 + rand() * (W - 48));
    const sy = Math.floor(24 + rand() * (H - 48));
    const sz = 2 + Math.floor(rand() * 4);
    for (let d = -sz; d <= sz; d++) {
      blend(sx + d, sy, [255, 252, 230], 0.75 * (1 - Math.abs(d) / (sz + 1)));
      blend(sx, sy + d, [255, 252, 230], 0.75 * (1 - Math.abs(d) / (sz + 1)));
    }
  }

  // 5) Moldura dupla dourada elegante + placa central translucida
  const drawRectBorder = (m: number, thick: number, c: [number, number, number], a: number) => {
    for (let t = 0; t < thick; t++) {
      for (let x = m + t; x < W - m - t; x++) {
        blend(x, m + t, c, a);
        blend(x, H - 1 - m - t, c, a);
      }
      for (let y = m + t; y < H - m - t; y++) {
        blend(m + t, y, c, a);
        blend(W - 1 - m - t, y, c, a);
      }
    }
  };
  drawRectBorder(22, 3, pal.gold, 0.85);
  drawRectBorder(32, 1, pal.gold, 0.45);

  // Cartela central escurecida para contraste maximo do texto
  for (let y = 225; y <= 430; y++) {
    for (let x = 58; x <= W - 58; x++) {
      blend(x, y, [8, 12, 28], 0.54);
    }
  }
  for (let x = 86; x <= W - 86; x++) {
    blend(x, 225, pal.gold, 0.75);
    blend(x, 226, pal.gold, 0.5);
    blend(x, 429, pal.gold, 0.75);
    blend(x, 430, pal.gold, 0.5);
  }

  // Helper de texto centralizado com sombra
  const drawCenteredText = (raw: string, cy: number, scale: number, c: [number, number, number]) => {
    const txt = foldAsciiUpper(raw);
    if (!txt) return;
    const charW = 6 * scale;
    const totalW = txt.length * charW - scale;
    const startX = Math.round((W - totalW) / 2);
    const startY = Math.round(cy - (7 * scale) / 2);
    for (let ci = 0; ci < txt.length; ci++) {
      const glyph = FONT_5X7[txt[ci]] || FONT_5X7[' '];
      const gx = startX + ci * charW;
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] !== '1') continue;
          for (let dy = 0; dy < scale; dy++) {
            for (let dx = 0; dx < scale; dx++) {
              blend(gx + col * scale + dx + 2, startY + row * scale + dy + 2, [0, 0, 0], 0.55);
              blend(gx + col * scale + dx, startY + row * scale + dy, c, 0.98);
            }
          }
        }
      }
    }
  };

  // 6) Titulos festivos personalizados por data e regiao
  if (opts.holiday.key === 'ano_novo') {
    drawCenteredText('FELIZ ANO NOVO!', 275, 5, [255, 255, 255]);
    drawCenteredText(String(opts.year), 346, 9, pal.gold);
    drawCenteredText(opts.region.stateName ? `PAZ E LUZ - ${opts.region.uf}` : 'PAZ SAUDE E LUZ!', 404, 3, [235, 244, 255]);
  } else if (opts.holiday.key === 'natal') {
    drawCenteredText('FELIZ NATAL!', 282, 6, pal.gold);
    drawCenteredText(String(opts.year), 348, 7, [255, 255, 255]);
    drawCenteredText('PAZ AMOR E UNIAO', 404, 3, [235, 244, 255]);
  } else if (opts.holiday.scope === 'state' && opts.region.stateName) {
    drawCenteredText('FELIZ FERIADO!', 274, 5, pal.gold);
    drawCenteredText(opts.region.stateName.slice(0, 16), 342, 5, [255, 255, 255]);
    drawCenteredText(`${String(opts.holiday.day).padStart(2, '0')}/${String(opts.holiday.month).padStart(2, '0')} - ${opts.region.uf}`, 402, 3, [225, 242, 255]);
  } else {
    drawCenteredText('FELIZ FERIADO!', 274, 5, pal.gold);
    drawCenteredText(opts.holiday.name.slice(0, 18), 344, 4, [255, 255, 255]);
    drawCenteredText('BOAS ENERGIAS!', 404, 3, [225, 242, 255]);
  }

  // 7) Codifica em PNG valido (8-bit RGB, filter=0 por linha)
  const stride = W * 3;
  const rawScanlines = new Uint8Array((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    rawScanlines[y * (stride + 1)] = 0;
    rawScanlines.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = await zlibDeflate(rawScanlines);

  const ihdr = new Uint8Array(13);
  const ihdv = new DataView(ihdr.buffer);
  ihdv.setUint32(0, W, false);
  ihdv.setUint32(4, H, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIhdr = pngChunk('IHDR', ihdr);
  const cIdat = pngChunk('IDAT', compressed);
  const cIend = pngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let pos = 0;
  png.set(sig, pos); pos += sig.length;
  png.set(cIhdr, pos); pos += cIhdr.length;
  png.set(cIdat, pos); pos += cIdat.length;
  png.set(cIend, pos);
  return png;
}
