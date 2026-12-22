#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
CanalQb Technical Knowledge Cache
Le, indexa e pesquisa os manuais tecnicos da pasta manuais/ (PDF, DOCX, TXT,
XLSX, PPTX, HTML, imagens e links .url) usando SQLite + FTS5 + pesquisa hibrida
(keywords, sinonimos PT/EN, codigos de erro, part numbers e imagens extraidas).

Uso:
  python ferramentas/knowledge-agent.py --index
  python ferramentas/knowledge-agent.py --serve --port 8772
  python ferramentas/knowledge-agent.py --status
  python ferramentas/knowledge-agent.py --search "atolamento de papel 23.04"
"""
import argparse
import hashlib
import html as html_lib
import io
import json
import logging
import os
import re
import sqlite3
import sys
import threading
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MANUAIS = ROOT / "manuais"
DEFAULT_DATA = ROOT / "technical-knowledge-data"
DEFAULT_PORT = 8772
MAX_FILE_BYTES = 120 * 1024 * 1024
MAX_LINK_BYTES = 2 * 1024 * 1024
MAX_IMAGES_PER_DOC = 400
MIN_IMAGE_BYTES = 8 * 1024
CHUNK_CHARS = 1400
CHUNK_OVERLAP = 180
CACHE_TTL_SECONDS = 24 * 3600

SUPPORTED_TEXT = {".txt", ".md", ".csv", ".log"}
SUPPORTED_PDF = {".pdf"}
SUPPORTED_DOCX = {".docx"}
SUPPORTED_XLSX = {".xlsx", ".xlsm"}
SUPPORTED_PPTX = {".pptx"}
SUPPORTED_HTML = {".html", ".htm"}
SUPPORTED_IMAGE = {".png", ".jpg", ".jpeg", ".gif", ".bmp", ".tif", ".tiff", ".webp"}
SUPPORTED_URL = {".url", ".webloc"}
SUPPORTED_ALL = (
    SUPPORTED_TEXT | SUPPORTED_PDF | SUPPORTED_DOCX | SUPPORTED_XLSX
    | SUPPORTED_PPTX | SUPPORTED_HTML | SUPPORTED_IMAGE | SUPPORTED_URL
)

STOPWORDS = {
    "a", "o", "e", "de", "da", "do", "das", "dos", "em", "no", "na", "nos", "nas",
    "para", "por", "com", "sem", "um", "uma", "uns", "umas", "que", "se", "ao",
    "aos", "as", "os", "the", "of", "and", "or", "to", "in", "on", "for", "with",
    "is", "are", "be", "by", "at", "from", "this", "that", "it", "an", "as",
}

SYNONYMS: Dict[str, List[str]] = {
    "nao liga": ["no power", "power failure", "power supply", "sem energia", "nao inicializa", "startup failure", "alimentacao", "fonte"],
    "nao da sinal": ["no power", "sem energia", "nao liga", "power failure"],
    "sem energia": ["no power", "power failure", "power supply", "nao liga", "fonte"],
    "nao inicializa": ["startup failure", "power failure", "no power", "boot"],
    "atolamento": ["jam", "paper jam", "media jam", "clear jam", "papel preso", "atolando"],
    "atolando": ["jam", "paper jam", "atolamento", "papel preso"],
    "papel preso": ["paper jam", "jam", "atolamento"],
    "jam": ["atolamento", "paper jam", "papel preso", "media jam"],
    "toner": ["cartridge", "cartucho", "print cartridge", "supply"],
    "cartucho": ["toner", "cartridge", "print cartridge"],
    "fusor": ["fuser", "fuser unit", "fixing"],
    "rolete": ["roller", "pick roller", "feed roller", "roletes"],
    "roletes": ["roller", "rollers", "pick roller", "feed roller"],
    "sensor": ["sensor", "sensors", "flag", "atuador"],
    "guia": ["guide", "guides", "paper guide"],
    "nao imprime": ["no print", "print quality", "blank page", "sem impressao", "printhead"],
    "pagina em branco": ["blank page", "no print", "print quality"],
    "erro": ["error", "code", "codigo", "fault"],
    "codigo": ["code", "error", "erro", "fault"],
    "rede": ["network", "ethernet", "wifi", "wi-fi", "lan"],
    "bluetooth": ["bluetooth", "ble", "pairing", "pareamento"],
    "ruido": ["noise", "noisy", "barulho", "vibration"],
    "travamento": ["lock", "locked", "motor", "gear", "engrenagem"],
    "papel": ["paper", "media", "sheet"],
    "impressora": ["printer", "mfp", "device"],
    "manutencao": ["maintenance", "service", "manutencao"],
    "substituir": ["replace", "replacement", "remover", "remove", "trocar"],
    "verificar": ["check", "verify", "inspect", "test", "teste"],
    "limpar": ["clean", "cleaning", "limpeza"],
    "zebra": ["zebra", "zt411", "zt421", "industrial printer"],
    "lexmark": ["lexmark", "m3350", "ms531", "ms631", "ms632", "ms639", "xm3350", "mb2236"],
}

KNOWN_MODELS = [
    "M3350", "MS531", "MS631", "MS632", "MS639", "XM3350",
    "MB2236", "MB2338", "MB2442", "MB2546", "MX321", "MX421", "MX52x",
    "XM1242", "XM1246", "ZT411", "ZT421", "CS331", "CS431", "CX331", "CX431",
    "MX622", "MX632", "MS321", "MS421", "MS521", "MS621", "MS622",
]
KNOWN_BRANDS = ["Lexmark", "Zebra", "Brother", "HP", "Hewlett-Packard", "Xerox", "Canon", "Epson", "Samsung", "Kyocera", "Ricoh", "Toshiba", "Citizen", "Godex", "Argox", "Datamax", "Intermec"]

PART_RE = re.compile(
    r"(?:\b(?:P\s*/\s*N|PN|PART\s*(?:NO\.?|NUMBER)?|PART#|PE[Cc]A)\s*[:#\-]?\s*)([A-Z0-9][A-Z0-9./\-]{3,})"
    r"|\b((?:40X|38S|50F|57H|78C|70C|72K|74C|75P|80C|82K|85X|90X|92X|95X|99A|P\d{5,}|105\d{3,}|798\d{2,})[A-Z0-9.\-]*)\b"
    r"|\b((?:\d{2}[A-Z][0-9A-Z]{4,})[A-Z0-9.\-]*)\b",
    re.IGNORECASE,
)
PART_STOPWORDS = {
    "CARTUCHOS", "CARTUCHO", "MANEJO", "MUEBLE", "OPCIONES", "MEMORIA", "SOLUCIONES",
    "APLICACION", "TONER", "PAPEL", "BANDEJA", "UNIDAD", "FUENTE", "CABLE", "PUERTO",
    "PART", "NUMBER", "NUMERO", "PECA", "PECAS", "REFERENCIA", "MODELO", "SERIE",
}
ERROR_CODE_RE = re.compile(
    r"\b(?:\d{2}\.\d{2}|\d{3}\.\d{2}|E[- ]?\d{2,4}|[A-Z]\d{2,3}[-.]\d{2,3}|\d{2}-\d{2})\b",
    re.IGNORECASE,
)
MODEL_RE = re.compile(r"\b(?:" + "|".join(re.escape(m) for m in KNOWN_MODELS) + r")\b", re.IGNORECASE)
BRAND_RE = re.compile(r"\b(?:" + "|".join(re.escape(b) for b in KNOWN_BRANDS) + r")\b", re.IGNORECASE)
PROCEDURE_HINT_RE = re.compile(
    r"\b(?:replace|remove|check|verify|inspect|test|step|procedure|troubleshoot|diagnostic|"
    r"substituir|remover|verificar|testar|teste|procedimento|diagnostico|limpar|limpeza|"
    r"desmontar|montar|ajustar|conectar|desconectar|medir|tensao|voltagem)\b",
    re.IGNORECASE,
)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def fold(text: str) -> str:
    s = unicodedata.normalize("NFD", str(text or ""))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.lower()


def clean_text(text: str) -> str:
    s = str(text or "").replace("\x00", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def safe_filename(name: str) -> str:
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name)
    return name[:120] or "file"


def detect_meta(path: Path, text: str = "") -> Tuple[str, str, str]:
    hay = (path.name + "\n" + (text or "")[:6000])
    brands = []
    for m in BRAND_RE.finditer(hay):
        b = m.group(0)
        if b.lower() not in [x.lower() for x in brands]:
            brands.append(b)
    models = []
    for m in MODEL_RE.finditer(hay):
        mo = m.group(0).upper()
        if mo not in [x.upper() for x in models]:
            models.append(mo)
    manufacturer = brands[0] if brands else ""
    model = ", ".join(models[:8])
    return manufacturer, model, ", ".join(brands[:5])


def extract_codes(text: str) -> Tuple[List[str], List[str]]:
    codes: List[str] = []
    for m in ERROR_CODE_RE.finditer(text or ""):
        c = m.group(0).upper().replace(" ", "")
        if c not in codes:
            codes.append(c)
        if len(codes) >= 24:
            break
    parts: List[str] = []
    for m in PART_RE.finditer(text or ""):
        pn = (m.group(1) or m.group(2) or m.group(3) or "").strip().upper()
        if not pn or len(pn) < 4 or len(pn) > 40 or not re.search(r"\d", pn) or pn in PART_STOPWORDS:
            continue
        if pn not in parts:
            parts.append(pn)
        if len(parts) >= 24:
            break
    return codes, parts


def chunk_text(text: str, max_chars: int = CHUNK_CHARS, overlap: int = CHUNK_OVERLAP) -> List[str]:
    s = clean_text(text)
    if not s:
        return []
    if len(s) <= max_chars:
        return [s]
    paras = re.split(r"\n\s*\n", s)
    chunks: List[str] = []
    cur = ""
    for para in paras:
        para = para.strip()
        if not para:
            continue
        if len(cur) + len(para) + 2 <= max_chars:
            cur = (cur + "\n\n" + para).strip()
            continue
        if cur:
            chunks.append(cur)
        if len(para) <= max_chars:
            cur = para
            continue
        # Split long paragraph by sentences/words
        start = 0
        while start < len(para):
            end = min(len(para), start + max_chars)
            if end < len(para):
                cut = para.rfind(". ", start, end)
                if cut < start + max_chars // 2:
                    cut = para.rfind(" ", start, end)
                if cut > start:
                    end = cut + 1
            piece = para[start:end].strip()
            if piece:
                chunks.append(piece)
            if end >= len(para):
                break
            start = max(end - overlap, start + 1)
        cur = ""
    if cur:
        chunks.append(cur)
    return chunks


def section_of(text: str) -> str:
    for line in (text or "").splitlines():
        line = line.strip()
        if 3 <= len(line) <= 120 and not re.match(r"^[\d\s.\-]+$", line):
            return line[:120]
    return ""


class KnowledgeBase:
    def __init__(self, manuais_dir: Path, data_dir: Path, ocr: bool = False, fetch_links: bool = False):
        self.manuais_dir = Path(manuais_dir)
        self.data_dir = Path(data_dir)
        self.images_dir = self.data_dir / "extracted_images"
        self.logs_dir = self.data_dir / "logs"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.images_dir.mkdir(parents=True, exist_ok=True)
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "knowledge.db"
        self.ocr = ocr
        self.fetch_links = fetch_links
        self.logger = logging.getLogger("knowledge")
        self._lock = threading.RLock()
        self.conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys=ON")
        self.conn.execute("PRAGMA journal_mode=WAL")
        self._init_schema()
        self._mem_cache: Dict[str, Any] = {}

    def _init_schema(self) -> None:
        c = self.conn
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS documents (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              path TEXT UNIQUE NOT NULL,
              rel_path TEXT,
              name TEXT,
              ext TEXT,
              size INTEGER,
              mtime REAL,
              sha256 TEXT,
              doc_type TEXT,
              manufacturer TEXT,
              models TEXT,
              pages INTEGER DEFAULT 0,
              images_count INTEGER DEFAULT 0,
              chunks_count INTEGER DEFAULT 0,
              status TEXT DEFAULT 'pending',
              error TEXT,
              source_url TEXT,
              indexed_at TEXT,
              updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS chunks (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              doc_id INTEGER NOT NULL,
              page INTEGER,
              section TEXT,
              kind TEXT DEFAULT 'text',
              text TEXT NOT NULL,
              error_codes TEXT,
              part_numbers TEXT,
              image_ref TEXT,
              FOREIGN KEY(doc_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
              text, section, error_codes, part_numbers,
              content='chunks', content_rowid='id',
              tokenize='unicode61 remove_diacritics 2'
            );
            CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
              INSERT INTO chunks_fts(rowid, text, section, error_codes, part_numbers)
              VALUES (new.id, new.text, new.section, new.error_codes, new.part_numbers);
            END;
            CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
              INSERT INTO chunks_fts(chunks_fts, rowid, text, section, error_codes, part_numbers)
              VALUES ('delete', old.id, old.text, old.section, old.error_codes, old.part_numbers);
            END;
            CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
              INSERT INTO chunks_fts(chunks_fts, rowid, text, section, error_codes, part_numbers)
              VALUES ('delete', old.id, old.text, old.section, old.error_codes, old.part_numbers);
              INSERT INTO chunks_fts(rowid, text, section, error_codes, part_numbers)
              VALUES (new.id, new.text, new.section, new.error_codes, new.part_numbers);
            END;
            CREATE TABLE IF NOT EXISTS parts (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              doc_id INTEGER,
              page INTEGER,
              name TEXT,
              original_name TEXT,
              part_number TEXT,
              model TEXT,
              image_ref TEXT,
              context TEXT,
              UNIQUE(doc_id, page, part_number, name),
              FOREIGN KEY(doc_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS images (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              doc_id INTEGER,
              page INTEGER,
              file TEXT,
              caption TEXT,
              sha256 TEXT,
              width INTEGER,
              height INTEGER,
              ocr_text TEXT,
              UNIQUE(doc_id, page, file),
              FOREIGN KEY(doc_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS cache (
              key TEXT PRIMARY KEY,
              result_json TEXT,
              created_at TEXT,
              doc_versions TEXT
            );
            CREATE TABLE IF NOT EXISTS meta (
              k TEXT PRIMARY KEY,
              v TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(doc_id);
            CREATE INDEX IF NOT EXISTS idx_parts_pn ON parts(part_number);
            CREATE INDEX IF NOT EXISTS idx_images_doc ON images(doc_id);
            """
        )
        c.commit()

    def close(self) -> None:
        try:
            self.conn.close()
        except Exception:
            pass

    def _meta_set(self, k: str, v: str) -> None:
        self.conn.execute("INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))
        self.conn.commit()

    def _meta_get(self, k: str, default: str = "") -> str:
        row = self.conn.execute("SELECT v FROM meta WHERE k=?", (k,)).fetchone()
        return row["v"] if row else default

    def _doc_versions(self) -> str:
        rows = self.conn.execute("SELECT path, sha256 FROM documents ORDER BY path").fetchall()
        h = hashlib.sha256()
        for r in rows:
            h.update((str(r["path"]) + ":" + str(r["sha256"] or "")).encode("utf-8", "ignore"))
        return h.hexdigest()[:24]

    def _clear_doc_content(self, doc_id: int) -> None:
        self.conn.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
        self.conn.execute("DELETE FROM parts WHERE doc_id=?", (doc_id,))
        self.conn.execute("DELETE FROM images WHERE doc_id=?", (doc_id,))

    def _insert_chunk(self, doc_id: int, page: Optional[int], section: str, kind: str, text: str, image_ref: str = "") -> int:
        codes, parts = extract_codes(text)
        cur = self.conn.execute(
            "INSERT INTO chunks(doc_id,page,section,kind,text,error_codes,part_numbers,image_ref) VALUES(?,?,?,?,?,?,?,?)",
            (doc_id, page, section[:120], kind, text, " ".join(codes), " ".join(parts), image_ref),
        )
        return int(cur.lastrowid)

    def _insert_parts(self, doc_id: int, page: Optional[int], text: str, model: str, image_ref: str = "") -> None:
        seen = set()
        for m in PART_RE.finditer(text or ""):
            pn = (m.group(1) or m.group(2) or m.group(3) or "").strip().upper()
            if not pn or len(pn) < 4 or len(pn) > 40 or not re.search(r"\d", pn) or pn in PART_STOPWORDS or pn in seen:
                continue
            seen.add(pn)
            start = max(0, m.start() - 120)
            end = min(len(text), m.end() + 120)
            ctx = clean_text(text[start:end])
            name = ""
            for line in ctx.splitlines():
                if pn.lower() in line.lower():
                    name = line.strip()[:160]
                    break
            name = name or ("Peca " + pn)
            try:
                self.conn.execute(
                    "INSERT OR IGNORE INTO parts(doc_id,page,name,original_name,part_number,model,image_ref,context) VALUES(?,?,?,?,?,?,?,?)",
                    (doc_id, page, name, name, pn, model or "", image_ref, ctx[:600]),
                )
            except Exception:
                pass

    def _insert_image(self, doc_id: int, page: Optional[int], data: bytes, ext: str, caption: str, ocr_text: str = "") -> Optional[str]:
        if not data or len(data) < MIN_IMAGE_BYTES:
            return None
        h = sha256_bytes(data)
        existing = self.conn.execute("SELECT file FROM images WHERE doc_id=? AND sha256=? LIMIT 1", (doc_id, h)).fetchone()
        if existing:
            return str(existing["file"])
        ext = (ext or ".png").lower()
        if ext not in SUPPORTED_IMAGE:
            ext = ".png"
        fname = "doc%d_p%s_%s%s" % (doc_id, page if page is not None else 0, h[:12], ext)
        fpath = self.images_dir / fname
        if not fpath.exists():
            try:
                fpath.write_bytes(data)
            except Exception as e:
                self.logger.warning("falha ao salvar imagem %s: %s", fname, e)
                return None
        width = height = 0
        try:
            from PIL import Image  # type: ignore
            with Image.open(io.BytesIO(data)) as im:
                width, height = im.size
        except Exception:
            pass
        try:
            self.conn.execute(
                "INSERT OR IGNORE INTO images(doc_id,page,file,caption,sha256,width,height,ocr_text) VALUES(?,?,?,?,?,?,?,?)",
                (doc_id, page, fname, caption[:240], h, width, height, ocr_text[:4000]),
            )
        except Exception:
            return None
        return fname

    def _ocr_bytes(self, data: bytes) -> str:
        if not self.ocr:
            return ""
        try:
            import pytesseract  # type: ignore
            from PIL import Image  # type: ignore
            with Image.open(io.BytesIO(data)) as im:
                return pytesseract.image_to_string(im, lang="por+eng")[:4000]
        except Exception as e:
            self.logger.debug("OCR indisponivel: %s", e)
            return ""

    def _index_pdf(self, path: Path, doc_id: int, extract_images: bool) -> Tuple[int, int, int, str]:
        from pypdf import PdfReader  # type: ignore
        reader = PdfReader(str(path))
        pages = len(reader.pages)
        chunks_n = 0
        images_n = 0
        full_text_head = ""
        for idx, page in enumerate(reader.pages):
            pno = idx + 1
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            text = clean_text(text)
            if pno <= 3 and text:
                full_text_head += "\n" + text[:2000]
            if text:
                sec = section_of(text)
                for ch in chunk_text(text):
                    self._insert_chunk(doc_id, pno, sec, "text", ch)
                    self._insert_parts(doc_id, pno, ch, "")
                    chunks_n += 1
            if extract_images and images_n < MAX_IMAGES_PER_DOC:
                try:
                    imgs = list(getattr(page, "images", []) or [])
                except Exception:
                    imgs = []
                for im in imgs:
                    if images_n >= MAX_IMAGES_PER_DOC:
                        break
                    try:
                        data = im.data
                        name = getattr(im, "name", "") or ""
                        ext = Path(name).suffix.lower() or ".png"
                        if len(data) < MIN_IMAGE_BYTES:
                            continue
                        ocr_text = self._ocr_bytes(data) if (self.ocr and len(data) < 2 * 1024 * 1024) else ""
                        cap = ("%s - pagina %d" % (path.name, pno))
                        fname = self._insert_image(doc_id, pno, data, ext, cap, ocr_text)
                        if fname:
                            images_n += 1
                            if ocr_text:
                                for ch in chunk_text(ocr_text):
                                    self._insert_chunk(doc_id, pno, "OCR " + cap, "ocr", ch, fname)
                                    chunks_n += 1
                    except Exception:
                        continue
        return pages, chunks_n, images_n, full_text_head

    def _index_docx(self, path: Path, doc_id: int, extract_images: bool) -> Tuple[int, int, int, str]:
        import docx  # type: ignore
        d = docx.Document(str(path))
        chunks_n = 0
        images_n = 0
        parts_text: List[str] = []
        for p in d.paragraphs:
            if p.text and p.text.strip():
                parts_text.append(p.text.strip())
        for t in d.tables:
            for row in t.rows:
                cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
                if cells:
                    parts_text.append(" | ".join(cells))
        text = clean_text("\n".join(parts_text))
        sec = section_of(text)
        for ch in chunk_text(text):
            self._insert_chunk(doc_id, 1, sec, "text", ch)
            self._insert_parts(doc_id, 1, ch, "")
            chunks_n += 1
        if extract_images and images_n < MAX_IMAGES_PER_DOC:
            try:
                for rel in d.part.rels.values():
                    if "image" in rel.reltype:
                        blob = rel.target_part.blob
                        ext = Path(rel.target_part.partname).suffix.lower() or ".png"
                        fname = self._insert_image(doc_id, 1, blob, ext, path.name)
                        if fname:
                            images_n += 1
            except Exception:
                pass
        return 1, chunks_n, images_n, text[:4000]

    def _index_text(self, path: Path, doc_id: int) -> Tuple[int, int, int, str]:
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = raw.decode("latin-1", errors="replace")
        text = clean_text(text)
        chunks_n = 0
        sec = section_of(text)
        for ch in chunk_text(text):
            self._insert_chunk(doc_id, 1, sec, "text", ch)
            self._insert_parts(doc_id, 1, ch, "")
            chunks_n += 1
        return 1, chunks_n, 0, text[:4000]

    def _index_xlsx(self, path: Path, doc_id: int) -> Tuple[int, int, int, str]:
        import openpyxl  # type: ignore
        wb = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
        chunks_n = 0
        head = ""
        try:
            for ws in wb.worksheets:
                rows: List[str] = []
                for row in ws.iter_rows(values_only=True):
                    vals = [str(v).strip() for v in row if v is not None and str(v).strip()]
                    if vals:
                        rows.append(" | ".join(vals))
                    if len(rows) >= 400:
                        break
                text = clean_text("\n".join(rows))
                if text:
                    if not head:
                        head = text[:2000]
                    for ch in chunk_text(text):
                        self._insert_chunk(doc_id, 1, ws.title, "sheet", ch)
                        self._insert_parts(doc_id, 1, ch, "")
                        chunks_n += 1
        finally:
            wb.close()
        return 1, chunks_n, 0, head

    def _index_pptx(self, path: Path, doc_id: int, extract_images: bool) -> Tuple[int, int, int, str]:
        from pptx import Presentation  # type: ignore
        prs = Presentation(str(path))
        chunks_n = 0
        images_n = 0
        head = ""
        for i, slide in enumerate(prs.slides):
            texts = []
            for shape in slide.shapes:
                if hasattr(shape, "text") and shape.text and shape.text.strip():
                    texts.append(shape.text.strip())
                if extract_images and images_n < MAX_IMAGES_PER_DOC and hasattr(shape, "image"):
                    try:
                        img = shape.image
                        fname = self._insert_image(doc_id, i + 1, img.blob, "." + str(img.ext or "png"), "%s - slide %d" % (path.name, i + 1))
                        if fname:
                            images_n += 1
                    except Exception:
                        pass
            text = clean_text("\n".join(texts))
            if text:
                if not head:
                    head = text[:2000]
                for ch in chunk_text(text):
                    self._insert_chunk(doc_id, i + 1, "Slide %d" % (i + 1), "slide", ch)
                    self._insert_parts(doc_id, i + 1, ch, "")
                    chunks_n += 1
        return len(prs.slides), chunks_n, images_n, head

    def _index_html(self, path: Path, doc_id: int, source_url: str = "") -> Tuple[int, int, int, str]:
        from bs4 import BeautifulSoup  # type: ignore
        raw = path.read_bytes()
        try:
            html = raw.decode("utf-8")
        except UnicodeDecodeError:
            html = raw.decode("latin-1", errors="replace")
        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "noscript"]):
            tag.decompose()
        text = clean_text(soup.get_text("\n"))
        chunks_n = 0
        for ch in chunk_text(text):
            self._insert_chunk(doc_id, 1, section_of(text), "html", ch)
            self._insert_parts(doc_id, 1, ch, "")
            chunks_n += 1
        return 1, chunks_n, 0, text[:4000]

    def _index_image_file(self, path: Path, doc_id: int) -> Tuple[int, int, int, str]:
        data = path.read_bytes()
        ocr_text = self._ocr_bytes(data) if self.ocr else ""
        fname = self._insert_image(doc_id, 1, data, path.suffix.lower(), path.name, ocr_text)
        chunks_n = 0
        if ocr_text:
            for ch in chunk_text(ocr_text):
                self._insert_chunk(doc_id, 1, "OCR " + path.name, "ocr", ch, fname or "")
                chunks_n += 1
        return 1, chunks_n, 1 if fname else 0, ocr_text[:4000]

    def _index_url_file(self, path: Path, doc_id: int) -> Tuple[int, int, int, str, str]:
        raw = path.read_text(encoding="utf-8", errors="replace")
        m = re.search(r"^\s*URL\s*=\s*(.+)$", raw, re.IGNORECASE | re.MULTILINE)
        url = m.group(1).strip() if m else ""
        if not url and path.suffix.lower() == ".webloc":
            try:
                import plistlib
                pl = plistlib.loads(path.read_bytes())
                url = str(pl.get("URL", ""))
            except Exception:
                url = ""
        if not url:
            return 0, 0, 0, "", ""
        if not self.fetch_links:
            return 0, 0, 0, "", url
        if not is_safe_public_url(url):
            return 0, 0, 0, "", url
        try:
            import requests
            from bs4 import BeautifulSoup  # type: ignore
            r = requests.get(url, timeout=10, stream=True, headers={"User-Agent": "CanalQb-Knowledge/1.0"})
            r.raise_for_status()
            ctype = (r.headers.get("Content-Type") or "").lower()
            if "html" not in ctype and "text" not in ctype:
                return 0, 0, 0, "", url
            data = b""
            for chunk in r.iter_content(65536):
                data += chunk
                if len(data) > MAX_LINK_BYTES:
                    break
            html = data.decode(r.encoding or "utf-8", errors="replace")
            soup = BeautifulSoup(html, "html.parser")
            for tag in soup(["script", "style", "noscript"]):
                tag.decompose()
            text = clean_text(soup.get_text("\n"))
            chunks_n = 0
            for ch in chunk_text(text):
                self._insert_chunk(doc_id, 1, section_of(text), "link", ch)
                self._insert_parts(doc_id, 1, ch, "")
                chunks_n += 1
            return 1, chunks_n, 0, text[:4000], url
        except Exception as e:
            self.logger.warning("falha ao ler link %s: %s", url, e)
            return 0, 0, 0, "", url

    def _upsert_document(self, path: Path, rel: str, ext: str, size: int, mtime: float, sha: str, doc_type: str) -> int:
        now = now_iso()
        row = self.conn.execute("SELECT id, sha256 FROM documents WHERE path=?", (str(path),)).fetchone()
        if row:
            doc_id = int(row["id"])
            self.conn.execute(
                "UPDATE documents SET rel_path=?,name=?,ext=?,size=?,mtime=?,sha256=?,doc_type=?,status='indexing',error='',updated_at=? WHERE id=?",
                (rel, path.name, ext, size, mtime, sha, doc_type, now, doc_id),
            )
            self._clear_doc_content(doc_id)
            self.conn.commit()
            return doc_id
        cur = self.conn.execute(
            "INSERT INTO documents(path,rel_path,name,ext,size,mtime,sha256,doc_type,status,updated_at) VALUES(?,?,?,?,?,?,?,?,'indexing',?)",
            (str(path), rel, path.name, ext, size, mtime, sha, doc_type, now),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def index_file(self, path: Path, force: bool = False, extract_images: bool = True) -> Optional[Dict[str, Any]]:
        try:
            st = path.stat()
        except Exception as e:
            return {"path": str(path), "status": "error", "error": str(e)}
        if st.st_size > MAX_FILE_BYTES:
            return {"path": str(path), "status": "skipped", "error": "arquivo maior que o limite"}
        ext = path.suffix.lower()
        try:
            rel = str(path.relative_to(self.manuais_dir))
        except Exception:
            rel = path.name
        if ext not in SUPPORTED_ALL:
            doc_type = "unsupported"
        elif ext in SUPPORTED_PDF:
            doc_type = "pdf"
        elif ext in SUPPORTED_DOCX:
            doc_type = "docx"
        elif ext in SUPPORTED_TEXT:
            doc_type = "text"
        elif ext in SUPPORTED_XLSX:
            doc_type = "xlsx"
        elif ext in SUPPORTED_PPTX:
            doc_type = "pptx"
        elif ext in SUPPORTED_HTML:
            doc_type = "html"
        elif ext in SUPPORTED_IMAGE:
            doc_type = "image"
        else:
            doc_type = "link"
        try:
            sha = sha256_file(path)
        except Exception as e:
            return {"path": str(path), "status": "error", "error": str(e)}
        with self._lock:
            row = self.conn.execute("SELECT id, sha256, status FROM documents WHERE path=?", (str(path),)).fetchone()
            if row and not force and row["sha256"] == sha and row["status"] == "indexed":
                return {"path": str(path), "status": "unchanged", "id": int(row["id"])}
            doc_id = self._upsert_document(path, rel, ext, st.st_size, st.st_mtime, sha, doc_type)
            try:
                pages = chunks_n = images_n = 0
                head = ""
                source_url = ""
                if doc_type == "unsupported":
                    raise RuntimeError("formato nao suportado: " + ext)
                elif doc_type == "pdf":
                    pages, chunks_n, images_n, head = self._index_pdf(path, doc_id, extract_images)
                elif doc_type == "docx":
                    pages, chunks_n, images_n, head = self._index_docx(path, doc_id, extract_images)
                elif doc_type == "text":
                    pages, chunks_n, images_n, head = self._index_text(path, doc_id)
                elif doc_type == "xlsx":
                    pages, chunks_n, images_n, head = self._index_xlsx(path, doc_id)
                elif doc_type == "pptx":
                    pages, chunks_n, images_n, head = self._index_pptx(path, doc_id, extract_images)
                elif doc_type == "html":
                    pages, chunks_n, images_n, head = self._index_html(path, doc_id)
                elif doc_type == "image":
                    pages, chunks_n, images_n, head = self._index_image_file(path, doc_id)
                elif doc_type == "link":
                    pages, chunks_n, images_n, head, source_url = self._index_url_file(path, doc_id)
                manufacturer, models, _ = detect_meta(path, head)
                self.conn.execute(
                    "UPDATE documents SET manufacturer=?,models=?,pages=?,images_count=?,chunks_count=?,status=?,error=?,source_url=?,indexed_at=?,updated_at=? WHERE id=?",
                    (manufacturer, models, pages, images_n, chunks_n,
                     "indexed" if (chunks_n > 0 or doc_type in ("image", "link")) else "empty",
                     "", source_url, now_iso(), now_iso(), doc_id),
                )
                self.conn.commit()
                return {"path": str(path), "status": "indexed", "id": doc_id, "pages": pages, "chunks": chunks_n, "images": images_n, "manufacturer": manufacturer, "models": models}
            except Exception as e:
                self.conn.execute("UPDATE documents SET status='error',error=?,updated_at=? WHERE id=?", (str(e)[:500], now_iso(), doc_id))
                self.conn.commit()
                self.logger.warning("erro ao indexar %s: %s", path, e)
                return {"path": str(path), "status": "error", "id": doc_id, "error": str(e)}

    def scan_files(self) -> List[Path]:
        if not self.manuais_dir.exists():
            return []
        out: List[Path] = []
        for p in sorted(self.manuais_dir.rglob("*")):
            if p.is_file() and not p.name.startswith("~$"):
                out.append(p)
        return out

    def reindex(self, force: bool = False, extract_images: bool = True, progress: bool = False) -> Dict[str, Any]:
        files = self.scan_files()
        seen = {str(p) for p in files}
        removed = 0
        with self._lock:
            for row in self.conn.execute("SELECT id, path FROM documents").fetchall():
                if row["path"] not in seen:
                    self.conn.execute("DELETE FROM documents WHERE id=?", (row["id"],))
                    removed += 1
            self.conn.commit()
        stats = {"files": len(files), "indexed": 0, "unchanged": 0, "errors": 0, "skipped": 0, "removed": removed, "results": []}
        t0 = time.time()
        for i, p in enumerate(files):
            if progress:
                print("[%d/%d] %s" % (i + 1, len(files), p.name), flush=True)
            r = self.index_file(p, force=force, extract_images=extract_images)
            if not r:
                continue
            stats["results"].append(r)
            st = r.get("status")
            if st == "indexed":
                stats["indexed"] += 1
            elif st == "unchanged":
                stats["unchanged"] += 1
            elif st == "skipped":
                stats["skipped"] += 1
            else:
                stats["errors"] += 1
        stats["elapsed_s"] = round(time.time() - t0, 2)
        self._meta_set("last_index", now_iso())
        self._meta_set("last_index_stats", json.dumps({k: v for k, v in stats.items() if k != "results"}))
        self._clear_cache()
        return stats

    def _clear_cache(self) -> None:
        self._mem_cache.clear()
        try:
            self.conn.execute("DELETE FROM cache")
            self.conn.commit()
        except Exception:
            pass

    def cache_clear(self) -> Dict[str, Any]:
        self._clear_cache()
        return {"ok": True, "cleared": True}

    def _expand_terms(self, query: str) -> List[str]:
        f = fold(query)
        terms = re.findall(r"[a-z0-9][a-z0-9._\-/]{1,}", f)
        out: List[str] = []
        for t in terms:
            if t not in STOPWORDS and t not in out:
                out.append(t)
        for phrase, syns in SYNONYMS.items():
            if phrase in f:
                for s in syns:
                    for t in re.findall(r"[a-z0-9][a-z0-9._\-/]{1,}", s.lower()):
                        if t not in STOPWORDS and t not in out:
                            out.append(t)
        return out[:48]

    def _fts_query(self, terms: List[str]) -> str:
        parts = []
        for t in terms:
            t = t.replace('"', "")
            if not t:
                continue
            if re.search(r"[^a-z0-9_]", t):
                parts.append('"' + t + '"')
            else:
                parts.append(t)
        return " OR ".join(parts)

    def _doc_boost(self, doc: sqlite3.Row, query_fold: str) -> float:
        boost = 0.0
        models = fold(doc["models"] or "")
        brand = fold(doc["manufacturer"] or "")
        name = fold(doc["name"] or "")
        for m in KNOWN_MODELS:
            if m.lower() in query_fold and m.lower() in (models + " " + name):
                boost += 2.0
        for b in KNOWN_BRANDS:
            if b.lower() in query_fold and b.lower() in (brand + " " + name):
                boost += 1.0
        if doc["doc_type"] in ("pdf", "docx", "html", "text", "xlsx", "pptx"):
            boost += 0.1
        return boost

    def search(self, query: str, equipment: str = "", problem: str = "", symptoms: Optional[List[str]] = None,
               tests_done: Optional[List[str]] = None, top_k: int = 8, use_cache: bool = True) -> Dict[str, Any]:
        q = " ".join([x for x in [query, equipment, problem, " ".join(symptoms or []), " ".join(tests_done or [])] if x]).strip()
        if not q:
            return {"ok": False, "error": "consulta vazia"}
        qfold = fold(q)
        terms = self._expand_terms(q)
        if not terms:
            terms = [t for t in re.findall(r"[a-z0-9]+", qfold) if t not in STOPWORDS][:12]
        doc_versions = self._doc_versions()
        cache_key = hashlib.sha256((qfold + "|" + str(top_k) + "|" + doc_versions).encode("utf-8")).hexdigest()
        if use_cache:
            hit = self._mem_cache.get(cache_key)
            if hit and time.time() - hit["ts"] < CACHE_TTL_SECONDS:
                out = dict(hit["data"])
                out["cached"] = True
                return out
            try:
                row = self.conn.execute("SELECT result_json, created_at, doc_versions FROM cache WHERE key=?", (cache_key,)).fetchone()
                if row and row["doc_versions"] == doc_versions:
                    created = datetime.fromisoformat(str(row["created_at"]).replace("Z", "+00:00"))
                    if (datetime.now(timezone.utc) - created).total_seconds() < CACHE_TTL_SECONDS:
                        out = json.loads(row["result_json"])
                        out["cached"] = True
                        self._mem_cache[cache_key] = {"ts": time.time(), "data": out}
                        return out
            except Exception:
                pass

        # Exact code / part number boost
        codes, pns = extract_codes(q)
        fts = self._fts_query(terms)
        rows: List[sqlite3.Row] = []
        try:
            if fts:
                rows = self.conn.execute(
                    """
                    SELECT c.id, c.doc_id, c.page, c.section, c.kind, c.text, c.error_codes, c.part_numbers, c.image_ref,
                           bm25(chunks_fts, 1.0, 0.6, 2.5, 2.5) AS rank,
                           d.name AS doc_name, d.rel_path, d.manufacturer, d.models, d.doc_type, d.source_url
                    FROM chunks_fts
                    JOIN chunks c ON c.id = chunks_fts.rowid
                    JOIN documents d ON d.id = c.doc_id
                    WHERE chunks_fts MATCH ?
                    ORDER BY rank
                    LIMIT ?
                    """,
                    (fts, max(top_k * 6, 40)),
                ).fetchall()
        except Exception as e:
            self.logger.debug("FTS falhou (%s), usando fallback LIKE", e)
            rows = []
        if not rows:
            like_terms = [t for t in terms[:6] if len(t) >= 3]
            if like_terms:
                where = " OR ".join(["lower(c.text) LIKE ?" for _ in like_terms])
                params = ["%" + t + "%" for t in like_terms]
                rows = self.conn.execute(
                    "SELECT c.id, c.doc_id, c.page, c.section, c.kind, c.text, c.error_codes, c.part_numbers, c.image_ref, 0.0 AS rank, d.name AS doc_name, d.rel_path, d.manufacturer, d.models, d.doc_type, d.source_url FROM chunks c JOIN documents d ON d.id=c.doc_id WHERE " + where + " LIMIT ?",
                    params + [max(top_k * 4, 30)],
                ).fetchall()

        scored: List[Dict[str, Any]] = []
        for r in rows:
            text = str(r["text"] or "")
            tfold = fold(text)
            score = -float(r["rank"] or 0.0)  # bm25 is negative (smaller = better)
            score = max(score, 0.0) + 1.0
            for t in terms:
                if len(t) >= 3 and t in tfold:
                    score += 0.25
            for code in codes:
                if code.lower() in text.lower() or code.lower() in str(r["error_codes"] or "").lower():
                    score += 4.0
            for pn in pns:
                if pn.lower() in text.lower() or pn.lower() in str(r["part_numbers"] or "").lower():
                    score += 4.0
            if r["kind"] == "text":
                score += 0.2
            doc_row = {"models": r["models"], "manufacturer": r["manufacturer"], "name": r["doc_name"], "doc_type": r["doc_type"]}
            score += self._doc_boost(doc_row, qfold)  # type: ignore[arg-type]
            if PROCEDURE_HINT_RE.search(text):
                score += 0.5
            scored.append({
                "chunk_id": int(r["id"]),
                "doc_id": int(r["doc_id"]),
                "document": str(r["doc_name"] or ""),
                "rel_path": str(r["rel_path"] or ""),
                "page": int(r["page"]) if r["page"] is not None else None,
                "section": str(r["section"] or ""),
                "kind": str(r["kind"] or ""),
                "text": text,
                "snippet": text[:700] + ("..." if len(text) > 700 else ""),
                "score": round(score, 3),
                "error_codes": [x for x in str(r["error_codes"] or "").split() if x],
                "part_numbers": [x for x in str(r["part_numbers"] or "").split() if x],
                "image_ref": str(r["image_ref"] or ""),
                "source_url": str(r["source_url"] or ""),
                "manufacturer": str(r["manufacturer"] or ""),
                "models": str(r["models"] or ""),
            })
        scored.sort(key=lambda x: (-x["score"], x["document"], x["page"] or 0))
        # Deduplicate near-identical chunks
        seen_text = set()
        deduped = []
        for s in scored:
            key = hashlib.md5(s["text"][:400].encode("utf-8", "ignore")).hexdigest()
            if key in seen_text:
                continue
            seen_text.add(key)
            deduped.append(s)
            if len(deduped) >= top_k:
                break

        # Parts from parts table
        parts_out: List[Dict[str, Any]] = []
        seen_pn = set()
        for pn in pns:
            for pr in self.conn.execute(
                "SELECT p.*, d.name AS doc_name, d.rel_path FROM parts p JOIN documents d ON d.id=p.doc_id WHERE upper(p.part_number)=? LIMIT 8",
                (pn.upper(),),
            ).fetchall():
                key = (pr["part_number"], pr["doc_name"], pr["page"])
                if key in seen_pn:
                    continue
                seen_pn.add(key)
                parts_out.append(self._part_row(pr))
        for s in deduped:
            for pn in s["part_numbers"]:
                if pn in seen_pn:
                    continue
                pr = self.conn.execute(
                    "SELECT p.*, d.name AS doc_name, d.rel_path FROM parts p JOIN documents d ON d.id=p.doc_id WHERE p.doc_id=? AND upper(p.part_number)=? LIMIT 1",
                    (s["doc_id"], pn.upper()),
                ).fetchone()
                if pr:
                    seen_pn.add(pn)
                    parts_out.append(self._part_row(pr))
                if len(parts_out) >= 12:
                    break
            if len(parts_out) >= 12:
                break

        # Images from top chunks
        images_out: List[Dict[str, Any]] = []
        seen_img = set()
        for s in deduped[:4]:
            if s["image_ref"] and s["image_ref"] not in seen_img:
                im = self.conn.execute("SELECT * FROM images WHERE file=?", (s["image_ref"],)).fetchone()
                if im:
                    seen_img.add(s["image_ref"])
                    images_out.append(self._image_row(im, s["document"], s["page"]))
            for im in self.conn.execute(
                "SELECT * FROM images WHERE doc_id=? AND page=? LIMIT 3", (s["doc_id"], s["page"] or 0)
            ).fetchall():
                if im["file"] in seen_img:
                    continue
                seen_img.add(im["file"])
                images_out.append(self._image_row(im, s["document"], s["page"]))
                if len(images_out) >= 6:
                    break
            if len(images_out) >= 6:
                break

        procedures = [
            {
                "name": (s["section"] or ("Procedimento - pagina %s" % s["page"])),
                "description": s["snippet"],
                "document": s["document"],
                "page": s["page"],
                "score": s["score"],
                "source_url": s["source_url"],
            }
            for s in deduped[:6]
        ]
        sources = []
        seen_src = set()
        for s in deduped:
            key = (s["document"], s["page"])
            if key in seen_src:
                continue
            seen_src.add(key)
            sources.append({"document": s["document"], "page": s["page"], "section": s["section"], "source_url": s["source_url"]})
        eq = self.equipment_info(q) if (equipment or any(m.lower() in qfold for m in KNOWN_MODELS) or any(b.lower() in qfold for b in KNOWN_BRANDS)) else {"manufacturer": "", "model": "", "documents": []}
        out = {
            "ok": True,
            "query": q,
            "equipment": {"manufacturer": eq.get("manufacturer", ""), "model": eq.get("model", "")},
            "procedures": procedures,
            "parts": parts_out,
            "images": images_out,
            "sources": sources,
            "chunks": deduped,
            "cached": False,
            "generated_at": now_iso(),
            "ocr": self.ocr,
            "search_mode": "hybrid-fts5-synonyms",
        }
        try:
            self.conn.execute(
                "INSERT INTO cache(key,result_json,created_at,doc_versions) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET result_json=excluded.result_json,created_at=excluded.created_at,doc_versions=excluded.doc_versions",
                (cache_key, json.dumps(out, ensure_ascii=False), now_iso(), doc_versions),
            )
            self.conn.commit()
        except Exception:
            pass
        self._mem_cache[cache_key] = {"ts": time.time(), "data": out}
        return out

    def _part_row(self, pr: sqlite3.Row) -> Dict[str, Any]:
        return {
            "name": str(pr["name"] or ""),
            "original_name": str(pr["original_name"] or ""),
            "part_number": str(pr["part_number"] or ""),
            "model": str(pr["model"] or ""),
            "document": str(pr["doc_name"] or ""),
            "page": int(pr["page"]) if pr["page"] is not None else None,
            "image": str(pr["image_ref"] or ""),
            "image_url": ("/images/" + str(pr["image_ref"])) if pr["image_ref"] else "",
            "context": str(pr["context"] or ""),
        }

    def _image_row(self, im: sqlite3.Row, doc_name: str = "", page: Optional[int] = None) -> Dict[str, Any]:
        return {
            "file": str(im["file"] or ""),
            "url": "/images/" + str(im["file"] or ""),
            "document": doc_name,
            "page": int(im["page"]) if im["page"] is not None else page,
            "caption": str(im["caption"] or ""),
            "width": int(im["width"] or 0),
            "height": int(im["height"] or 0),
            "ocr_text": str(im["ocr_text"] or ""),
        }

    def equipment_info(self, name: str) -> Dict[str, Any]:
        q = fold(name)
        docs = self.conn.execute("SELECT * FROM documents ORDER BY name").fetchall()
        matched = []
        for d in docs:
            hay = fold((d["name"] or "") + " " + (d["models"] or "") + " " + (d["manufacturer"] or ""))
            if any(tok in hay for tok in re.findall(r"[a-z0-9]{2,}", q) if tok not in STOPWORDS):
                matched.append(d)
        manufacturers = []
        models = []
        for d in matched:
            if d["manufacturer"] and d["manufacturer"] not in manufacturers:
                manufacturers.append(d["manufacturer"])
            for m in re.split(r"[,\s]+", d["models"] or ""):
                if m and m not in models:
                    models.append(m)
        return {
            "ok": True,
            "query": name,
            "manufacturer": ", ".join(manufacturers[:4]),
            "model": ", ".join(models[:8]),
            "documents": [
                {
                    "name": d["name"], "rel_path": d["rel_path"], "doc_type": d["doc_type"],
                    "pages": d["pages"], "chunks": d["chunks_count"], "images": d["images_count"],
                    "manufacturer": d["manufacturer"], "models": d["models"], "status": d["status"],
                }
                for d in matched[:20]
            ],
        }

    def parts_search(self, query: str, limit: int = 20) -> Dict[str, Any]:
        q = fold(query)
        terms = [t for t in re.findall(r"[a-z0-9._\-/]{2,}", q) if t not in STOPWORDS]
        rows: List[sqlite3.Row] = []
        if terms:
            where = " OR ".join(["lower(p.part_number) LIKE ? OR lower(p.name) LIKE ? OR lower(p.context) LIKE ?" for _ in terms])
            params: List[Any] = []
            for t in terms[:6]:
                params += ["%" + t + "%", "%" + t + "%", "%" + t + "%"]
            rows = self.conn.execute(
                "SELECT p.*, d.name AS doc_name, d.rel_path FROM parts p JOIN documents d ON d.id=p.doc_id WHERE " + where + " LIMIT ?",
                params + [limit],
            ).fetchall()
        return {"ok": True, "query": query, "parts": [self._part_row(r) for r in rows]}

    def procedures_search(self, query: str, limit: int = 10) -> Dict[str, Any]:
        res = self.search(query, top_k=limit, use_cache=True)
        return {"ok": True, "query": query, "procedures": res.get("procedures", []), "sources": res.get("sources", [])}

    def images_search(self, query: str, limit: int = 12) -> Dict[str, Any]:
        res = self.search(query, top_k=6, use_cache=True)
        imgs = res.get("images", [])
        return {"ok": True, "query": query, "images": imgs[:limit]}

    def documents_list(self) -> Dict[str, Any]:
        rows = self.conn.execute("SELECT * FROM documents ORDER BY name").fetchall()
        return {
            "ok": True,
            "documents": [
                {
                    "id": r["id"], "name": r["name"], "rel_path": r["rel_path"], "ext": r["ext"],
                    "size": r["size"], "sha256": r["sha256"], "doc_type": r["doc_type"],
                    "manufacturer": r["manufacturer"], "models": r["models"], "pages": r["pages"],
                    "images": r["images_count"], "chunks": r["chunks_count"], "status": r["status"],
                    "error": r["error"], "source_url": r["source_url"], "indexed_at": r["indexed_at"],
                }
                for r in rows
            ],
        }

    def status(self) -> Dict[str, Any]:
        docs = self.conn.execute("SELECT COUNT(*) AS n, SUM(CASE WHEN status='indexed' THEN 1 ELSE 0 END) AS ok, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) AS err, SUM(CASE WHEN status='empty' THEN 1 ELSE 0 END) AS empty, SUM(CASE WHEN status='unsupported' THEN 1 ELSE 0 END) AS unsup FROM documents").fetchone()
        chunks = self.conn.execute("SELECT COUNT(*) AS n FROM chunks").fetchone()["n"]
        parts = self.conn.execute("SELECT COUNT(*) AS n FROM parts").fetchone()["n"]
        images = self.conn.execute("SELECT COUNT(*) AS n FROM images").fetchone()["n"]
        cache = self.conn.execute("SELECT COUNT(*) AS n FROM cache").fetchone()["n"]
        db_size = self.db_path.stat().st_size if self.db_path.exists() else 0
        img_size = sum(p.stat().st_size for p in self.images_dir.glob("*") if p.is_file()) if self.images_dir.exists() else 0
        return {
            "ok": True,
            "service": "CanalQb Technical Knowledge Cache",
            "version": "1.0.0",
            "manuais_dir": str(self.manuais_dir),
            "data_dir": str(self.data_dir),
            "documents_total": int(docs["n"] or 0),
            "documents_indexed": int(docs["ok"] or 0),
            "documents_error": int(docs["err"] or 0),
            "documents_empty": int(docs["empty"] or 0),
            "documents_unsupported": int(docs["unsup"] or 0),
            "chunks": int(chunks or 0),
            "parts": int(parts or 0),
            "images": int(images or 0),
            "cache_entries": int(cache or 0),
            "db_bytes": db_size,
            "images_bytes": img_size,
            "ocr_enabled": self.ocr,
            "ocr_available": bool(shutil_which("tesseract")),
            "fetch_links": self.fetch_links,
            "last_index": self._meta_get("last_index", ""),
            "last_index_stats": self._meta_get("last_index_stats", ""),
            "search_mode": "hybrid-fts5-synonyms",
            "embeddings": "nao configurado (pesquisa hibrida FTS5 + TF-IDF/sinonimos)",
            "generated_at": now_iso(),
        }

    def statistics(self) -> Dict[str, Any]:
        st = self.status()
        by_type = self.conn.execute("SELECT doc_type, COUNT(*) AS n FROM documents GROUP BY doc_type").fetchall()
        by_status = self.conn.execute("SELECT status, COUNT(*) AS n FROM documents GROUP BY status").fetchall()
        top_docs = self.conn.execute("SELECT name, pages, chunks_count, images_count FROM documents ORDER BY chunks_count DESC LIMIT 10").fetchall()
        st["by_type"] = {r["doc_type"]: r["n"] for r in by_type}
        st["by_status"] = {r["status"]: r["n"] for r in by_status}
        st["top_documents"] = [dict(r) for r in top_docs]
        return st


def shutil_which(cmd: str) -> Optional[str]:
    for p in os.environ.get("PATH", "").split(os.pathsep):
        cand = Path(p) / (cmd + (".exe" if os.name == "nt" else ""))
        if cand.exists():
            return str(cand)
    if os.name == "nt":
        for cand in [Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"), Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe")]:
            if cand.exists():
                return str(cand)
    return None


def is_safe_public_url(url: str) -> bool:
    try:
        u = urlparse(url)
        if u.scheme not in ("http", "https") or not u.hostname:
            return False
        host = u.hostname.lower()
        if host in ("localhost", "127.0.0.1", "::1") or host.endswith(".local"):
            return False
        import ipaddress
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        except ValueError:
            pass
        return True
    except Exception:
        return False


# ---------------- FastAPI ----------------
def build_app(kb: KnowledgeBase):
    from fastapi import FastAPI, HTTPException, Query, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse
    from fastapi.staticfiles import StaticFiles

    app = FastAPI(title="CanalQb Technical Knowledge Cache", version="1.0.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    token = os.environ.get("KNOWLEDGE_TOKEN", "").strip()

    def check_token(request: Request) -> None:
        if token and request.headers.get("x-api-token", "") != token:
            raise HTTPException(status_code=401, detail="token invalido")

    @app.get("/health")
    def health():
        return {"ok": True, "service": "knowledge-agent", "time": now_iso()}

    @app.get("/status")
    def status(request: Request):
        check_token(request)
        return kb.status()

    @app.get("/statistics")
    def statistics(request: Request):
        check_token(request)
        return kb.statistics()

    @app.get("/documents")
    def documents(request: Request):
        check_token(request)
        return kb.documents_list()

    @app.post("/search")
    async def search(request: Request):
        check_token(request)
        body = await request.json()
        q = str(body.get("query") or body.get("problema") or body.get("q") or "").strip()
        if not q:
            raise HTTPException(status_code=400, detail="query obrigatoria")
        return kb.search(
            q,
            equipment=str(body.get("equipment") or body.get("equipamento") or ""),
            problem=str(body.get("problem") or body.get("problema") or ""),
            symptoms=body.get("symptoms") or body.get("sintomas") or [],
            tests_done=body.get("tests_done") or body.get("testes_realizados") or [],
            top_k=int(body.get("top_k") or 8),
        )

    @app.post("/equipment")
    async def equipment(request: Request):
        check_token(request)
        body = await request.json()
        name = str(body.get("name") or body.get("equipment") or body.get("modelo") or body.get("query") or "").strip()
        return kb.equipment_info(name)

    @app.post("/parts")
    async def parts(request: Request):
        check_token(request)
        body = await request.json()
        q = str(body.get("query") or body.get("part_number") or body.get("q") or "").strip()
        return kb.parts_search(q, limit=int(body.get("limit") or 20))

    @app.post("/procedures")
    async def procedures(request: Request):
        check_token(request)
        body = await request.json()
        q = str(body.get("query") or body.get("problema") or body.get("q") or "").strip()
        return kb.procedures_search(q, limit=int(body.get("limit") or 10))

    @app.post("/images")
    async def images(request: Request):
        check_token(request)
        body = await request.json()
        q = str(body.get("query") or body.get("q") or "").strip()
        return kb.images_search(q, limit=int(body.get("limit") or 12))

    @app.post("/reindex")
    async def reindex(request: Request):
        check_token(request)
        try:
            body = await request.json()
        except Exception:
            body = {}
        force = bool(body.get("force", False))
        extract_images = bool(body.get("images", True))
        return kb.reindex(force=force, extract_images=extract_images)

    @app.post("/cache/clear")
    def cache_clear(request: Request):
        check_token(request)
        return kb.cache_clear()

    app.mount("/images", StaticFiles(directory=str(kb.images_dir)), name="images")
    return app


def watch_loop(kb: KnowledgeBase, interval: int = 30) -> None:
    while True:
        try:
            time.sleep(interval)
            files = kb.scan_files()
            changed = False
            with kb._lock:
                for p in files:
                    try:
                        st = p.stat()
                        row = kb.conn.execute("SELECT size, mtime FROM documents WHERE path=?", (str(p),)).fetchone()
                        if not row or int(row["size"] or 0) != st.st_size or abs(float(row["mtime"] or 0) - st.st_mtime) > 1.0:
                            changed = True
                            break
                    except Exception:
                        continue
                if not changed:
                    seen = {str(p) for p in files}
                    for row in kb.conn.execute("SELECT path FROM documents").fetchall():
                        if row["path"] not in seen:
                            changed = True
                            break
            if changed:
                kb.logger.info("alteracoes detectadas; reindexando...")
                kb.reindex(force=False, extract_images=True)
        except Exception as e:
            kb.logger.warning("watch_loop erro: %s", e)


def main() -> int:
    ap = argparse.ArgumentParser(description="CanalQb Technical Knowledge Cache")
    ap.add_argument("--manuais", default=os.environ.get("MANUAIS_DIR", str(DEFAULT_MANUAIS)))
    ap.add_argument("--data", default=os.environ.get("KNOWLEDGE_DATA_DIR", str(DEFAULT_DATA)))
    ap.add_argument("--index", action="store_true", help="indexa os manuais uma vez e sai")
    ap.add_argument("--reindex", action="store_true", help="forca reindexacao completa")
    ap.add_argument("--serve", action="store_true", help="inicia API FastAPI + watcher")
    ap.add_argument("--status", action="store_true", help="mostra status")
    ap.add_argument("--search", default="", help="pesquisa e imprime JSON")
    ap.add_argument("--ocr", action="store_true", help="habilita OCR via Tesseract nas imagens")
    ap.add_argument("--fetch-links", action="store_true", help="le URLs publicas de arquivos .url")
    ap.add_argument("--no-images", action="store_true", help="nao extrai imagens")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--watch-interval", type=int, default=30)
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    kb = KnowledgeBase(Path(args.manuais), Path(args.data), ocr=args.ocr, fetch_links=args.fetch_links)
    try:
        if args.reindex or args.index:
            stats = kb.reindex(force=args.reindex, extract_images=not args.no_images, progress=True)
            print(json.dumps({k: v for k, v in stats.items() if k != "results"}, ensure_ascii=False, indent=2))
            if not args.serve:
                return 0
        if args.status:
            print(json.dumps(kb.status(), ensure_ascii=False, indent=2))
            return 0
        if args.search:
            print(json.dumps(kb.search(args.search), ensure_ascii=False, indent=2))
            return 0
        if args.serve:
            import uvicorn
            app = build_app(kb)
            if args.watch_interval > 0:
                t = threading.Thread(target=watch_loop, args=(kb, args.watch_interval), daemon=True)
                t.start()
            print("Knowledge API em http://%s:%d (manuais=%s, data=%s)" % (args.host, args.port, kb.manuais_dir, kb.data_dir), flush=True)
            uvicorn.run(app, host=args.host, port=args.port, log_level="info")
            return 0
        ap.print_help()
        return 0
    finally:
        kb.close()


if __name__ == "__main__":
    raise SystemExit(main())
