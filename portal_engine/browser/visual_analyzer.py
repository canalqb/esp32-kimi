"""Captura de screenshots e OCR opcional."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Optional


def capture_screenshot(page: Any, path: Path, ocr: bool = False) -> Dict[str, Any]:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        page.screenshot(path=str(path), full_page=True, timeout=15000)
    except Exception:
        try:
            page.screenshot(path=str(path), full_page=False, timeout=10000)
        except Exception:
            return {"path": "", "ocr_text": "", "ok": False}
    info: Dict[str, Any] = {"path": str(path), "ocr_text": "", "ok": True}
    if ocr:
        try:
            from PIL import Image
            import pytesseract  # type: ignore

            with Image.open(path) as img:
                info["ocr_text"] = (pytesseract.image_to_string(img, lang="por+eng") or "")[:10000]
        except Exception:
            info["ocr_text"] = ""
    return info
