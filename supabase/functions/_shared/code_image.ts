// Decodificador local de QR Code e codigos de barras (1D/2D) em imagens PNG/JPEG.
// Roda no Supabase Edge (Deno) e em Node 24 (testes locais).
// Dependencias npm (resolvidas pelo Supabase Edge / Deno):
//   - jsqr@1.4.0 (QR Code rapido, inclusive invertido)
//   - @zxing/library@0.21.3 (EAN-13/8, UPC-A/E, Code128/39, ITF, QR)
//   - jpeg-js@0.4.4 (decodificador JPEG puro JS com useTArray=true, sem Buffer)
// PNG e decodificado internamente via DecompressionStream('deflate') (sem dependencias Node).

import * as jsqrNs from 'npm:jsqr@1.4.0';
import * as jpegNs from 'npm:jpeg-js@0.4.4';
import * as zxNs from 'npm:@zxing/library@0.21.3';

const jsQR: any = (jsqrNs as any)?.default || jsqrNs;
const jpeg: any = (jpegNs as any)?.default || jpegNs;
const zx: any = (zxNs as any)?.default || zxNs;

export type DecodedCode = {
  format: string;
  value: string;
};

export type ImageCodeDecodeResult = {
  ok: boolean;
  skipped?: string;
  width?: number;
  height?: number;
  codes: DecodedCode[];
  error?: string;
};

// Limite de pixels para decodificacao local (4 MP): cobre fotos comprimidas do WhatsApp
// (~1-2 MP) e evita consumo excessivo de CPU/memoria no Edge. Imagens maiores seguem para visao.
export const MAX_CODE_IMAGE_PIXELS = 4_000_000;
export const MAX_CODE_IMAGE_DIM = 4096;
const MAX_PNG_DECOMPRESSED_BYTES = 32 * 1024 * 1024;
const JSQR_MAX_PIXELS = 2_000_000;

function readU32BE(b: Uint8Array, off: number): number {
  return ((b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function decompressZlib(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    if (typeof DecompressionStream !== 'function') return null;
    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    const writeP = writer.write(data).then(() => writer.close()).catch(() => {});
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.length;
        if (total > MAX_PNG_DECOMPRESSED_BYTES) {
          reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }
    await writeP;
    if (!chunks.length) return null;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  } catch (_) {
    return null;
  }
}

/** Decodifica PNG (1/2/4/8/16 bits, cinza/RGB/paleta/cinza+alfa/RGBA, nao entrelacado) para RGBA composto sobre branco. */
export async function decodePngToRgba(
  bytes: Uint8Array,
): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null> {
  if (bytes.length < 33) return null;
  if (!(
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  )) return null;

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];
  let idatLen = 0;

  let off = 8;
  while (off + 12 <= bytes.length) {
    const len = readU32BE(bytes, off);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) break;
    if (type === 'IHDR') {
      if (len < 13) return null;
      width = readU32BE(bytes, dataStart);
      height = readU32BE(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
    } else if (type === 'PLTE') {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
      idatLen += len;
    } else if (type === 'IEND') {
      break;
    }
    off = dataEnd + 4;
  }

  if (!width || !height || !idatLen || interlace !== 0) return null;
  if (width > MAX_CODE_IMAGE_DIM || height > MAX_CODE_IMAGE_DIM || width * height > MAX_CODE_IMAGE_PIXELS) return null;

  const channels =
    colorType === 0 ? 1 :
    colorType === 2 ? 3 :
    colorType === 3 ? 1 :
    colorType === 4 ? 2 :
    colorType === 6 ? 4 : 0;
  if (!channels) return null;
  if (![1, 2, 4, 8, 16].includes(bitDepth)) return null;

  const idat = new Uint8Array(idatLen);
  let p = 0;
  for (const c of idatChunks) {
    idat.set(c, p);
    p += c.length;
  }
  const raw = await decompressZlib(idat);
  if (!raw) return null;

  const bitsPerPixel = channels * bitDepth;
  const bpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const expected = height * (1 + stride);
  if (raw.length < expected) return null;

  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (1 + stride)];
    const srcOff = y * (1 + stride) + 1;
    const dstOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const cur = raw[srcOff + x];
      const left = x >= bpp ? rows[dstOff + x - bpp] : 0;
      const up = y > 0 ? rows[prevOff + x] : 0;
      const upLeft = y > 0 && x >= bpp ? rows[prevOff + x - bpp] : 0;
      let val = cur;
      if (filter === 1) val = (cur + left) & 0xff;
      else if (filter === 2) val = (cur + up) & 0xff;
      else if (filter === 3) val = (cur + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (cur + paeth(left, up, upLeft)) & 0xff;
      rows[dstOff + x] = val;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  const maxSample = (1 << bitDepth) - 1;
  const readRaw = (rowOff: number, idx: number): number => {
    if (bitDepth === 8) return rows[rowOff + idx];
    if (bitDepth === 16) return (rows[rowOff + idx * 2] << 8) | rows[rowOff + idx * 2 + 1];
    const bitPos = idx * bitDepth;
    const byteVal = rows[rowOff + (bitPos >> 3)];
    const shift = 8 - bitDepth - (bitPos & 7);
    return (byteVal >> shift) & maxSample;
  };
  const scale = (v: number): number => {
    if (bitDepth === 16) return v >> 8;
    if (bitDepth === 8) return v;
    return Math.round((v * 255) / maxSample);
  };

  for (let y = 0; y < height; y++) {
    const rowOff = y * stride;
    for (let x = 0; x < width; x++) {
      let r = 255;
      let g = 255;
      let b = 255;
      let a = 255;
      if (colorType === 0) {
        const gray = scale(readRaw(rowOff, x));
        r = g = b = gray;
      } else if (colorType === 2) {
        r = scale(readRaw(rowOff, x * 3));
        g = scale(readRaw(rowOff, x * 3 + 1));
        b = scale(readRaw(rowOff, x * 3 + 2));
      } else if (colorType === 3) {
        const idx = readRaw(rowOff, x);
        if (palette && idx * 3 + 2 < palette.length) {
          r = palette[idx * 3];
          g = palette[idx * 3 + 1];
          b = palette[idx * 3 + 2];
          a = trns && idx < trns.length ? trns[idx] : 255;
        } else {
          r = g = b = 0;
        }
      } else if (colorType === 4) {
        const gray = scale(readRaw(rowOff, x * 2));
        r = g = b = gray;
        a = scale(readRaw(rowOff, x * 2 + 1));
      } else if (colorType === 6) {
        r = scale(readRaw(rowOff, x * 4));
        g = scale(readRaw(rowOff, x * 4 + 1));
        b = scale(readRaw(rowOff, x * 4 + 2));
        a = scale(readRaw(rowOff, x * 4 + 3));
      }
      const af = a / 255;
      const o = (y * width + x) * 4;
      rgba[o] = Math.round(r * af + 255 * (1 - af));
      rgba[o + 1] = Math.round(g * af + 255 * (1 - af));
      rgba[o + 2] = Math.round(b * af + 255 * (1 - af));
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

/** Le dimensoes de um JPEG pelos marcadores SOF (sem decodificar os pixels). */
export function getJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let off = 2;
  while (off + 4 <= bytes.length) {
    if (bytes[off] !== 0xff) {
      off++;
      continue;
    }
    while (off < bytes.length && bytes[off] === 0xff) off++;
    if (off >= bytes.length) break;
    const marker = bytes[off++];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (off + 2 > bytes.length) break;
    const segLen = (bytes[off] << 8) | bytes[off + 1];
    if (segLen < 2) break;
    if ((marker >= 0xc0 && marker <= 0xcf) && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (off + 7 > bytes.length) break;
      const height = (bytes[off + 3] << 8) | bytes[off + 4];
      const width = (bytes[off + 5] << 8) | bytes[off + 6];
      return { width, height };
    }
    off += segLen;
  }
  return null;
}

/** Decodifica JPEG para RGBA (sem alpha) usando jpeg-js com Uint8Array (sem Buffer). */
export function decodeJpegToRgba(
  bytes: Uint8Array,
): { width: number; height: number; rgba: Uint8ClampedArray } | null {
  const size = getJpegSize(bytes);
  if (!size || !size.width || !size.height) return null;
  if (size.width > MAX_CODE_IMAGE_DIM || size.height > MAX_CODE_IMAGE_DIM || size.width * size.height > MAX_CODE_IMAGE_PIXELS) {
    return null;
  }
  try {
    const img = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      tolerantDecoding: true,
      maxResolutionInMP: 4,
      maxMemoryUsageInMB: 80,
    });
    if (!img || !img.width || !img.height || !img.data) return null;
    const data = img.data;
    const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    return { width: img.width, height: img.height, rgba };
  } catch (_) {
    return null;
  }
}

function toLuminance(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const lum = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i + 3 < rgba.length && j < lum.length; i += 4, j++) {
    lum[j] = (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) | 0;
  }
  return lum;
}

/** Reduz a imagem por vizinho mais proximo mantendo bordas nitidas (bom para QR/codigo de barras). */
function downscaleRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxPixels: number,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const pixels = width * height;
  if (pixels <= maxPixels) return { rgba, width, height };
  const factor = Math.sqrt(pixels / maxPixels);
  const nw = Math.max(1, Math.floor(width / factor));
  const nh = Math.max(1, Math.floor(height / factor));
  const out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / nh));
    const srcRow = sy * width * 4;
    const dstRow = y * nw * 4;
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / nw));
      const si = srcRow + sx * 4;
      const di = dstRow + x * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = 255;
    }
  }
  return { rgba: out, width: nw, height: nh };
}

function zxFormatName(fmt: any): string {
  const n = Number(fmt);
  const names: Record<number, string> = {
    0: 'AZTEC',
    1: 'CODABAR',
    2: 'CODE_39',
    3: 'CODE_93',
    4: 'CODE_128',
    5: 'DATA_MATRIX',
    6: 'EAN_8',
    7: 'EAN_13',
    8: 'ITF',
    9: 'MAXICODE',
    10: 'PDF_417',
    11: 'QR_CODE',
    12: 'RSS_14',
    13: 'RSS_EXPANDED',
    14: 'UPC_A',
    15: 'UPC_E',
    16: 'UPC_EAN_EXTENSION',
    17: 'MICRO_QR_CODE',
  };
  return names[n] || String(fmt || 'UNKNOWN');
}

function scanOneDOnLum(
  lum: Uint8ClampedArray,
  width: number,
  height: number,
  add: (format: string, value: string) => void,
): boolean {
  const mainFormats = [
    zx.BarcodeFormat.EAN_13,
    zx.BarcodeFormat.EAN_8,
    zx.BarcodeFormat.UPC_A,
    zx.BarcodeFormat.CODE_128,
  ];
  const secondaryFormats = [
    zx.BarcodeFormat.CODE_39,
    zx.BarcodeFormat.ITF,
    zx.BarcodeFormat.UPC_E,
    zx.BarcodeFormat.CODABAR,
  ];
  const tryDecode = (
    l: Uint8ClampedArray,
    w: number,
    h: number,
    formats: number[],
    binarizers: any[],
  ): boolean => {
    if (w < 20 || h < 10) return false;
    const hints = new Map<any, any>();
    hints.set(zx.DecodeHintType.POSSIBLE_FORMATS, formats);
    const src = new zx.RGBLuminanceSource(l, w, h);
    for (const Binarizer of binarizers) {
      try {
        const bmp = new zx.BinaryBitmap(new Binarizer(src));
        const reader = new zx.MultiFormatOneDReader(hints);
        const res = reader.decode(bmp, hints);
        const val = res?.getText?.();
        if (val) {
          add(zxFormatName(res.getBarcodeFormat?.()), val);
          return true;
        }
      } catch (_) { /* tenta proximo binarizer */ }
    }
    return false;
  };

  // 1. Faixa central da imagem inteira (formatos principais + fallback de binarizer)
  if (tryDecode(lum, width, height, mainFormats, [zx.HybridBinarizer, zx.GlobalHistogramBinarizer])) return true;
  // 2. Faixas horizontais (topo, centro, base) com formatos principais
  const bands = 3;
  const bandRanges: Array<[number, number]> = [];
  for (let b = 0; b < bands; b++) {
    const y0 = Math.floor((height * b) / bands);
    const y1 = Math.floor((height * (b + 1)) / bands);
    if (y1 - y0 >= 10) bandRanges.push([y0, y1]);
  }
  for (const [y0, y1] of bandRanges) {
    const band = lum.subarray(y0 * width, y1 * width);
    if (tryDecode(band, width, y1 - y0, mainFormats, [zx.HybridBinarizer])) return true;
  }
  // 3. Faixas horizontais com formatos secundarios (Code39, ITF, UPC-E, Codabar)
  for (const [y0, y1] of bandRanges) {
    const band = lum.subarray(y0 * width, y1 * width);
    if (tryDecode(band, width, y1 - y0, secondaryFormats, [zx.HybridBinarizer])) return true;
  }
  return false;
}

/** Decodifica QR Code e codigos de barras a partir de pixels RGBA (ja compostos sobre branco). */
export function decodeCodesFromRgba(rgba: Uint8ClampedArray, width: number, height: number): DecodedCode[] {
  const codes: DecodedCode[] = [];
  const seen = new Set<string>();
  const add = (format: string, value: string) => {
    const v = String(value || '').trim();
    if (!v) return;
    const key = `${format}:${v}`;
    if (seen.has(key)) return;
    seen.add(key);
    codes.push({ format, value: v });
  };

  // 1. jsQR: rapido e robusto para QR Code (inclusive invertido/rotacionado).
  // Em imagens grandes, reduz para ~2 MP para manter o custo de CPU baixo.
  try {
    if (typeof jsQR === 'function') {
      const img = downscaleRgba(rgba, width, height, JSQR_MAX_PIXELS);
      const q = jsQR(img.rgba, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      if (q?.data) add('QR_CODE', q.data);
    }
  } catch (_) { /* segue para ZXing */ }

  // 2. ZXing 1D (EAN/UPC/Code128/Code39/ITF): faixa central + 3 faixas horizontais
  //    e, se necessario, a mesma varredura na imagem rotacionada 90 graus (codigo vertical).
  if (!codes.length) {
    try {
      const zxImg = downscaleRgba(rgba, width, height, JSQR_MAX_PIXELS);
      const lum = toLuminance(zxImg.rgba, zxImg.width, zxImg.height);
      if (!scanOneDOnLum(lum, zxImg.width, zxImg.height, add)) {
        const tw = zxImg.height;
        const th = zxImg.width;
        const lumT = new Uint8ClampedArray(tw * th);
        for (let y = 0; y < zxImg.height; y++) {
          const row = y * zxImg.width;
          for (let x = 0; x < zxImg.width; x++) {
            lumT[x * tw + y] = lum[row + x];
          }
        }
        scanOneDOnLum(lumT, tw, th, add);
      }
    } catch (_) { /* decodificacao local opcional */ }
  }
  return codes;
}

/** Decodifica QR Code / codigo de barras de uma imagem PNG ou JPEG em bytes. */
export async function decodeCodesFromImage(
  bytes: Uint8Array,
  filename = '',
  mimeHint = '',
): Promise<ImageCodeDecodeResult> {
  if (!bytes || !bytes.length) return { ok: false, codes: [], error: 'imagem vazia' };
  const isPng = bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  let img: { width: number; height: number; rgba: Uint8ClampedArray } | null = null;
  let skipped = '';
  if (isPng) {
    img = await decodePngToRgba(bytes);
    if (!img) skipped = 'PNG invalido, entrelacado ou acima do limite de 4 MP para decodificacao local';
  } else if (isJpeg) {
    const size = getJpegSize(bytes);
    if (size && (size.width > MAX_CODE_IMAGE_DIM || size.height > MAX_CODE_IMAGE_DIM || size.width * size.height > MAX_CODE_IMAGE_PIXELS)) {
      skipped = `imagem JPEG ${size.width}x${size.height} acima do limite de 4 MP para decodificacao local`;
    } else {
      img = decodeJpegToRgba(bytes);
      if (!img) skipped = 'JPEG nao suportado ou acima do limite de memoria para decodificacao local';
    }
  } else {
    skipped = `formato de imagem nao suportado para decodificacao local (${mimeHint || filename || 'desconhecido'})`;
  }

  if (!img) return { ok: false, skipped, codes: [] };
  const codes = decodeCodesFromRgba(img.rgba, img.width, img.height);
  return { ok: true, width: img.width, height: img.height, codes };
}
