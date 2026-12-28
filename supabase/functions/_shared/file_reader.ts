// Leitor universal de arquivos + detector de codigos (QR/barcode) para o CanalQb WhatsApp.
// TypeScript puro sem dependencias externas (compativel com Deno/Supabase Edge e Node 24).
// Suporta:
//   - Texto/CSV/TSV/JSON/XML/HTML/YAML/MD/codigo/logs (UTF-8, UTF-16 BOM, fallback latin1)
//   - ZIP / OOXML (XLSX, DOCX, PPTX) / ODF (ODS, ODT, ODP) via DecompressionStream('deflate-raw')
//   - PDF (streams FlateDecode via DecompressionStream('deflate') + operadores BT/ET Tj/TJ)
//   - Imagens, audio, video e binarios desconhecidos: identifica tipo real por magic bytes +
//     extensao + MIME, extrai strings legiveis quando util e informa o que e necessario para ler.
//   - Classificacao de payloads de QR Code / codigo de barras (EAN/UPC/GTIN, URL, PIX, Wi-Fi,
//     vCard, boleto/linha digitavel).

export type FileCategory =
  | 'csv'
  | 'tsv'
  | 'json'
  | 'xml'
  | 'html'
  | 'text'
  | 'spreadsheet'
  | 'document'
  | 'presentation'
  | 'pdf'
  | 'archive'
  | 'image'
  | 'audio'
  | 'video'
  | 'database'
  | 'executable'
  | 'binary';

export type DetectedFileType = {
  category: FileCategory;
  label: string;
  mime: string;
  ext: string;
  magic: string;
};

export type ReadAnyFileResult = {
  ok: boolean;
  readable: boolean;
  filename: string;
  category: FileCategory;
  label: string;
  mime: string;
  ext: string;
  size: number;
  magic: string;
  extractedText: string;
  summary: string;
  howToRead: string;
  needs: string[];
  lines?: number;
  rows?: number;
  cols?: number;
  delimiter?: string;
  entries?: string[];
  truncated?: boolean;
  error?: string;
};

export type CodeDetection = {
  detected: boolean;
  kind: 'product_barcode' | 'url' | 'pix' | 'wifi' | 'vcard' | 'boleto' | 'email' | 'phone' | 'geo' | 'unknown';
  label: string;
  value: string;
  format?: string;
  isProduct: boolean;
  details?: string;
};

export const MAX_WHATSAPP_DOC_BYTES = 16 * 1024 * 1024; // 16 MB
const DEFAULT_MAX_EXTRACT_CHARS = 14000;

const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'log', 'ini', 'cfg', 'conf', 'env', 'properties',
  'yaml', 'yml', 'toml', 'sql', 'sh', 'bash', 'ps1', 'bat', 'cmd',
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rb', 'php', 'java', 'kt',
  'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'swift', 'r', 'lua', 'pl',
  'css', 'scss', 'less', 'graphql', 'gql', 'proto', 'dockerfile', 'makefile',
  'ics', 'vcf', 'srt', 'vtt', 'tex', 'rst', 'diff', 'patch',
]);

const EXT_INFO: Record<string, { category: FileCategory; label: string; mime: string }> = {
  csv: { category: 'csv', label: 'Planilha CSV (valores separados por delimitador)', mime: 'text/csv' },
  tsv: { category: 'tsv', label: 'Planilha TSV (valores separados por tabulacao)', mime: 'text/tab-separated-values' },
  json: { category: 'json', label: 'Arquivo JSON', mime: 'application/json' },
  jsonl: { category: 'json', label: 'Arquivo JSON Lines (NDJSON)', mime: 'application/x-ndjson' },
  ndjson: { category: 'json', label: 'Arquivo JSON Lines (NDJSON)', mime: 'application/x-ndjson' },
  xml: { category: 'xml', label: 'Documento XML', mime: 'application/xml' },
  svg: { category: 'xml', label: 'Imagem vetorial SVG (XML)', mime: 'image/svg+xml' },
  html: { category: 'html', label: 'Pagina HTML', mime: 'text/html' },
  htm: { category: 'html', label: 'Pagina HTML', mime: 'text/html' },
  pdf: { category: 'pdf', label: 'Documento PDF', mime: 'application/pdf' },
  xlsx: { category: 'spreadsheet', label: 'Planilha Excel (.xlsx)', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  xls: { category: 'spreadsheet', label: 'Planilha Excel legada (.xls)', mime: 'application/vnd.ms-excel' },
  ods: { category: 'spreadsheet', label: 'Planilha OpenDocument (.ods)', mime: 'application/vnd.oasis.opendocument.spreadsheet' },
  docx: { category: 'document', label: 'Documento Word (.docx)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  doc: { category: 'document', label: 'Documento Word legado (.doc)', mime: 'application/msword' },
  odt: { category: 'document', label: 'Documento OpenDocument (.odt)', mime: 'application/vnd.oasis.opendocument.text' },
  rtf: { category: 'document', label: 'Documento Rich Text (.rtf)', mime: 'application/rtf' },
  pptx: { category: 'presentation', label: 'Apresentacao PowerPoint (.pptx)', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  ppt: { category: 'presentation', label: 'Apresentacao PowerPoint legada (.ppt)', mime: 'application/vnd.ms-powerpoint' },
  odp: { category: 'presentation', label: 'Apresentacao OpenDocument (.odp)', mime: 'application/vnd.oasis.opendocument.presentation' },
  zip: { category: 'archive', label: 'Arquivo compactado ZIP', mime: 'application/zip' },
  gz: { category: 'archive', label: 'Arquivo compactado GZIP', mime: 'application/gzip' },
  tar: { category: 'archive', label: 'Arquivo TAR', mime: 'application/x-tar' },
  rar: { category: 'archive', label: 'Arquivo compactado RAR', mime: 'application/vnd.rar' },
  '7z': { category: 'archive', label: 'Arquivo compactado 7-Zip', mime: 'application/x-7z-compressed' },
  png: { category: 'image', label: 'Imagem PNG', mime: 'image/png' },
  jpg: { category: 'image', label: 'Imagem JPEG', mime: 'image/jpeg' },
  jpeg: { category: 'image', label: 'Imagem JPEG', mime: 'image/jpeg' },
  webp: { category: 'image', label: 'Imagem WEBP', mime: 'image/webp' },
  gif: { category: 'image', label: 'Imagem GIF', mime: 'image/gif' },
  bmp: { category: 'image', label: 'Imagem BMP', mime: 'image/bmp' },
  tif: { category: 'image', label: 'Imagem TIFF', mime: 'image/tiff' },
  tiff: { category: 'image', label: 'Imagem TIFF', mime: 'image/tiff' },
  heic: { category: 'image', label: 'Imagem HEIC/HEIF', mime: 'image/heic' },
  mp3: { category: 'audio', label: 'Audio MP3', mime: 'audio/mpeg' },
  ogg: { category: 'audio', label: 'Audio OGG/Opus', mime: 'audio/ogg' },
  wav: { category: 'audio', label: 'Audio WAV', mime: 'audio/wav' },
  m4a: { category: 'audio', label: 'Audio M4A/AAC', mime: 'audio/mp4' },
  flac: { category: 'audio', label: 'Audio FLAC', mime: 'audio/flac' },
  mp4: { category: 'video', label: 'Video MP4', mime: 'video/mp4' },
  webm: { category: 'video', label: 'Video WebM', mime: 'video/webm' },
  mkv: { category: 'video', label: 'Video MKV', mime: 'video/x-matroska' },
  mov: { category: 'video', label: 'Video MOV', mime: 'video/quicktime' },
  avi: { category: 'video', label: 'Video AVI', mime: 'video/x-msvideo' },
  sqlite: { category: 'database', label: 'Banco de dados SQLite', mime: 'application/vnd.sqlite3' },
  db: { category: 'database', label: 'Banco de dados (.db)', mime: 'application/octet-stream' },
  parquet: { category: 'database', label: 'Dados colunares Apache Parquet', mime: 'application/vnd.apache.parquet' },
  exe: { category: 'executable', label: 'Executavel Windows (PE/EXE)', mime: 'application/vnd.microsoft.portable-executable' },
  dll: { category: 'executable', label: 'Biblioteca Windows (DLL)', mime: 'application/vnd.microsoft.portable-executable' },
  apk: { category: 'archive', label: 'Pacote Android (APK/ZIP)', mime: 'application/vnd.android.package-archive' },
  epub: { category: 'archive', label: 'E-book EPUB (ZIP)', mime: 'application/epub+zip' },
};

export function extractExt(filename: string): string {
  const clean = String(filename || '').trim().split(/[\\/]/).pop() || '';
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function startsWithBytes(b: Uint8Array, sig: number[], offset = 0): boolean {
  if (b.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (b[offset + i] !== sig[i]) return false;
  }
  return true;
}

function startsWithAscii(b: Uint8Array, text: string, offset = 0): boolean {
  if (b.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (b[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function hexPreview(b: Uint8Array, count = 8): string {
  return Array.from(b.slice(0, count))
    .map((v) => v.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

function looksLikeText(bytes: Uint8Array): boolean {
  if (!bytes.length) return true;
  if (startsWithBytes(bytes, [0xef, 0xbb, 0xbf])) return true;
  if (startsWithBytes(bytes, [0xff, 0xfe]) || startsWithBytes(bytes, [0xfe, 0xff])) return true;
  const sample = bytes.slice(0, Math.min(bytes.length, 4096));
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const c = sample[i];
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32 && c !== 27)) bad++;
  }
  return bad / sample.length < 0.02;
}

export function decodeTextSmart(bytes: Uint8Array): string {
  if (!bytes.length) return '';
  if (startsWithBytes(bytes, [0xff, 0xfe])) {
    try {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    } catch (_) { /* fallback */ }
  }
  if (startsWithBytes(bytes, [0xfe, 0xff])) {
    try {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2));
    } catch (_) { /* fallback */ }
  }
  const body = startsWithBytes(bytes, [0xef, 0xbb, 0xbf]) ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch (_) {
    try {
      return new TextDecoder('iso-8859-1').decode(body);
    } catch (_) {
      return new TextDecoder('utf-8', { fatal: false }).decode(body);
    }
  }
}

export function detectFileType(bytes: Uint8Array, filename = '', mimeHint = ''): DetectedFileType {
  const ext = extractExt(filename);
  const mimeRaw = String(mimeHint || '').split(';')[0].trim().toLowerCase();
  const magic = bytes.length ? hexPreview(bytes, 8) : '';

  // 1. Magic bytes
  if (startsWithAscii(bytes, '%PDF-')) {
    return { category: 'pdf', label: 'Documento PDF', mime: 'application/pdf', ext: ext || 'pdf', magic };
  }
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    if (ext === 'xlsx' || mimeRaw.includes('spreadsheetml')) {
      return { category: 'spreadsheet', label: 'Planilha Excel (.xlsx)', mime: EXT_INFO.xlsx.mime, ext: 'xlsx', magic };
    }
    if (ext === 'docx' || mimeRaw.includes('wordprocessingml')) {
      return { category: 'document', label: 'Documento Word (.docx)', mime: EXT_INFO.docx.mime, ext: 'docx', magic };
    }
    if (ext === 'pptx' || mimeRaw.includes('presentationml')) {
      return { category: 'presentation', label: 'Apresentacao PowerPoint (.pptx)', mime: EXT_INFO.pptx.mime, ext: 'pptx', magic };
    }
    if (ext === 'ods' || mimeRaw.includes('opendocument.spreadsheet')) {
      return { category: 'spreadsheet', label: 'Planilha OpenDocument (.ods)', mime: EXT_INFO.ods.mime, ext: 'ods', magic };
    }
    if (ext === 'odt' || mimeRaw.includes('opendocument.text')) {
      return { category: 'document', label: 'Documento OpenDocument (.odt)', mime: EXT_INFO.odt.mime, ext: 'odt', magic };
    }
    if (ext === 'odp' || mimeRaw.includes('opendocument.presentation')) {
      return { category: 'presentation', label: 'Apresentacao OpenDocument (.odp)', mime: EXT_INFO.odp.mime, ext: 'odp', magic };
    }
    if (ext === 'apk') return { category: 'archive', label: 'Pacote Android (APK/ZIP)', mime: EXT_INFO.apk.mime, ext: 'apk', magic };
    if (ext === 'epub') return { category: 'archive', label: 'E-book EPUB (ZIP)', mime: EXT_INFO.epub.mime, ext: 'epub', magic };
    return { category: 'archive', label: 'Arquivo compactado ZIP', mime: 'application/zip', ext: ext || 'zip', magic };
  }
  if (startsWithBytes(bytes, [0x1f, 0x8b])) {
    return { category: 'archive', label: 'Arquivo compactado GZIP', mime: 'application/gzip', ext: ext || 'gz', magic };
  }
  if (startsWithAscii(bytes, 'Rar!')) {
    return { category: 'archive', label: 'Arquivo compactado RAR', mime: 'application/vnd.rar', ext: ext || 'rar', magic };
  }
  if (startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    return { category: 'archive', label: 'Arquivo compactado 7-Zip', mime: 'application/x-7z-compressed', ext: ext || '7z', magic };
  }
  if (startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (ext === 'xls') return { category: 'spreadsheet', label: 'Planilha Excel legada (.xls / OLE2)', mime: 'application/vnd.ms-excel', ext: 'xls', magic };
    if (ext === 'ppt') return { category: 'presentation', label: 'Apresentacao PowerPoint legada (.ppt / OLE2)', mime: 'application/vnd.ms-powerpoint', ext: 'ppt', magic };
    return { category: 'document', label: 'Documento Office legado (OLE2 / .doc/.xls/.ppt)', mime: mimeRaw || 'application/msword', ext: ext || 'doc', magic };
  }
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { category: 'image', label: 'Imagem PNG', mime: 'image/png', ext: ext || 'png', magic };
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { category: 'image', label: 'Imagem JPEG', mime: 'image/jpeg', ext: ext || 'jpg', magic };
  }
  if (startsWithAscii(bytes, 'GIF87a') || startsWithAscii(bytes, 'GIF89a')) {
    return { category: 'image', label: 'Imagem GIF', mime: 'image/gif', ext: ext || 'gif', magic };
  }
  if (startsWithAscii(bytes, 'RIFF') && startsWithAscii(bytes, 'WEBP', 8)) {
    return { category: 'image', label: 'Imagem WEBP', mime: 'image/webp', ext: ext || 'webp', magic };
  }
  if (startsWithAscii(bytes, 'RIFF') && startsWithAscii(bytes, 'WAVE', 8)) {
    return { category: 'audio', label: 'Audio WAV', mime: 'audio/wav', ext: ext || 'wav', magic };
  }
  if (startsWithAscii(bytes, 'OggS')) {
    return { category: 'audio', label: 'Audio OGG/Opus', mime: 'audio/ogg', ext: ext || 'ogg', magic };
  }
  if (startsWithAscii(bytes, 'ID3') || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return { category: 'audio', label: 'Audio MP3', mime: 'audio/mpeg', ext: ext || 'mp3', magic };
  }
  if (startsWithAscii(bytes, 'fLaC')) {
    return { category: 'audio', label: 'Audio FLAC', mime: 'audio/flac', ext: ext || 'flac', magic };
  }
  if (startsWithAscii(bytes, 'ftyp', 4)) {
    const isAudio = ext === 'm4a' || mimeRaw.startsWith('audio/');
    return {
      category: isAudio ? 'audio' : 'video',
      label: isAudio ? 'Audio M4A/MP4' : 'Video MP4/QuickTime',
      mime: isAudio ? 'audio/mp4' : 'video/mp4',
      ext: ext || (isAudio ? 'm4a' : 'mp4'),
      magic,
    };
  }
  if (startsWithAscii(bytes, 'SQLite format 3')) {
    return { category: 'database', label: 'Banco de dados SQLite 3', mime: 'application/vnd.sqlite3', ext: ext || 'sqlite', magic };
  }
  if (startsWithAscii(bytes, 'PAR1')) {
    return { category: 'database', label: 'Arquivo Apache Parquet', mime: 'application/vnd.apache.parquet', ext: ext || 'parquet', magic };
  }
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return { category: 'executable', label: 'Executavel/DLL Windows (PE)', mime: 'application/vnd.microsoft.portable-executable', ext: ext || 'exe', magic };
  }
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { category: 'executable', label: 'Binario executavel Linux (ELF)', mime: 'application/x-elf', ext: ext || 'bin', magic };
  }

  // 2. Extensao conhecida
  if (ext && EXT_INFO[ext]) {
    const info = EXT_INFO[ext];
    return { category: info.category, label: info.label, mime: mimeRaw || info.mime, ext, magic };
  }
  if (ext && TEXT_EXTS.has(ext)) {
    return { category: 'text', label: `Arquivo de texto/codigo (.${ext})`, mime: mimeRaw || 'text/plain', ext, magic };
  }

  // 3. MIME hint
  if (mimeRaw === 'text/csv') return { category: 'csv', label: 'Planilha CSV', mime: 'text/csv', ext: ext || 'csv', magic };
  if (mimeRaw === 'text/tab-separated-values') return { category: 'tsv', label: 'Planilha TSV', mime: mimeRaw, ext: ext || 'tsv', magic };
  if (mimeRaw === 'application/json' || mimeRaw.endsWith('+json')) {
    return { category: 'json', label: 'Arquivo JSON', mime: mimeRaw, ext: ext || 'json', magic };
  }
  if (mimeRaw === 'text/html') return { category: 'html', label: 'Pagina HTML', mime: 'text/html', ext: ext || 'html', magic };
  if (mimeRaw === 'application/xml' || mimeRaw === 'text/xml' || mimeRaw.endsWith('+xml')) {
    return { category: 'xml', label: 'Documento XML', mime: mimeRaw, ext: ext || 'xml', magic };
  }
  if (mimeRaw.startsWith('text/')) {
    return { category: 'text', label: 'Arquivo de texto', mime: mimeRaw, ext: ext || 'txt', magic };
  }
  if (mimeRaw.startsWith('image/')) {
    return { category: 'image', label: `Imagem (${mimeRaw})`, mime: mimeRaw, ext: ext || 'img', magic };
  }
  if (mimeRaw.startsWith('audio/')) {
    return { category: 'audio', label: `Audio (${mimeRaw})`, mime: mimeRaw, ext: ext || 'audio', magic };
  }
  if (mimeRaw.startsWith('video/')) {
    return { category: 'video', label: `Video (${mimeRaw})`, mime: mimeRaw, ext: ext || 'video', magic };
  }

  // 4. Heuristica de texto puro
  if (looksLikeText(bytes)) {
    const preview = decodeTextSmart(bytes.slice(0, 2048)).trim();
    if (preview.startsWith('{') || preview.startsWith('[')) {
      try {
        JSON.parse(decodeTextSmart(bytes));
        return { category: 'json', label: 'Arquivo JSON', mime: 'application/json', ext: ext || 'json', magic };
      } catch (_) { /* segue */ }
    }
    if (/^<!doctype\s+html|^<html\b/i.test(preview)) {
      return { category: 'html', label: 'Pagina HTML', mime: 'text/html', ext: ext || 'html', magic };
    }
    if (/^<\?xml\b|^<svg\b/i.test(preview)) {
      return { category: 'xml', label: 'Documento XML', mime: 'application/xml', ext: ext || 'xml', magic };
    }
    return {
      category: 'text',
      label: ext ? `Arquivo de texto (.${ext})` : 'Arquivo de texto puro',
      mime: 'text/plain',
      ext: ext || 'txt',
      magic,
    };
  }

  return {
    category: 'binary',
    label: ext ? `Arquivo binario (.${ext})` : 'Arquivo binario desconhecido',
    mime: mimeRaw || 'application/octet-stream',
    ext,
    magic,
  };
}

function detectDelimiter(lines: string[], defaultDelim = ','): string {
  const sample = lines.filter((l) => l.trim().length > 0).slice(0, 12);
  if (!sample.length) return defaultDelim;
  const candidates = [',', ';', '\t', '|'];
  let best = defaultDelim;
  let bestScore = -1;
  for (const d of candidates) {
    const counts = sample.map((line) => {
      let inQ = false;
      let c = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQ = !inQ;
        else if (ch === d && !inQ) c++;
      }
      return c;
    });
    const nonZero = counts.filter((n) => n > 0);
    if (!nonZero.length) continue;
    const avg = nonZero.reduce((a, b) => a + b, 0) / sample.length;
    const first = counts[0];
    const consistent = counts.filter((n) => n === first && n > 0).length;
    const score = consistent * 10 + avg;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function parseCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === delim) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function analyzeDelimitedText(text: string, isTsv: boolean, maxChars: number) {
  const norm = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = norm.split('\n');
  while (rawLines.length && !rawLines[rawLines.length - 1].trim()) rawLines.pop();
  const delim = isTsv ? '\t' : detectDelimiter(rawLines, ',');
  const delimLabel = delim === '\t' ? 'TAB' : delim;
  const header = rawLines.length ? parseCsvLine(rawLines[0], delim) : [];
  const totalRows = rawLines.length;
  const cols = header.length;

  const previewLines: string[] = [];
  let chars = 0;
  let truncated = false;
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (i >= 120 || chars + line.length + 1 > maxChars) {
      truncated = true;
      break;
    }
    previewLines.push(line);
    chars += line.length + 1;
  }
  const summary =
    `Delimitador: "${delimLabel}" | ${totalRows} linha(s) | ${cols} coluna(s)` +
    (header.length ? ` | Cabecalho: ${header.slice(0, 15).join(', ')}` : '');
  return {
    extractedText: previewLines.join('\n'),
    summary,
    lines: totalRows,
    rows: totalRows,
    cols,
    delimiter: delimLabel,
    truncated,
  };
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/w:p|\/text:p|\/a:p)\b[^>]*>/gi, '\n')
    .replace(/<(?:\/td|\/th|\/table:table-cell)\b[^>]*>/gi, '\t')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n) || 32))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

async function decompressBytes(data: Uint8Array, format: 'deflate-raw' | 'deflate' | 'gzip'): Promise<Uint8Array | null> {
  try {
    if (typeof DecompressionStream !== 'function') return null;
    const ds = new DecompressionStream(format);
    const writer = ds.writable.getWriter();
    const writeP = writer.write(data).then(() => writer.close()).catch(() => {});
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    const MAX_OUT = 6 * 1024 * 1024;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        total += value.length;
        if (total > MAX_OUT) {
          reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }
    await writeP;
    const out = new Uint8Array(total > MAX_OUT ? chunks.reduce((a, c) => a + c.length, 0) : total);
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

type ZipEntry = {
  name: string;
  method: number;
  compSize: number;
  uncompSize: number;
  dataOffset: number;
};

function readU16(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8);
}

function readU32(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function parseZipEntries(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  const dec = new TextDecoder('utf-8', { fatal: false });
  // Procura EOCD (End of Central Directory: PK\x05\x06) de tras para frente
  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd >= 0) {
    const cdSize = readU32(bytes, eocd + 12);
    const cdOffset = readU32(bytes, eocd + 16);
    let p = cdOffset;
    const end = Math.min(bytes.length, cdOffset + cdSize);
    while (p + 46 <= end && entries.length < 500) {
      if (bytes[p] !== 0x50 || bytes[p + 1] !== 0x4b || bytes[p + 2] !== 0x01 || bytes[p + 3] !== 0x02) break;
      const method = readU16(bytes, p + 10);
      const compSize = readU32(bytes, p + 20);
      const uncompSize = readU32(bytes, p + 24);
      const nameLen = readU16(bytes, p + 28);
      const extraLen = readU16(bytes, p + 30);
      const commentLen = readU16(bytes, p + 32);
      const localOff = readU32(bytes, p + 42);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      if (localOff + 30 <= bytes.length && bytes[localOff] === 0x50 && bytes[localOff + 1] === 0x4b) {
        const lNameLen = readU16(bytes, localOff + 26);
        const lExtraLen = readU16(bytes, localOff + 28);
        const dataOffset = localOff + 30 + lNameLen + lExtraLen;
        entries.push({ name, method, compSize, uncompSize, dataOffset });
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    if (entries.length) return entries;
  }

  // Fallback: varredura sequencial de local file headers (PK\x03\x04)
  let pos = 0;
  while (pos + 30 <= bytes.length && entries.length < 300) {
    if (bytes[pos] !== 0x50 || bytes[pos + 1] !== 0x4b || bytes[pos + 2] !== 0x03 || bytes[pos + 3] !== 0x04) break;
    const method = readU16(bytes, pos + 8);
    const compSize = readU32(bytes, pos + 18);
    const uncompSize = readU32(bytes, pos + 22);
    const nameLen = readU16(bytes, pos + 26);
    const extraLen = readU16(bytes, pos + 28);
    const name = dec.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataOffset = pos + 30 + nameLen + extraLen;
    entries.push({ name, method, compSize, uncompSize, dataOffset });
    if (compSize === 0 && uncompSize === 0) break;
    pos = dataOffset + compSize;
  }
  return entries;
}

async function readZipEntryText(bytes: Uint8Array, entry: ZipEntry): Promise<string | null> {
  if (entry.dataOffset + entry.compSize > bytes.length) return null;
  const slice = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compSize);
  if (entry.method === 0) return decodeTextSmart(slice);
  if (entry.method === 8) {
    const out = await decompressBytes(slice, 'deflate-raw');
    return out ? decodeTextSmart(out) : null;
  }
  return null;
}

function extractXlsxSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml)) !== null) {
    const parts: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(m[1])) !== null) {
      parts.push(stripXmlTags(tm[1]));
    }
    out.push(parts.join(''));
  }
  return out;
}

function extractXlsxSheet(xml: string, shared: string[], maxRows = 120): { text: string; rows: number; cols: number } {
  const rowsOut: string[] = [];
  let maxCols = 0;
  let totalRows = 0;
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml)) !== null) {
    totalRows++;
    if (rowsOut.length >= maxRows) continue;
    const cells: string[] = [];
    const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = cRe.exec(rm[1])) !== null) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const typeM = attrs.match(/\bt="([^"]+)"/i);
      const t = typeM ? typeM[1] : '';
      let val = '';
      if (t === 's') {
        const vm = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
        const idx = vm ? Number(vm[1].trim()) : -1;
        val = idx >= 0 && idx < shared.length ? shared[idx] : '';
      } else if (t === 'inlineStr') {
        val = stripXmlTags(body);
      } else {
        const vm = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
        val = vm ? vm[1].trim() : stripXmlTags(body);
      }
      cells.push(val.replace(/[\r\n\t]+/g, ' ').trim());
    }
    if (cells.length > maxCols) maxCols = cells.length;
    if (cells.some((c) => c.length > 0)) rowsOut.push(cells.join(' | '));
  }
  return { text: rowsOut.join('\n'), rows: totalRows, cols: maxCols };
}

async function extractZipOrOffice(bytes: Uint8Array, det: DetectedFileType, maxChars: number) {
  const entries = parseZipEntries(bytes);
  const names = entries.map((e) => e.name);
  const byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]));

  // XLSX
  const sheetEntries = entries
    .filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (sheetEntries.length) {
    const ssEntry = byName.get('xl/sharedstrings.xml');
    const ssXml = ssEntry ? (await readZipEntryText(bytes, ssEntry)) || '' : '';
    const shared = ssXml ? extractXlsxSharedStrings(ssXml) : [];
    const parts: string[] = [];
    let totalRows = 0;
    let maxCols = 0;
    for (const se of sheetEntries.slice(0, 5)) {
      const sXml = await readZipEntryText(bytes, se);
      if (!sXml) continue;
      const parsed = extractXlsxSheet(sXml, shared, 100);
      totalRows += parsed.rows;
      if (parsed.cols > maxCols) maxCols = parsed.cols;
      if (parsed.text) {
        parts.push(`[Aba ${se.name.replace(/^xl\/worksheets\//i, '')}]\n${parsed.text}`);
      }
    }
    const text = parts.join('\n\n');
    const truncated = text.length > maxChars;
    return {
      readable: text.length > 0,
      category: 'spreadsheet' as FileCategory,
      label: 'Planilha Excel (.xlsx)',
      extractedText: text.slice(0, maxChars),
      summary: `${sheetEntries.length} aba(s), ~${totalRows} linha(s), ${maxCols} coluna(s)`,
      rows: totalRows,
      cols: maxCols,
      entries: names.slice(0, 30),
      truncated,
      howToRead: 'Planilha Excel OpenXML (.xlsx). Pode ser aberta no Excel, LibreOffice Calc, Google Sheets ou via Python (openpyxl/pandas).',
      needs: ['Microsoft Excel / LibreOffice Calc / Google Sheets', 'ou biblioteca openpyxl / SheetJS (xlsx)'],
    };
  }

  // DOCX
  const docxEntry = byName.get('word/document.xml');
  if (docxEntry) {
    const xml = (await readZipEntryText(bytes, docxEntry)) || '';
    const text = stripXmlTags(xml);
    return {
      readable: text.length > 0,
      category: 'document' as FileCategory,
      label: 'Documento Word (.docx)',
      extractedText: text.slice(0, maxChars),
      summary: `Documento Word com ${text.length} caracteres extraidos`,
      entries: names.slice(0, 30),
      truncated: text.length > maxChars,
      howToRead: 'Documento Word OpenXML (.docx). Pode ser aberto no Word, LibreOffice Writer, Google Docs ou via python-docx/mammoth.',
      needs: ['Microsoft Word / LibreOffice Writer / Google Docs', 'ou python-docx / mammoth'],
    };
  }

  // PPTX
  const slideEntries = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (slideEntries.length) {
    const parts: string[] = [];
    for (const sl of slideEntries.slice(0, 30)) {
      const xml = await readZipEntryText(bytes, sl);
      if (!xml) continue;
      const t = stripXmlTags(xml);
      if (t) parts.push(`[${sl.name.replace(/^ppt\/slides\//i, '')}]\n${t}`);
    }
    const text = parts.join('\n\n');
    return {
      readable: text.length > 0,
      category: 'presentation' as FileCategory,
      label: 'Apresentacao PowerPoint (.pptx)',
      extractedText: text.slice(0, maxChars),
      summary: `${slideEntries.length} slide(s)`,
      entries: names.slice(0, 30),
      truncated: text.length > maxChars,
      howToRead: 'Apresentacao PowerPoint OpenXML (.pptx). Pode ser aberta no PowerPoint, LibreOffice Impress ou Google Slides.',
      needs: ['PowerPoint / LibreOffice Impress / Google Slides', 'ou python-pptx'],
    };
  }

  // ODF (ODS / ODT / ODP)
  const odfEntry = byName.get('content.xml');
  if (odfEntry) {
    const xml = (await readZipEntryText(bytes, odfEntry)) || '';
    const text = stripXmlTags(xml);
    return {
      readable: text.length > 0,
      category: det.category,
      label: det.label,
      extractedText: text.slice(0, maxChars),
      summary: `Documento OpenDocument (${names.length} entradas internas)`,
      entries: names.slice(0, 30),
      truncated: text.length > maxChars,
      howToRead: 'Documento OpenDocument (.ods/.odt/.odp). Pode ser aberto no LibreOffice, Google Docs/Sheets ou via odfpy.',
      needs: ['LibreOffice / OpenOffice / Google Drive'],
    };
  }

  // ZIP generico: lista arquivos e le ate 2 arquivos de texto pequenos se houver
  const listing = names.slice(0, 40).join('\n');
  const textSamples: string[] = [];
  for (const e of entries) {
    if (textSamples.length >= 2) break;
    if (e.name.endsWith('/') || e.uncompSize > 200000) continue;
    const eExt = extractExt(e.name);
    if (eExt === 'csv' || eExt === 'tsv' || eExt === 'json' || eExt === 'txt' || eExt === 'md' || eExt === 'xml' || TEXT_EXTS.has(eExt)) {
      const txt = await readZipEntryText(bytes, e);
      if (txt && txt.trim()) {
        textSamples.push(`--- ${e.name} ---\n${txt.slice(0, 3000)}`);
      }
    }
  }
  const combined =
    `Conteudo do ZIP (${names.length} arquivo(s)):\n${listing}` +
    (textSamples.length ? `\n\nAmostra de arquivos internos:\n${textSamples.join('\n\n')}` : '');
  return {
    readable: names.length > 0,
    category: 'archive' as FileCategory,
    label: det.label,
    extractedText: combined.slice(0, maxChars),
    summary: `ZIP com ${names.length} entrada(s)`,
    entries: names.slice(0, 40),
    truncated: combined.length > maxChars || names.length > 40,
    howToRead: 'Arquivo compactado ZIP. Descompacte com unzip, 7-Zip, WinRAR ou explorador de arquivos do sistema.',
    needs: ['Descompactador ZIP (7-Zip / unzip / Explorador do Windows)'],
  };
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractPdfOperators(streamText: string): string {
  const out: string[] = [];
  // Extrai strings de Tj e arrays de TJ dentro de blocos de texto
  const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRe.exec(streamText)) !== null) {
    const s = unescapePdfString(m[1]).trim();
    if (s) out.push(s);
  }
  const tjArrRe = /\[([\s\S]*?)\]\s*TJ/g;
  while ((m = tjArrRe.exec(streamText)) !== null) {
    const inner = m[1];
    const parts: string[] = [];
    const sRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let sm: RegExpExecArray | null;
    while ((sm = sRe.exec(inner)) !== null) {
      parts.push(unescapePdfString(sm[1]));
    }
    const joined = parts.join('').trim();
    if (joined) out.push(joined);
  }
  return out.join(' ').replace(/\s{2,}/g, ' ').trim();
}

async function extractPdf(bytes: Uint8Array, maxChars: number) {
  const latin = new TextDecoder('iso-8859-1').decode(bytes);
  const pageMatches = latin.match(/\/Type\s*\/Page\b/g);
  const pages = pageMatches ? pageMatches.length : 0;
  const titleM = latin.match(/\/Title\s*\(([^)]{1,200})\)/);
  const title = titleM ? unescapePdfString(titleM[1]).trim() : '';

  const chunks: string[] = [];
  // 1. Texto direto nao comprimido
  const direct = extractPdfOperators(latin);
  if (direct) chunks.push(direct);

  // 2. Streams FlateDecode
  const streamRe = /<<([\s\S]{0,600}?)>>\s*stream\r?\n/g;
  let sm: RegExpExecArray | null;
  let triedStreams = 0;
  while ((sm = streamRe.exec(latin)) !== null && triedStreams < 25) {
    const dict = sm[1] || '';
    if (!/\/FlateDecode\b/.test(dict)) continue;
    const start = sm.index + sm[0].length;
    const end = latin.indexOf('endstream', start);
    if (end <= start) continue;
    triedStreams++;
    let sliceEnd = end;
    while (sliceEnd > start && (bytes[sliceEnd - 1] === 0x0a || bytes[sliceEnd - 1] === 0x0d)) sliceEnd--;
    const comp = bytes.subarray(start, sliceEnd);
    const decomp = (await decompressBytes(comp, 'deflate')) || (await decompressBytes(comp, 'deflate-raw'));
    if (!decomp) continue;
    const txt = extractPdfOperators(new TextDecoder('iso-8859-1').decode(decomp));
    if (txt) chunks.push(txt);
    if (chunks.join('\n').length >= maxChars) break;
  }

  const combined = chunks.join('\n').trim();
  const readable = combined.length >= 20;
  const summary =
    `PDF${pages ? ` com ~${pages} pagina(s)` : ''}` +
    (title ? ` | Titulo: ${title}` : '') +
    (readable ? ` | ${combined.length} caracteres extraidos` : ' | sem camada de texto legivel (pode ser escaneado/imagem ou comprimido com fontes customizadas)');

  return {
    readable,
    extractedText: combined.slice(0, maxChars),
    summary,
    truncated: combined.length > maxChars,
    howToRead: readable
      ? 'Texto extraido dos streams do PDF. Para layout/tabelas complexas, use pdftotext, pdfplumber ou Adobe/Chrome.'
      : 'Este PDF nao tem texto extraivel diretamente (pode ser PDF escaneado/imagem, criptografado ou usar encoding de fonte CID/ToUnicode). Para ler, e necessario um leitor com suporte a PDF completo (pdf.js, pdftotext, pypdf/pdfplumber) ou OCR (Tesseract / modelo de visao com paginas convertidas em imagem).',
    needs: readable
      ? ['Leitor PDF (opcional para layout completo)']
      : ['Extrator PDF completo (pdftotext / pdf.js / pdfplumber)', 'ou OCR (Tesseract / Visao) caso seja PDF escaneado'],
  };
}

function extractPrintableStrings(bytes: Uint8Array, minLen = 5, maxChars = 1500): string {
  const sample = bytes.slice(0, Math.min(bytes.length, 65536));
  const out: string[] = [];
  let cur = '';
  let total = 0;
  for (let i = 0; i < sample.length; i++) {
    const c = sample[i];
    if (c >= 32 && c <= 126) {
      cur += String.fromCharCode(c);
    } else {
      if (cur.length >= minLen) {
        out.push(cur);
        total += cur.length + 1;
        if (total >= maxChars) break;
      }
      cur = '';
    }
  }
  if (cur.length >= minLen && total < maxChars) out.push(cur);
  return out.join(' | ').slice(0, maxChars);
}

function howToReadForBinary(det: DetectedFileType): { howToRead: string; needs: string[] } {
  switch (det.category) {
    case 'spreadsheet':
      return {
        howToRead: 'Planilha em formato binario legado (.xls). Para ler, converta para .xlsx ou .csv no Excel/LibreOffice, ou use uma biblioteca dedicada como xlrd/SheetJS.',
        needs: ['Conversao para CSV/XLSX (Excel/LibreOffice)', 'ou biblioteca xlrd / SheetJS'],
      };
    case 'document':
      return {
        howToRead: 'Documento em formato binario legado (.doc/.rtf). Para ler, salve como .docx, .pdf ou .txt no Word/LibreOffice, ou use antiword/LibreOffice CLI.',
        needs: ['Microsoft Word / LibreOffice Writer', 'ou conversao para DOCX/TXT'],
      };
    case 'presentation':
      return {
        howToRead: 'Apresentacao em formato binario legado (.ppt). Converta para .pptx ou .pdf no PowerPoint/LibreOffice Impress.',
        needs: ['PowerPoint / LibreOffice Impress', 'ou conversao para PPTX/PDF'],
      };
    case 'archive':
      return {
        howToRead: `Arquivo compactado (${det.label}). E necessario descompactar primeiro com 7-Zip, WinRAR, tar/gunzip ou ferramenta equivalente antes de ler os arquivos internos.`,
        needs: ['7-Zip / WinRAR / tar / gunzip'],
      };
    case 'database':
      return {
        howToRead: `Arquivo de banco de dados/dados binarios (${det.label}). Para ler, e necessario um cliente SQLite (sqlite3 / DB Browser for SQLite), DuckDB ou Python (sqlite3/pyarrow/pandas), ou exportar as tabelas para CSV/JSON.`,
        needs: ['Cliente SQLite / DuckDB / Python (sqlite3 ou pyarrow)', 'ou exportacao para CSV/JSON'],
      };
    case 'image':
      return {
        howToRead: `Imagem (${det.label}). Envie como foto no WhatsApp (ou em formato PNG/JPEG/WEBP ate 5 MB) para analise visual/OCR, ou use ferramenta de OCR/visao computacional.`,
        needs: ['Analise visual (envio como imagem PNG/JPEG/WEBP)', 'ou ferramenta de OCR'],
      };
    case 'audio':
      return {
        howToRead: `Arquivo de audio (${det.label}). Para ler o conteudo falado, e necessaria transcricao de audio (STT, ex.: Gemini/Whisper) ou conversao com FFmpeg.`,
        needs: ['Transcricao STT (Gemini / Whisper)', 'ou FFmpeg para conversao'],
      };
    case 'video':
      return {
        howToRead: `Arquivo de video (${det.label}). Para analisar, e necessario extrair quadros e trilha de audio com FFmpeg e aplicar visao + transcricao STT.`,
        needs: ['FFmpeg (extracao de audio/quadros)', 'Transcricao STT + modelo de visao'],
      };
    case 'executable':
      return {
        howToRead: `Arquivo binario executavel (${det.label}). Por seguranca nao e executado; para inspecao estatica sao necessarios analisadores de binario (strings, objdump, pefile, Ghidra).`,
        needs: ['Analise estatica (strings / pefile / objdump)'],
      };
    default:
      return {
        howToRead: `Formato binario nao legivel como texto puro (${det.label}${det.magic ? `, assinatura hex: ${det.magic}` : ''}). Para ler, e necessario o aplicativo/parser especifico desse formato ou exportar os dados em CSV, JSON, TXT ou PDF com texto.`,
        needs: ['Aplicativo ou parser especifico do formato', 'ou exportacao para CSV / JSON / TXT'],
      };
  }
}

export async function readAnyFile(
  bytes: Uint8Array,
  filename = 'arquivo',
  mimeHint = '',
  opts?: { maxChars?: number },
): Promise<ReadAnyFileResult> {
  const maxChars = Math.max(1000, Math.min(opts?.maxChars || DEFAULT_MAX_EXTRACT_CHARS, 32000));
  const safeName = String(filename || 'arquivo').trim() || 'arquivo';
  const det = detectFileType(bytes, safeName, mimeHint);

  if (!bytes || !bytes.length) {
    return {
      ok: true,
      readable: false,
      filename: safeName,
      category: det.category,
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: 0,
      magic: '',
      extractedText: '',
      summary: 'Arquivo vazio (0 bytes).',
      howToRead: 'O arquivo esta vazio (0 bytes); envie um arquivo com conteudo.',
      needs: ['Arquivo com conteudo nao vazio'],
    };
  }

  // GZIP: tenta descompactar e ler o conteudo interno recursivamente
  if (det.category === 'archive' && det.mime === 'application/gzip') {
    const inner = await decompressBytes(bytes, 'gzip');
    if (inner && inner.length) {
      const innerName = safeName.replace(/\.gz$/i, '') || 'conteudo';
      const innerRes = await readAnyFile(inner, innerName, '', { maxChars });
      return {
        ...innerRes,
        filename: safeName,
        size: bytes.length,
        summary: `Descompactado de GZIP (${formatByteSize(bytes.length)} -> ${formatByteSize(inner.length)}). ${innerRes.summary}`,
      };
    }
  }

  // CSV / TSV
  if (det.category === 'csv' || det.category === 'tsv') {
    const text = decodeTextSmart(bytes);
    const r = analyzeDelimitedText(text, det.category === 'tsv', maxChars);
    return {
      ok: true,
      readable: r.extractedText.length > 0,
      filename: safeName,
      category: det.category,
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: r.extractedText,
      summary: r.summary,
      howToRead: 'Arquivo tabular lido diretamente como texto delimitado.',
      needs: [],
      lines: r.lines,
      rows: r.rows,
      cols: r.cols,
      delimiter: r.delimiter,
      truncated: r.truncated,
    };
  }

  // JSON / NDJSON
  if (det.category === 'json') {
    const text = decodeTextSmart(bytes);
    let summary = `JSON (${formatByteSize(bytes.length)})`;
    let formatted = text;
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        const sampleKeys = parsed[0] && typeof parsed[0] === 'object' ? Object.keys(parsed[0]).slice(0, 12) : [];
        summary = `Array JSON com ${parsed.length} item(ns)` + (sampleKeys.length ? ` | Campos: ${sampleKeys.join(', ')}` : '');
      } else if (parsed && typeof parsed === 'object') {
        const keys = Object.keys(parsed);
        summary = `Objeto JSON com ${keys.length} chave(s): ${keys.slice(0, 15).join(', ')}`;
      }
      formatted = JSON.stringify(parsed, null, 2);
    } catch (_) {
      const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
      summary = `JSON/NDJSON com ${lines} linha(s)`;
    }
    return {
      ok: true,
      readable: formatted.trim().length > 0,
      filename: safeName,
      category: 'json',
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: formatted.slice(0, maxChars),
      summary,
      howToRead: 'Arquivo JSON lido diretamente.',
      needs: [],
      truncated: formatted.length > maxChars,
    };
  }

  // HTML / XML / SVG
  if (det.category === 'html' || det.category === 'xml') {
    const raw = decodeTextSmart(bytes);
    const cleaned = stripXmlTags(raw);
    const extracted = cleaned.length >= 20 ? cleaned : raw;
    return {
      ok: true,
      readable: extracted.trim().length > 0,
      filename: safeName,
      category: det.category,
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: extracted.slice(0, maxChars),
      summary: `${det.label} (${formatByteSize(bytes.length)}, ${extracted.length} caracteres de texto)`,
      howToRead: 'Documento de marcacao lido diretamente.',
      needs: [],
      truncated: extracted.length > maxChars,
    };
  }

  // Texto puro / codigo / log / markdown
  if (det.category === 'text') {
    const text = decodeTextSmart(bytes).replace(/\r\n/g, '\n');
    const lines = text.split('\n').length;
    return {
      ok: true,
      readable: text.trim().length > 0,
      filename: safeName,
      category: 'text',
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: text.slice(0, maxChars),
      summary: `${det.label} | ${lines} linha(s) | ${formatByteSize(bytes.length)}`,
      howToRead: 'Arquivo de texto lido diretamente.',
      needs: [],
      lines,
      truncated: text.length > maxChars,
    };
  }

  // ZIP / OOXML (XLSX, DOCX, PPTX) / ODF (ODS, ODT, ODP)
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    const z = await extractZipOrOffice(bytes, det, maxChars);
    return {
      ok: true,
      readable: z.readable,
      filename: safeName,
      category: z.category,
      label: z.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: z.extractedText,
      summary: z.summary,
      howToRead: z.howToRead,
      needs: z.needs,
      rows: z.rows,
      cols: z.cols,
      entries: z.entries,
      truncated: z.truncated,
    };
  }

  // PDF
  if (det.category === 'pdf') {
    const pdf = await extractPdf(bytes, maxChars);
    return {
      ok: true,
      readable: pdf.readable,
      filename: safeName,
      category: 'pdf',
      label: det.label,
      mime: det.mime,
      ext: det.ext,
      size: bytes.length,
      magic: det.magic,
      extractedText: pdf.extractedText,
      summary: pdf.summary,
      howToRead: pdf.howToRead,
      needs: pdf.needs,
      truncated: pdf.truncated,
    };
  }

  // Demais binarios: identifica tipo real + strings legiveis + o que e necessario para ler
  const guide = howToReadForBinary(det);
  const strings = extractPrintableStrings(bytes, 5, 1200);
  return {
    ok: true,
    readable: false,
    filename: safeName,
    category: det.category,
    label: det.label,
    mime: det.mime,
    ext: det.ext,
    size: bytes.length,
    magic: det.magic,
    extractedText: strings ? `[Strings legiveis encontradas no cabecalho/binario]\n${strings}` : '',
    summary: `${det.label} | ${formatByteSize(bytes.length)} | MIME: ${det.mime}${det.magic ? ` | Assinatura: ${det.magic}` : ''}`,
    howToRead: guide.howToRead,
    needs: guide.needs,
    truncated: false,
  };
}

/** Formata o resultado de readAnyFile em um bloco estruturado para enviar no contexto da IA. */
export function buildFileReportForAi(r: ReadAnyFileResult): string {
  const lines: string[] = [
    `[Arquivo recebido via WhatsApp]`,
    `Nome: ${r.filename}`,
    `Tipo identificado: ${r.label} (categoria: ${r.category})`,
    `Extensao: ${r.ext ? '.' + r.ext : '(sem extensao)'} | MIME: ${r.mime} | Tamanho: ${formatByteSize(r.size)}`,
  ];
  if (r.summary) lines.push(`Resumo tecnico: ${r.summary}`);
  if (r.readable && r.extractedText) {
    lines.push(`Leitura direta: SIM${r.truncated ? ' (conteudo truncado por tamanho)' : ''}`);
    lines.push(`--- CONTEUDO EXTRAIDO ---`);
    lines.push(r.extractedText);
    lines.push(`--- FIM DO CONTEUDO ---`);
  } else {
    lines.push(`Leitura direta: NAO`);
    lines.push(`O que e necessario para ler este arquivo: ${r.howToRead}`);
    if (r.needs?.length) lines.push(`Ferramentas/requisitos sugeridos: ${r.needs.join('; ')}`);
    if (r.extractedText) {
      lines.push(`Pistas extraidas do binario:`);
      lines.push(r.extractedText);
    }
  }
  return lines.join('\n');
}

// ---- Deteccao de QR Code / Codigo de barras em texto ----

/** Valida digito verificador GS1 (EAN-8, UPC-A 12, EAN-13, GTIN-14). */
export function isValidGtin(digits: string): boolean {
  const d = String(digits || '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  let sum = 0;
  for (let i = d.length - 2, pos = 0; i >= 0; i--, pos++) {
    const n = d.charCodeAt(i) - 48;
    sum += pos % 2 === 0 ? n * 3 : n;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === (d.charCodeAt(d.length - 1) - 48);
}

/** Le campos TLV (tag 2 digitos + tamanho 2 digitos + valor) de um payload EMV/PIX. */
function parseEmvTlv(s: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i + 4 <= s.length) {
    const tag = s.slice(i, i + 2);
    const lenStr = s.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) break;
    const len = Number(lenStr);
    const val = s.slice(i + 4, i + 4 + len);
    if (val.length < len) break;
    out.set(tag, val);
    i += 4 + len;
  }
  return out;
}

/** Classifica um payload de QR Code ou codigo de barras enviado em texto. */
export function detectCodePayload(raw: string): CodeDetection {
  const s = String(raw || '').trim();
  if (!s) return { detected: false, kind: 'unknown', label: '', value: '', isProduct: false };

  // PIX EMV (BR Code)
  if (/^000201/.test(s) && /br\.gov\.bcb\.pix/i.test(s)) {
    const tlv = parseEmvTlv(s);
    const merchant = (tlv.get('59') || '').trim();
    const city = (tlv.get('60') || '').trim();
    const amountRaw = (tlv.get('54') || '').trim();
    const amount = amountRaw && /^\d+(\.\d{1,2})?$/.test(amountRaw)
      ? `R$ ${amountRaw.replace('.', ',')}`
      : '';
    let pixKey = '';
    const acc = tlv.get('26') || '';
    if (acc) {
      const sub = parseEmvTlv(acc);
      pixKey = (sub.get('01') || '').trim();
    }
    let txid = '';
    const add = tlv.get('62') || '';
    if (add) {
      const sub = parseEmvTlv(add);
      txid = (sub.get('05') || '').trim();
    }
    const parts = [
      'Pagamento PIX',
      merchant ? `Recebedor: ${merchant}` : '',
      city ? `Cidade: ${city}` : '',
      amount ? `Valor: ${amount}` : '',
      pixKey ? `Chave PIX: ${pixKey}` : '',
      txid && txid !== '***' ? `Identificador: ${txid}` : '',
    ].filter(Boolean);
    return {
      detected: true,
      kind: 'pix',
      label: 'QR Code PIX (BR Code)',
      value: s,
      format: 'EMV-PIX',
      isProduct: false,
      details: parts.join(' | '),
    };
  }
  // Wi-Fi QR
  if (/^WIFI:/i.test(s)) {
    const ssid = (s.match(/S:([^;]*)/i)?.[1] || '').trim();
    const sec = (s.match(/T:([^;]*)/i)?.[1] || '').trim();
    return {
      detected: true,
      kind: 'wifi',
      label: 'QR Code de rede Wi-Fi',
      value: s,
      format: 'WIFI',
      isProduct: false,
      details: `Rede: ${ssid || '(nao informada)'}${sec ? ` | Seguranca: ${sec}` : ''}`,
    };
  }
  // vCard
  if (/^BEGIN:VCARD/i.test(s)) {
    const fn = (s.match(/^FN:(.+)$/im)?.[1] || '').trim();
    return {
      detected: true,
      kind: 'vcard',
      label: 'QR Code de contato (vCard)',
      value: s,
      format: 'VCARD',
      isProduct: false,
      details: fn ? `Contato: ${fn}` : 'Cartao de contato vCard.',
    };
  }
  // URL / Link
  if (/^https?:\/\/\S+$/i.test(s)) {
    return {
      detected: true,
      kind: 'url',
      label: 'Link / URL',
      value: s,
      format: 'URL',
      isProduct: false,
      details: 'Endereco web.',
    };
  }
  // Boleto bancario / convenio (44, 47 ou 48 digitos)
  const digitsOnly = s.replace(/[\s.-]/g, '');
  if (/^\d{44}$|^\d{47}$|^\d{48}$/.test(digitsOnly)) {
    return {
      detected: true,
      kind: 'boleto',
      label: 'Codigo de barras / linha digitavel de boleto',
      value: digitsOnly,
      format: digitsOnly.length === 44 ? 'ITF-44' : `Linha-${digitsOnly.length}`,
      isProduct: false,
      details: 'Codigo de pagamento bancario ou conta de consumo.',
    };
  }
  // Codigo de barras de produto (EAN-8, UPC-A, EAN-13, GTIN-14)
  if (/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(digitsOnly) && isValidGtin(digitsOnly)) {
    const fmt = digitsOnly.length === 13 ? 'EAN-13' : digitsOnly.length === 12 ? 'UPC-A' : digitsOnly.length === 8 ? 'EAN-8' : 'GTIN-14';
    return {
      detected: true,
      kind: 'product_barcode',
      label: `Codigo de barras de produto (${fmt})`,
      value: digitsOnly,
      format: fmt,
      isProduct: true,
      details: `Codigo comercial GTIN valido (${fmt}).`,
    };
  }
  // Geo
  if (/^geo:[-0-9.,]+/i.test(s)) {
    return { detected: true, kind: 'geo', label: 'Localizacao geografica (geo)', value: s, format: 'GEO', isProduct: false };
  }
  // Email / Telefone
  if (/^mailto:/i.test(s)) {
    return { detected: true, kind: 'email', label: 'Link de e-mail', value: s, format: 'MAILTO', isProduct: false };
  }
  if (/^tel:/i.test(s)) {
    return { detected: true, kind: 'phone', label: 'Link de telefone', value: s, format: 'TEL', isProduct: false };
  }
  return { detected: false, kind: 'unknown', label: '', value: s, isProduct: false };
}

/** Consulta opcional (timeout curto) no Open Food Facts para enriquecer codigo de barras de produto. */
export async function lookupProductByBarcode(code: string, timeoutMs = 2500): Promise<{ found: boolean; name?: string; brand?: string; quantity?: string; source?: string }> {
  const digits = String(code || '').replace(/\D/g, '');
  if (!isValidGtin(digits)) return { found: false };
  try {
    const r = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(digits)}.json?fields=product_name,brands,quantity`,
      {
        headers: { 'User-Agent': 'CanalQb-ESP32/1.0' },
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!r.ok) return { found: false };
    const j = await r.json().catch(() => ({}));
    const p = j?.product;
    if (!p || j?.status !== 1) return { found: false };
    const name = String(p.product_name || '').trim();
    const brand = String(p.brands || '').trim();
    const quantity = String(p.quantity || '').trim();
    if (!name && !brand) return { found: false };
    return { found: true, name, brand, quantity, source: 'Open Food Facts' };
  } catch (_) {
    return { found: false };
  }
}

export type DecodedImageCode = {
  format: string;
  value: string;
};

/** Classifica um codigo lido localmente de uma imagem (QR Code / codigo de barras). */
export function classifyDecodedCode(code: DecodedImageCode): CodeDetection {
  const raw = String(code?.value || '').trim();
  const fmt = String(code?.format || 'UNKNOWN').toUpperCase();
  const det = detectCodePayload(raw);
  if (det.detected) {
    return { ...det, format: det.format || fmt };
  }
  const isProductFmt = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'GTIN_14'].includes(fmt);
  if (isProductFmt) {
    const digits = raw.replace(/\D/g, '');
    const labelFmt =
      fmt === 'EAN_13' ? 'EAN-13' :
      fmt === 'EAN_8' ? 'EAN-8' :
      fmt === 'UPC_A' ? 'UPC-A' :
      fmt === 'UPC_E' ? 'UPC-E' : 'GTIN-14';
    return {
      detected: true,
      kind: 'product_barcode',
      label: `Codigo de barras de produto (${labelFmt})`,
      value: digits || raw,
      format: fmt,
      isProduct: true,
      details: `Codigo comercial lido de codigo de barras ${labelFmt} (digito verificador nao validado).`,
    };
  }
  return {
    detected: true,
    kind: 'unknown',
    label: `Codigo lido (${fmt})`,
    value: raw,
    format: fmt,
    isProduct: false,
    details: 'Conteudo lido automaticamente do codigo na imagem.',
  };
}

/**
 * Monta o relatorio de codigos lidos localmente de uma imagem para enviar no contexto da IA.
 * Para codigos de produto (GTIN), faz consulta opcional no Open Food Facts (ate 2 consultas).
 */
export async function buildImageCodeReport(
  codes: DecodedImageCode[],
): Promise<{ report: string; detections: CodeDetection[] }> {
  const detections: CodeDetection[] = [];
  const lines: string[] = [];
  let lookups = 0;
  for (const c of (codes || []).slice(0, 5)) {
    const det = classifyDecodedCode(c);
    if (!det.value) continue;
    detections.push(det);
    const fmt = String(c?.format || '').toUpperCase();
    const fmtLabel = fmt && det.format && det.format !== fmt ? `${fmt} (${det.format})` : (det.format || fmt || 'UNKNOWN');
    lines.push('[Codigo lido automaticamente na imagem]');
    lines.push(`Formato: ${fmtLabel}`);
    lines.push(`Tipo identificado: ${det.label}`);
    lines.push(`Conteudo: ${det.value}`);
    if (det.details) lines.push(`Detalhes: ${det.details}`);
    if (det.isProduct && lookups < 2) {
      lookups++;
      const prod = await lookupProductByBarcode(det.value).catch(() => ({ found: false }));
      if (prod.found) {
        const parts = [prod.name, prod.brand, prod.quantity].filter(Boolean);
        lines.push(`Produto encontrado (${prod.source}): ${parts.join(' - ')}`);
      }
    }
    lines.push('');
  }
  return { report: lines.join('\n').trim(), detections };
}
