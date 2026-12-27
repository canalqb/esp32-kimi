"""Gerenciador de Player/Streams do Portal Engine.

Permite:
- abrir janela de navegador na borda direita (modo portal/Netflix, sem burlar DRM);
- extrair candidatos de video/stream de paginas de portais autenticados;
- registrar/listar/resolver/remover streams (link direto, YouTube, Drive, HLS, DASH, portal, arquivo importado);
- servir arquivos locais com Range/206 e proxiar URLs externas com Range;
- informar URLs LAN para o ESP32 consultar.
"""
from __future__ import annotations

import base64
import binascii
import mimetypes
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

from .browser.playwright_driver import BrowserSession
from .config import Config
from .security.action_validator import is_allowed_url, validate_url

DRM_HOSTS = (
    "netflix.com",
    "disneyplus.com",
    "disney-plus.net",
    "primevideo.com",
    "hbomax.com",
    "max.com",
    "spotify.com",
    "globoplay.globo.com",
    "crunchyroll.com",
    "paramountplus.com",
    "peacocktv.com",
)

VIDEO_EXTS = (".mp4", ".webm", ".mov", ".m4v", ".mkv", ".ogv", ".avi", ".ts", ".flv", ".3gp")
AUDIO_EXTS = (".mp3", ".m4a", ".wav", ".ogg", ".oga", ".flac", ".aac", ".opus", ".wma")
STREAM_EXTS = (".m3u8", ".mpd")
ALL_MEDIA_EXTS = VIDEO_EXTS + AUDIO_EXTS + STREAM_EXTS

MIME_BY_EXT = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".m4v": "video/x-m4v",
    ".mkv": "video/x-matroska",
    ".ogv": "video/ogg",
    ".ts": "video/mp2t",
    ".3gp": "video/3gpp",
    ".avi": "video/x-msvideo",
    ".flv": "video/x-flv",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".oga": "audio/ogg",
    ".flac": "audio/flac",
    ".aac": "audio/aac",
    ".opus": "audio/opus",
    ".m3u8": "application/vnd.apple.mpegurl",
    ".mpd": "application/dash+xml",
    ".vtt": "text/vtt",
    ".srt": "application/x-subrip",
}

# Codecs modernos usados por servicos como Netflix e adaptados por dispositivo/navegador.
CODEC_VIDEO = ("h264", "vp9", "av1", "hevc", "hdr")
CODEC_AUDIO = ("aac", "heac", "xhe-aac", "eac3", "ac3", "opus", "flac", "mp3")
CODEC_ALL = CODEC_VIDEO + CODEC_AUDIO
CODEC_DRM = ("h264", "vp9", "av1", "hevc", "hdr", "aac", "eac3", "xhe-aac")
CODEC_LABELS = {
    "h264": "H.264 (AVC)",
    "vp9": "VP9",
    "av1": "AV1",
    "hevc": "HEVC (H.265)",
    "hdr": "HDR / Dolby Vision",
    "aac": "AAC",
    "heac": "HE-AAC",
    "xhe-aac": "xHE-AAC",
    "eac3": "Dolby Digital Plus (E-AC-3 5.1/Atmos)",
    "ac3": "Dolby Digital (AC-3)",
    "opus": "Opus",
    "flac": "FLAC",
    "mp3": "MP3",
}
CODEC_AUTO_VIDEO = ("av1", "vp9", "hevc", "h264")
CODEC_AUTO_AUDIO = ("eac3", "aac", "heac", "xhe-aac", "ac3", "opus", "flac", "mp3")
MIME_CODEC_HINTS = {
    "video/mp4": ("h264", "hevc", "av1", "aac", "eac3", "ac3", "xhe-aac"),
    "video/webm": ("vp9", "av1", "opus"),
    "video/quicktime": ("h264", "hevc", "aac"),
    "video/x-m4v": ("h264", "hevc", "av1", "aac", "eac3", "ac3", "xhe-aac"),
    "video/x-matroska": CODEC_ALL,
    "video/mp2t": ("h264", "hevc", "aac", "eac3", "ac3"),
    "audio/mp4": ("aac", "heac", "xhe-aac", "eac3", "ac3"),
    "audio/mpeg": ("mp3",),
    "audio/flac": ("flac",),
    "audio/ogg": ("opus",),
    "audio/opus": ("opus",),
    "audio/webm": ("opus",),
    "application/vnd.apple.mpegurl": CODEC_ALL,
    "application/dash+xml": CODEC_ALL,
}
CODEC_EXT_HINTS = {
    ".m3u8": ("hls", CODEC_ALL),
    ".mpd": ("dash", CODEC_ALL),
    ".mp4": ("", ("h264", "hevc", "av1", "aac", "eac3", "ac3", "xhe-aac")),
    ".m4v": ("", ("h264", "hevc", "av1", "aac", "eac3", "ac3", "xhe-aac")),
    ".mov": ("", ("h264", "hevc", "aac")),
    ".webm": ("", ("vp9", "av1", "opus")),
    ".mkv": ("", CODEC_ALL),
    ".ts": ("", ("h264", "hevc", "aac", "eac3", "ac3")),
    ".mp3": ("", ("mp3",)),
    ".flac": ("", ("flac",)),
    ".ogg": ("", ("opus",)),
    ".oga": ("", ("opus",)),
    ".opus": ("", ("opus",)),
    ".aac": ("", ("aac",)),
    ".m4a": ("", ("aac", "heac", "xhe-aac", "eac3", "ac3")),
    ".wav": ("", ()),
}
CODEC_PATTERNS = (
    ("hevc", r"(?:^|[^a-z0-9])(hevc|h\.?265|hvc1|hev1|h265)(?:[^a-z0-9]|$)"),
    ("av1", r"(?:^|[^a-z0-9])(av1|av01)(?:[^a-z0-9]|$)"),
    ("vp9", r"(?:^|[^a-z0-9])(vp9|vp09)(?:[^a-z0-9]|$)"),
    ("h264", r"(?:^|[^a-z0-9])(h264|h\.?264|avc1|avc)(?:[^a-z0-9]|$)"),
    ("eac3", r"(?:^|[^a-z0-9])(eac3|e-ac3|ec3|ec-3|ddp|atmos)(?:[^a-z0-9]|$)"),
    ("ac3", r"(?:^|[^a-z0-9])(ac3|ac-3)(?:[^a-z0-9]|$)"),
    ("xhe-aac", r"(?:^|[^a-z0-9])(xhe[-_]?aac|mp4a\.40\.42)(?:[^a-z0-9]|$)"),
    ("heac", r"(?:^|[^a-z0-9])(he[-_]?aac|mp4a\.40\.(?:5|29))(?:[^a-z0-9]|$)"),
    ("aac", r"(?:^|[^a-z0-9])(aac|mp4a\.40\.2)(?:[^a-z0-9]|$)"),
    ("opus", r"(?:^|[^a-z0-9])(opus)(?:[^a-z0-9]|$)"),
    ("flac", r"(?:^|[^a-z0-9])(flac)(?:[^a-z0-9]|$)"),
    ("mp3", r"(?:^|[^a-z0-9])(mp3)(?:[^a-z0-9]|$)"),
    ("hdr", r"(?:^|[^a-z0-9])(hdr|hdr10|hlg|dolby.?vision|dovi|dvh1|dvhe)(?:[^a-z0-9]|$)"),
)


def detect_codec_hints(url: str, mime: str = "") -> Dict[str, Any]:
    """Detecta hints de codec por URL/consulta/extensao/MIME sem abrir o arquivo."""
    raw = (url or "").strip()
    low = raw.lower()
    mime_low = (mime or "").lower().strip()
    hints: List[str] = []
    video_codec = ""
    audio_codec = ""
    hdr = False

    def _add(c: str) -> None:
        nonlocal video_codec, audio_codec, hdr
        if not c:
            return
        if c == "hdr":
            hdr = True
            if "hdr" not in hints:
                hints.append("hdr")
            return
        if c not in hints:
            hints.append(c)
        if c in ("h264", "vp9", "av1", "hevc") and not video_codec:
            video_codec = c
        elif c in ("aac", "heac", "xhe-aac", "eac3", "ac3", "opus", "flac", "mp3") and not audio_codec:
            audio_codec = c

    for codec, pat in CODEC_PATTERNS:
        if re.search(pat, low):
            _add(codec)

    ext = _ext_of(raw)
    manifest = ""
    container: List[str] = []
    if ext in CODEC_EXT_HINTS:
        man, c_list = CODEC_EXT_HINTS[ext]
        manifest = man
        container = list(c_list)
    if mime_low in MIME_CODEC_HINTS:
        if mime_low == "application/vnd.apple.mpegurl":
            manifest = manifest or "hls"
        elif mime_low == "application/dash+xml":
            manifest = manifest or "dash"
        for c in MIME_CODEC_HINTS[mime_low]:
            if c not in container:
                container.append(c)
    if manifest == "hls" or manifest == "dash":
        for c in CODEC_ALL:
            if c not in hints:
                hints.append(c)
    elif not hints and container:
        hints.extend(container)
    return {
        "video_codec": video_codec,
        "audio_codec": audio_codec,
        "codec_hints": hints,
        "container_codecs": container,
        "manifest": manifest,
        "hdr": hdr,
    }


CODEC_PROBE_JS = """() => {
    const ms = (window.MediaSource && MediaSource.isTypeSupported)
        ? (t) => { try { return !!MediaSource.isTypeSupported(t); } catch (e) { return false; } }
        : () => false;
    let v = null;
    try { v = document.createElement('video'); } catch (e) {}
    const can = (t) => {
        try { return !!(v && v.canPlayType && v.canPlayType(t)); } catch (e) { return false; }
    };
    const ok = (t) => ms(t) || can(t);
    return {
        video: {
            h264: ok('video/mp4; codecs="avc1.42E01E"') || ok('video/mp4; codecs="avc1.4D401F"') || ok('video/mp4; codecs="avc1.640028"'),
            vp9: ok('video/webm; codecs="vp9"') || ok('video/mp4; codecs="vp09.00.10.08"') || ok('video/mp4; codecs="vp09.02.10.10"'),
            av1: ok('video/mp4; codecs="av01.0.05M.08"') || ok('video/webm; codecs="av01.0.05M.08"') || ok('video/mp4; codecs="av01.0.08M.10"'),
            hevc: ok('video/mp4; codecs="hvc1.1.6.L93.B0"') || ok('video/mp4; codecs="hev1.1.6.L93.B0"'),
            hdr: ok('video/mp4; codecs="hvc1.2.4.L153.B0"') || ok('video/mp4; codecs="dvh1.05.06"'),
        },
        audio: {
            aac: ok('audio/mp4; codecs="mp4a.40.2"'),
            heac: ok('audio/mp4; codecs="mp4a.40.5"') || ok('audio/mp4; codecs="mp4a.40.29"'),
            'xhe-aac': ok('audio/mp4; codecs="mp4a.40.42"'),
            eac3: ok('audio/mp4; codecs="ec-3"') || ok('audio/mp4; codecs="ec-3.6"'),
            ac3: ok('audio/mp4; codecs="ac-3"'),
            opus: ok('audio/webm; codecs="opus"') || ok('audio/ogg; codecs="opus"'),
            flac: ok('audio/mp4; codecs="flac"') || ok('audio/ogg; codecs="flac"'),
            mp3: ok('audio/mpeg') || ok('audio/mp3'),
        },
    };
}"""

VIDEO_EXTRACT_JS = """() => {
    const out = {videos: [], iframes: [], metas: [], jsonld: [], resources: [], links: []};
    const abs = (u) => {
        try { return u ? new URL(u, location.href).href : ''; } catch (e) { return u || ''; }
    };
    const add = (arr, obj) => { if (obj && (obj.src || obj.url)) arr.push(obj); };
    document.querySelectorAll('video, audio').forEach(el => {
        const tag = el.tagName.toLowerCase();
        const srcs = [];
        const cur = el.currentSrc || el.src || '';
        if (cur) srcs.push(cur);
        el.querySelectorAll('source').forEach(s => {
            const ssrc = s.getAttribute('src') || s.src || '';
            if (ssrc) srcs.push(ssrc);
        });
        const poster = el.getAttribute('poster') || '';
        const title = el.getAttribute('title') || el.getAttribute('aria-label') || '';
        srcs.forEach((s, i) => out.videos.push({
            tag, src: abs(s), poster: abs(poster), title,
            duration: Number.isFinite(el.duration) ? el.duration : 0,
            width: el.videoWidth || 0, height: el.videoHeight || 0,
            source_index: i,
        }));
    });
    document.querySelectorAll('iframe').forEach(f => {
        const src = f.getAttribute('src') || f.src || '';
        if (src) out.iframes.push({src: abs(src), title: f.getAttribute('title') || '', id: f.id || ''});
    });
    document.querySelectorAll('meta').forEach(m => {
        const prop = (m.getAttribute('property') || m.getAttribute('name') || m.getAttribute('itemprop') || '').toLowerCase();
        const content = m.getAttribute('content') || '';
        if (!content) return;
        if (/og:video|twitter:player|contenturl|video:url|video:secure_url|og:audio/.test(prop)) {
            out.metas.push({prop, content: abs(content)});
        }
    });
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
        try {
            const data = JSON.parse(s.textContent || '{}');
            const walk = (o) => {
                if (!o || typeof o !== 'object') return;
                if (Array.isArray(o)) { o.forEach(walk); return; }
                if (o.contentUrl) out.jsonld.push({url: abs(String(o.contentUrl)), name: o.name || ''});
                if (o.embedUrl) out.jsonld.push({url: abs(String(o.embedUrl)), name: o.name || '', embed: true});
                Object.values(o).forEach(walk);
            };
            walk(data);
        } catch (e) {}
    });
    try {
        performance.getEntriesByType('resource').forEach(r => {
            const u = r.name || '';
            if (/\\.(m3u8|mpd|mp4|webm|mov|m4v|mkv|ts|mp3|m4a)(\\?|#|$)/i.test(u)) {
                out.resources.push({url: u, initiator: r.initiatorType || ''});
            }
        });
    } catch (e) {}
    document.querySelectorAll('a[href], source[src]').forEach(a => {
        const u = a.getAttribute('href') || a.getAttribute('src') || '';
        if (/\\.(m3u8|mpd|mp4|webm|mov|m4v|mkv|ts|mp3|m4a)(\\?|#|$)/i.test(u)) {
            out.links.push({url: abs(u), text: (a.innerText || a.getAttribute('title') || '').trim().slice(0, 120)});
        }
    });
    return out;
}"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _host_matches(host: str, domains: Tuple[str, ...]) -> bool:
    h = (host or "").lower().strip(".")
    for d in domains:
        if h == d or h.endswith("." + d):
            return True
    return False


def _ext_of(url: str) -> str:
    try:
        path = urllib.parse.urlparse(url).path
    except Exception:
        path = url
    return Path(path).suffix.lower()


def _is_http_url(url: str) -> bool:
    try:
        p = urllib.parse.urlparse(url)
        return p.scheme in ("http", "https") and bool(p.netloc)
    except Exception:
        return False


class PlayerManager:
    def __init__(self, engine: Any):
        self.engine = engine
        self.config: Config = engine.config
        self.db = engine.db
        self.vault = engine.vault
        self.streams_dir: Path = self.config.streams_dir
        self.streams_dir.mkdir(parents=True, exist_ok=True)
        self._windows: Dict[str, Dict[str, Any]] = {}
        self._win_lock = threading.RLock()

    # -- rede / URLs ------------------------------------------------------
    def lan_ip(self) -> str:
        ip = ""
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            try:
                s.connect(("8.8.8.8", 80))
                ip = s.getsockname()[0]
            finally:
                s.close()
        except Exception:
            ip = ""
        if not ip or ip.startswith("127."):
            try:
                ip = socket.gethostbyname(socket.gethostname())
            except Exception:
                ip = "127.0.0.1"
        return ip

    def port(self) -> int:
        try:
            return int(os.environ.get("PORTAL_ENGINE_PORT") or 8790)
        except Exception:
            return 8790

    def lan_base_url(self) -> str:
        return f"http://{self.lan_ip()}:{self.port()}"

    def local_base_url(self) -> str:
        return f"http://127.0.0.1:{self.port()}"

    # -- deteccao de fonte ------------------------------------------------
    def detect_source(self, url: str) -> Dict[str, Any]:
        det = self._detect_source_base(url)
        raw = (url or "").strip()
        if not raw:
            return det
        if det.get("kind") in ("stream", "portal", "ref", "unknown"):
            det.setdefault("codec_hints", [])
            return det
        if det.get("drm") or det.get("mode") == "portal_browser":
            det["codec_hints"] = list(CODEC_DRM)
            det["drm_codecs"] = True
            det["codec_note"] = (
                "Negociacao automatica de codecs no player oficial "
                "(H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC)."
            )
            return det
        ch = detect_codec_hints(raw, str(det.get("mime") or ""))
        for k, v in ch.items():
            if v and not det.get(k):
                det[k] = v
        return det

    def _detect_source_base(self, url: str) -> Dict[str, Any]:
        raw = (url or "").strip()
        if not raw:
            return {"kind": "unknown", "mode": "unknown", "drm": False}
        low = raw.lower()

        # marcadores / prefixos internos
        m = re.search(r"\[\[canalqb_stream:([A-Za-z0-9_\-]+)\]\]", raw)
        if m:
            return {"kind": "stream", "mode": "stream", "stream_id": m.group(1), "drm": False}
        if low.startswith("stream:"):
            return {"kind": "stream", "mode": "stream", "stream_id": raw.split(":", 1)[1].strip(), "drm": False}
        if low.startswith("portal:"):
            return {"kind": "portal", "mode": "portal", "portal_ref": raw.split(":", 1)[1].strip(), "drm": False}
        if low.startswith("drive:"):
            fid = raw.split(":", 1)[1].strip()
            if fid:
                return {
                    "kind": "drive", "mode": "embed", "drm": False,
                    "direct": f"https://drive.google.com/uc?export=download&id={fid}",
                    "embed": f"https://drive.google.com/file/d/{fid}/preview",
                }
        if low.startswith("blob:") or low.startswith("data:"):
            return {"kind": "native", "mode": "native", "drm": False}

        try:
            parsed = urllib.parse.urlparse(raw)
        except Exception:
            parsed = None
        if not parsed or parsed.scheme not in ("http", "https") or not parsed.netloc:
            # pode ser id de portal/slug ou id de stream
            return {"kind": "ref", "mode": "ref", "drm": False, "ref": raw}

        host = (parsed.hostname or "").lower()
        path = parsed.path or ""
        query = urllib.parse.parse_qs(parsed.query or "")

        if _host_matches(host, DRM_HOSTS):
            return {"kind": "netflix" if "netflix" in host else "drm", "mode": "portal_browser", "drm": True, "open_url": raw}

        # YouTube
        if _host_matches(host, ("youtube.com", "youtu.be", "youtube-nocookie.com")):
            vid = ""
            if "youtu.be" in host:
                vid = path.strip("/").split("/")[0]
            elif "watch" in path:
                vid = (query.get("v") or [""])[0]
            elif re.search(r"/(shorts|embed|live|v)/([^/?#]+)", path):
                vid = re.search(r"/(shorts|embed|live|v)/([^/?#]+)", path).group(2)
            if vid:
                return {
                    "kind": "youtube", "mode": "embed", "drm": False, "video_id": vid,
                    "embed": f"https://www.youtube.com/embed/{vid}?autoplay=1&rel=0&playsinline=1",
                    "direct": raw,
                }
            return {"kind": "youtube", "mode": "embed", "drm": False, "embed": raw, "direct": raw}

        # Vimeo
        if _host_matches(host, ("vimeo.com", "player.vimeo.com")):
            mm = re.search(r"/(\d{5,})", path)
            if mm:
                return {
                    "kind": "vimeo", "mode": "embed", "drm": False, "video_id": mm.group(1),
                    "embed": f"https://player.vimeo.com/video/{mm.group(1)}?autoplay=1",
                    "direct": raw,
                }
            return {"kind": "vimeo", "mode": "embed", "drm": False, "embed": raw, "direct": raw}

        # Twitch
        if _host_matches(host, ("twitch.tv", "clips.twitch.tv")):
            parent = "esp32.canalqb.com.br"
            if "clips.twitch.tv" in host:
                cid = path.strip("/").split("/")[0]
                if cid:
                    return {"kind": "twitch", "mode": "embed", "drm": False, "embed": f"https://clips.twitch.tv/embed?clip={cid}&parent={parent}", "direct": raw}
            mvid = re.search(r"/videos/(\d+)", path)
            if mvid:
                return {"kind": "twitch", "mode": "embed", "drm": False, "embed": f"https://player.twitch.tv/?video={mvid.group(1)}&parent={parent}&autoplay=true", "direct": raw}
            ch = path.strip("/").split("/")[0]
            if ch:
                return {"kind": "twitch", "mode": "embed", "drm": False, "embed": f"https://player.twitch.tv/?channel={urllib.parse.quote(ch)}&parent={parent}&autoplay=true", "direct": raw}
            return {"kind": "twitch", "mode": "embed", "drm": False, "embed": raw, "direct": raw}

        # Dailymotion
        if _host_matches(host, ("dailymotion.com", "dai.ly")):
            mm = re.search(r"/video/([A-Za-z0-9]+)", path) or re.search(r"/([A-Za-z0-9]+)$", path)
            if mm:
                return {"kind": "dailymotion", "mode": "embed", "drm": False, "embed": f"https://www.dailymotion.com/embed/video/{mm.group(1)}", "direct": raw}
            return {"kind": "dailymotion", "mode": "embed", "drm": False, "embed": raw, "direct": raw}

        # Google Drive
        if _host_matches(host, ("drive.google.com", "docs.google.com")):
            fid = ""
            mm = re.search(r"/file/d/([A-Za-z0-9_\-]+)", path)
            if mm:
                fid = mm.group(1)
            elif query.get("id"):
                fid = query["id"][0]
            elif re.search(r"/d/([A-Za-z0-9_\-]+)", path):
                fid = re.search(r"/d/([A-Za-z0-9_\-]+)", path).group(1)
            if fid:
                return {
                    "kind": "drive", "mode": "embed", "drm": False, "file_id": fid,
                    "direct": f"https://drive.google.com/uc?export=download&id={fid}",
                    "embed": f"https://drive.google.com/file/d/{fid}/preview",
                }
            return {"kind": "drive", "mode": "embed", "drm": False, "embed": raw, "direct": raw}

        # Extensoes de midia/stream
        ext = _ext_of(raw)
        if ext == ".m3u8":
            return {"kind": "hls", "mode": "hls", "drm": False, "hls_url": raw, "direct": raw}
        if ext == ".mpd":
            return {"kind": "dash", "mode": "dash", "drm": False, "dash_url": raw, "direct": raw}
        if ext in VIDEO_EXTS:
            return {"kind": "native", "mode": "native", "drm": False, "direct": raw, "mime": MIME_BY_EXT.get(ext, "video/mp4")}
        if ext in AUDIO_EXTS:
            return {"kind": "audio", "mode": "native", "drm": False, "direct": raw, "mime": MIME_BY_EXT.get(ext, "audio/mpeg")}

        return {"kind": "url", "mode": "native", "drm": False, "direct": raw}

    # -- registro / persistencia -----------------------------------------
    def _enrich(self, row: Dict[str, Any]) -> Dict[str, Any]:
        if not row:
            return {}
        sid = row["id"]
        meta = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        base = self.lan_base_url()
        play_url = ""
        if row.get("file_path") and Path(row["file_path"]).is_file():
            play_url = f"{base}/player/stream/{sid}"
        elif row.get("url"):
            play_url = f"{base}/player/proxy?url={urllib.parse.quote(row['url'], safe='')}"
        out = dict(row)
        out["marker"] = row.get("marker") or f"[[canalqb_stream:{sid}]]"
        out["play_url"] = play_url
        out["lan_url"] = play_url
        out["esp32_url"] = play_url
        out["proxy_url"] = f"{base}/player/proxy?url={urllib.parse.quote(row['url'], safe='')}" if row.get("url") else ""
        out["kind"] = meta.get("kind") or row.get("source_type") or "url"
        out["embed_url"] = meta.get("embed") or ""
        out["direct_url"] = meta.get("direct") or (row.get("url") if row.get("source_type") in ("url", "native", "hls", "dash", "audio") else "")
        out["open_url"] = meta.get("open_url") or row.get("url") or ""
        det = self.detect_source(row.get("url") or meta.get("original_url") or meta.get("filename") or "")
        meta_hints = meta.get("codec_hints") if isinstance(meta.get("codec_hints"), list) else []
        out["codecs"] = meta.get("codecs") if isinstance(meta.get("codecs"), (list, dict)) else (meta_hints or det.get("codec_hints") or [])
        out["codec_hints"] = meta_hints or det.get("codec_hints") or []
        out["video_codec"] = str(meta.get("video_codec") or det.get("video_codec") or "")
        out["audio_codec"] = str(meta.get("audio_codec") or det.get("audio_codec") or "")
        out["codec_pref"] = meta.get("codec_pref") if isinstance(meta.get("codec_pref"), dict) else {}
        out["codec_note"] = str(meta.get("codec_note") or det.get("codec_note") or "")
        return out

    def register_stream(self, data: Dict[str, Any]) -> Dict[str, Any]:
        data = dict(data or {})
        url = str(data.get("url") or "").strip()
        portal_id = str(data.get("portal_id") or "").strip()
        title = str(data.get("title") or "").strip()
        portal = None
        if portal_id:
            try:
                portal = self.engine.portals.get(portal_id)
            except Exception:
                portal = None
            if portal and not url:
                url = portal.get("url") or ""
            if portal and not title:
                title = portal.get("name") or url
        if not url and not portal_id:
            raise ValueError("Informe url ou portal_id para registrar o stream")
        if url and not _is_http_url(url) and not re.match(r"^(drive:|stream:|portal:|blob:|data:)", url, re.I):
            raise ValueError("URL invalida: informe http(s) ou drive:/stream:/portal:")
        det = self.detect_source(url) if url else {"kind": "portal", "mode": "portal_browser", "drm": False}
        if det.get("kind") == "ref" and det.get("ref"):
            # tenta resolver como portal
            try:
                p = self.engine.portals.get(det["ref"])
                if p:
                    portal = p
                    portal_id = p["id"]
                    url = p.get("url") or ""
                    title = title or p.get("name") or url
                    det = self.detect_source(url)
            except Exception:
                pass
        sid = re.sub(r"[^A-Za-z0-9_\-]", "", str(data.get("id") or ""))[:48] or f"st_{uuid.uuid4().hex[:10]}"
        source_type = str(data.get("source_type") or det.get("kind") or "url")
        drm = bool(data.get("drm") if data.get("drm") is not None else det.get("drm"))
        meta = dict(data.get("metadata") or {}) if isinstance(data.get("metadata"), dict) else {}
        body_hints = data.get("codec_hints") if isinstance(data.get("codec_hints"), list) else []
        body_codecs = data.get("codecs") if isinstance(data.get("codecs"), (list, dict)) else []
        body_pref = data.get("codec_pref") if isinstance(data.get("codec_pref"), dict) else {}
        meta.update({
            "kind": det.get("kind") or source_type,
            "mode": det.get("mode") or "native",
            "drm": drm,
            "original_url": url,
            "embed": det.get("embed") or "",
            "direct": det.get("direct") or "",
            "open_url": det.get("open_url") or url,
            "portal_name": (portal or {}).get("name") or "",
            "codec_hints": body_hints or det.get("codec_hints") or [],
            "video_codec": str(data.get("video_codec") or det.get("video_codec") or ""),
            "audio_codec": str(data.get("audio_codec") or det.get("audio_codec") or ""),
            "codecs": body_codecs or [],
            "codec_pref": body_pref,
            "codec_note": str(det.get("codec_note") or ""),
        })
        now = now_iso()
        existing = self.db.get_media_stream(sid)
        row = {
            "id": sid,
            "title": title or det.get("kind") or "Stream",
            "source_type": source_type,
            "url": url,
            "portal_id": portal_id or (portal or {}).get("id") or "",
            "mime": str(data.get("mime") or MIME_BY_EXT.get(_ext_of(url), "")),
            "size": int(data.get("size") or (existing or {}).get("size") or 0),
            "file_path": str(data.get("file_path") or (existing or {}).get("file_path") or ""),
            "marker": f"[[canalqb_stream:{sid}]]",
            "drm": drm,
            "metadata": meta,
            "created_at": (existing or {}).get("created_at") or now,
            "updated_at": now,
        }
        saved = self.db.upsert_media_stream(row)
        enriched = self._enrich(saved)
        return {
            "ok": True,
            "stream": enriched,
            "id": sid,
            "marker": enriched["marker"],
            "esp32_url": enriched["esp32_url"],
            "play_url": enriched["play_url"],
            "mode": meta.get("mode"),
            "drm": drm,
            "codecs": enriched.get("codecs") or [],
            "codec_hints": enriched.get("codec_hints") or [],
            "video_codec": enriched.get("video_codec") or "",
            "audio_codec": enriched.get("audio_codec") or "",
            "codec_note": enriched.get("codec_note") or "",
        }

    def import_stream(self, data: Dict[str, Any]) -> Dict[str, Any]:
        data = dict(data or {})
        b64 = data.get("content_base64") or data.get("content") or data.get("data")
        if not isinstance(b64, str) or not b64.strip():
            raise ValueError("Informe content_base64 com o conteudo do arquivo")
        if "," in b64[:100] and b64.lstrip().startswith("data:"):
            b64 = b64.split(",", 1)[1]
        try:
            raw = base64.b64decode(b64, validate=False)
        except (binascii.Error, ValueError) as exc:
            raise ValueError(f"content_base64 invalido: {exc}") from exc
        if not raw:
            raise ValueError("Arquivo vazio")
        if len(raw) > 300 * 1024 * 1024:
            raise ValueError("Arquivo muito grande (limite 300 MB)")
        filename = Path(str(data.get("filename") or "video.mp4")).name
        filename = re.sub(r"[^A-Za-z0-9._\- ]+", "_", filename).strip() or "video.mp4"
        ext = Path(filename).suffix.lower()
        if not ext:
            ext = ".mp4"
            filename += ext
        mime = str(data.get("mime") or MIME_BY_EXT.get(ext) or mimetypes.guess_type(filename)[0] or "application/octet-stream")
        sid = re.sub(r"[^A-Za-z0-9_\-]", "", str(data.get("id") or ""))[:48] or f"st_{uuid.uuid4().hex[:10]}"
        folder = self.streams_dir / sid
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / filename
        target.write_bytes(raw)
        det = self.detect_source(filename)
        if ext in VIDEO_EXTS:
            kind = "native"
            mode = "native"
        elif ext in AUDIO_EXTS:
            kind = "audio"
            mode = "native"
        elif ext == ".m3u8":
            kind = "hls"
            mode = "hls"
        elif ext == ".mpd":
            kind = "dash"
            mode = "dash"
        else:
            kind = "file"
            mode = "native"
        title = str(data.get("title") or filename)
        now = now_iso()
        existing = self.db.get_media_stream(sid)
        ch = detect_codec_hints(filename, mime)
        meta = {
            "kind": kind,
            "mode": mode,
            "drm": False,
            "filename": filename,
            "original_url": "",
            "imported": True,
            "codec_hints": ch.get("codec_hints") or [],
            "video_codec": ch.get("video_codec") or "",
            "audio_codec": ch.get("audio_codec") or "",
            "codecs": ch.get("container_codecs") or [],
            "codec_note": "",
        }
        row = {
            "id": sid,
            "title": title,
            "source_type": "file",
            "url": "",
            "portal_id": str(data.get("portal_id") or ""),
            "mime": mime,
            "size": len(raw),
            "file_path": str(target),
            "marker": f"[[canalqb_stream:{sid}]]",
            "drm": False,
            "metadata": meta,
            "created_at": (existing or {}).get("created_at") or now,
            "updated_at": now,
        }
        saved = self.db.upsert_media_stream(row)
        enriched = self._enrich(saved)
        return {
            "ok": True,
            "stream": enriched,
            "id": sid,
            "marker": enriched["marker"],
            "esp32_url": enriched["esp32_url"],
            "play_url": enriched["play_url"],
            "filename": filename,
            "size": len(raw),
            "mime": mime,
            "mode": mode,
            "codecs": enriched.get("codecs") or [],
            "codec_hints": enriched.get("codec_hints") or [],
            "video_codec": enriched.get("video_codec") or "",
            "audio_codec": enriched.get("audio_codec") or "",
        }

    def list_streams(self, limit: int = 200) -> Dict[str, Any]:
        rows = self.db.list_media_streams(limit=limit)
        streams = [self._enrich(r) for r in rows]
        return {"ok": True, "streams": streams, "count": len(streams), "lan_base_url": self.lan_base_url()}

    def get_stream(self, stream_id: str) -> Optional[Dict[str, Any]]:
        row = self.db.get_media_stream(stream_id)
        return self._enrich(row) if row else None

    def delete_stream(self, stream_id: str) -> Dict[str, Any]:
        row = self.db.get_media_stream(stream_id)
        if not row:
            raise ValueError(f"Stream nao encontrado: {stream_id}")
        fp = row.get("file_path") or ""
        if fp:
            try:
                p = Path(fp)
                if p.is_file():
                    p.unlink()
                parent = p.parent
                if parent.is_dir() and parent != self.streams_dir:
                    try:
                        parent.rmdir()
                    except OSError:
                        pass
            except Exception:
                pass
        self.db.delete_media_stream(stream_id)
        return {"ok": True, "deleted": stream_id}

    def resolve_stream(self, ref: str) -> Dict[str, Any]:
        raw = (ref or "").strip()
        if not raw:
            raise ValueError("Informe id, marcador ou url")
        det = self.detect_source(raw)
        if det.get("kind") == "stream" and det.get("stream_id"):
            row = self.db.get_media_stream(det["stream_id"])
            if not row:
                raise ValueError(f"Stream nao encontrado: {det['stream_id']}")
            enriched = self._enrich(row)
            meta = enriched.get("metadata") or {}
            return {
                "ok": True, "id": enriched["id"], "title": enriched.get("title") or "",
                "mode": meta.get("mode") or "native", "drm": bool(enriched.get("drm")),
                "direct_url": enriched.get("direct_url") or "",
                "hls_url": enriched.get("url") if meta.get("kind") == "hls" else "",
                "dash_url": enriched.get("url") if meta.get("kind") == "dash" else "",
                "embed_url": enriched.get("embed_url") or "",
                "open_url": enriched.get("open_url") or enriched.get("url") or "",
                "play_url": enriched.get("play_url") or "",
                "proxy_url": enriched.get("proxy_url") or "",
                "esp32_url": enriched.get("esp32_url") or "",
                "marker": enriched.get("marker") or "",
                "codecs": enriched.get("codecs") or [],
                "codec_hints": enriched.get("codec_hints") or [],
                "video_codec": enriched.get("video_codec") or "",
                "audio_codec": enriched.get("audio_codec") or "",
                "codec_pref": enriched.get("codec_pref") or {},
                "codec_note": enriched.get("codec_note") or "",
                "stream": enriched,
            }
        row = self.db.get_media_stream(raw)
        if row:
            return self.resolve_stream(f"stream:{raw}")
        if det.get("kind") == "portal" and det.get("portal_ref"):
            portal = self.engine.portals.get(det["portal_ref"])
            return self.resolve_stream(portal["url"])
        if det.get("kind") == "netflix" or det.get("mode") == "portal_browser":
            return {
                "ok": True, "id": "", "title": "Netflix/Portal (DRM)", "mode": "portal_browser", "drm": True,
                "direct_url": "", "hls_url": "", "dash_url": "", "embed_url": "",
                "open_url": det.get("open_url") or raw, "play_url": "", "proxy_url": "",
                "esp32_url": "", "marker": "",
                "codecs": det.get("codec_hints") or list(CODEC_DRM),
                "codec_hints": det.get("codec_hints") or list(CODEC_DRM),
                "video_codec": "", "audio_codec": "",
                "codec_note": det.get("codec_note") or "Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).",
                "note": "Servico usa DRM e bloqueia iframe; abra no navegador/player oficial na borda.",
            }
        if det.get("kind") in ("youtube", "vimeo", "twitch", "dailymotion", "drive"):
            return {
                "ok": True, "id": "", "title": det.get("kind") or "Midia", "mode": "embed", "drm": False,
                "direct_url": det.get("direct") or "", "hls_url": "", "dash_url": "",
                "embed_url": det.get("embed") or "", "open_url": raw,
                "play_url": det.get("direct") or raw,
                "proxy_url": f"{self.lan_base_url()}/player/proxy?url={urllib.parse.quote(det.get('direct') or raw, safe='')}",
                "esp32_url": f"{self.lan_base_url()}/player/proxy?url={urllib.parse.quote(det.get('direct') or raw, safe='')}",
                "marker": "",
                "codecs": det.get("codec_hints") or [],
                "codec_hints": det.get("codec_hints") or [],
                "video_codec": det.get("video_codec") or "",
                "audio_codec": det.get("audio_codec") or "",
                "codec_note": det.get("codec_note") or "",
            }
        if _is_http_url(raw):
            mode = det.get("mode") or "native"
            return {
                "ok": True, "id": "", "title": Path(urllib.parse.urlparse(raw).path).name or raw, "mode": mode, "drm": False,
                "direct_url": det.get("direct") or raw,
                "hls_url": raw if mode == "hls" else "",
                "dash_url": raw if mode == "dash" else "",
                "embed_url": det.get("embed") or "",
                "open_url": raw,
                "play_url": f"{self.lan_base_url()}/player/proxy?url={urllib.parse.quote(raw, safe='')}",
                "proxy_url": f"{self.lan_base_url()}/player/proxy?url={urllib.parse.quote(raw, safe='')}",
                "esp32_url": f"{self.lan_base_url()}/player/proxy?url={urllib.parse.quote(raw, safe='')}",
                "marker": "",
                "codecs": det.get("codec_hints") or [],
                "codec_hints": det.get("codec_hints") or [],
                "video_codec": det.get("video_codec") or "",
                "audio_codec": det.get("audio_codec") or "",
                "codec_note": det.get("codec_note") or "",
            }
        # tenta portal por id/slug/nome
        try:
            portal = self.engine.portals.get(raw)
        except Exception:
            portal = None
        if portal:
            return self.resolve_stream(portal.get("url") or "")
        raise ValueError(f"Referencia de stream nao reconhecida: {raw}")

    # -- arquivo local com Range -----------------------------------------
    def parse_range(self, range_header: Optional[str], size: int) -> Tuple[int, int, bool]:
        """Retorna (start, end_inclusive, partial). Levanta ValueError para range invalido."""
        if not range_header or not range_header.lower().startswith("bytes="):
            return 0, max(0, size - 1), False
        spec = range_header.split("=", 1)[1].split(",")[0].strip()
        if "-" not in spec:
            raise ValueError("Range invalido")
        start_s, end_s = spec.split("-", 1)
        if start_s == "":
            # sufixo: bytes=-N
            try:
                suffix = int(end_s)
            except ValueError as exc:
                raise ValueError("Range invalido") from exc
            if suffix <= 0:
                raise ValueError("Range invalido")
            start = max(0, size - suffix)
            end = size - 1
        else:
            try:
                start = int(start_s)
                end = int(end_s) if end_s else size - 1
            except ValueError as exc:
                raise ValueError("Range invalido") from exc
        if start < 0 or start >= size or end < start:
            raise ValueError("Range fora do limite")
        end = min(end, size - 1)
        return start, end, True

    def stream_file_info(self, stream_id: str, range_header: Optional[str] = None) -> Dict[str, Any]:
        row = self.db.get_media_stream(stream_id)
        if not row:
            raise ValueError(f"Stream nao encontrado: {stream_id}")
        fp = row.get("file_path") or ""
        if not fp or not Path(fp).is_file():
            # sem arquivo local: retorna info para proxy/redirect
            return {"kind": "proxy", "stream": self._enrich(row)}
        path = Path(fp)
        size = path.stat().st_size
        mime = row.get("mime") or MIME_BY_EXT.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        headers = {
            "Content-Type": mime,
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=3600",
        }
        try:
            start, end, partial = self.parse_range(range_header, size)
        except ValueError:
            return {
                "kind": "range_error", "status": 416, "size": size,
                "headers": {"Content-Range": f"bytes */{size}", "Accept-Ranges": "bytes"},
            }
        length = end - start + 1 if size > 0 else 0
        headers["Content-Length"] = str(length)
        if partial:
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
        return {
            "kind": "file", "path": path, "size": size, "start": start, "end": end,
            "length": length, "partial": partial, "status": 206 if partial else 200,
            "headers": headers, "stream": self._enrich(row),
        }

    # -- proxy HTTP com Range --------------------------------------------
    def open_proxy(self, url: str, range_header: Optional[str] = None, timeout: float = 30.0) -> Dict[str, Any]:
        target = (url or "").strip()
        if not target:
            raise ValueError("Informe url")
        try:
            parsed = urllib.parse.urlparse(target)
        except Exception as exc:
            raise ValueError("URL invalida") from exc
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("Somente URLs http/https sao permitidas no proxy")
        host = (parsed.hostname or "").lower()
        if host in ("169.254.169.254", "metadata.google.internal"):
            raise ValueError("Host bloqueado")
        validate_url(target)
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
            "Accept": "*/*",
            "Accept-Encoding": "identity",
        }
        if range_header:
            headers["Range"] = range_header
        req = urllib.request.Request(target, headers=headers, method="GET")
        try:
            resp = urllib.request.urlopen(req, timeout=timeout)
        except urllib.error.HTTPError as exc:
            code = int(exc.code or 502)
            out_headers: Dict[str, str] = {}
            try:
                for k in ("Content-Type", "Content-Range", "Accept-Ranges", "Content-Length"):
                    v = exc.headers.get(k) if exc.headers else None
                    if v:
                        out_headers[k] = v
            except Exception:
                pass
            body = b""
            try:
                body = exc.read(4096)
            except Exception:
                pass
            return {"status": code, "headers": out_headers, "body": body, "response": None}
        out_headers = {}
        for k in ("Content-Type", "Content-Range", "Accept-Ranges", "Content-Length", "Cache-Control"):
            v = resp.headers.get(k) if resp.headers else None
            if v:
                out_headers[k] = v
        if "Accept-Ranges" not in out_headers:
            out_headers["Accept-Ranges"] = "bytes"
        status = int(getattr(resp, "status", 200) or 200)
        return {"status": status, "headers": out_headers, "response": resp, "body": None}

    def iter_proxy_response(self, resp: Any, chunk_size: int = 65536) -> Iterator[bytes]:
        try:
            while True:
                chunk = resp.read(chunk_size)
                if not chunk:
                    break
                yield chunk
        finally:
            try:
                resp.close()
            except Exception:
                pass

    # -- janela na borda (portal/Netflix) --------------------------------
    def _screen_width(self) -> int:
        try:
            if os.name == "nt":
                import ctypes
                return int(ctypes.windll.user32.GetSystemMetrics(0)) or 1920
        except Exception:
            pass
        try:
            import tkinter
            root = tkinter.Tk()
            root.withdraw()
            w = root.winfo_screenwidth()
            root.destroy()
            return int(w) or 1920
        except Exception:
            return 1920

    def open_window(self, data: Dict[str, Any]) -> Dict[str, Any]:
        data = dict(data or {})
        portal_id = str(data.get("portal_id") or "").strip()
        url = str(data.get("url") or "").strip()
        title = str(data.get("title") or "").strip()
        edge = bool(data.get("edge", True))
        try:
            width = max(320, min(int(data.get("width") or 960), 3840))
            height = max(240, min(int(data.get("height") or 720), 2160))
            top = max(0, int(data.get("top") if data.get("top") is not None else 40))
        except Exception:
            width, height, top = 960, 720, 40
        portal = None
        if portal_id:
            try:
                portal = self.engine.portals.get(portal_id)
            except Exception:
                portal = None
            if portal:
                if not url:
                    url = portal.get("url") or ""
                if not title:
                    title = portal.get("name") or ""
        if not url:
            raise ValueError("Informe url ou portal_id para abrir a janela")
        target = validate_url(url)
        det = self.detect_source(target)
        codec_pref = data.get("codec_pref") if isinstance(data.get("codec_pref"), dict) else {}
        codecs = data.get("codecs") if isinstance(data.get("codecs"), (list, dict)) else (det.get("codec_hints") or [])
        screen_w = self._screen_width()
        left = max(0, screen_w - width - 12) if edge else 80
        win_id = f"win_{uuid.uuid4().hex[:10]}"
        storage_state = None
        if portal:
            try:
                storage_state = self.vault.get_storage_state(portal["id"])
            except Exception:
                storage_state = None
        rec: Dict[str, Any] = {
            "window_id": win_id,
            "url": target,
            "final_url": target,
            "title": title or det.get("kind") or "Player",
            "portal_id": (portal or {}).get("id") or "",
            "mode": det.get("mode") or "portal_browser",
            "drm": bool(det.get("drm")),
            "edge": edge,
            "position": {"left": left, "top": top, "width": width, "height": height},
            "state": "starting",
            "error": "",
            "started_at": now_iso(),
            "codec_pref": codec_pref,
            "codecs": codecs,
            "codec_hints": det.get("codec_hints") or [],
            "video_codec": det.get("video_codec") or "",
            "audio_codec": det.get("audio_codec") or "",
            "codec_note": det.get("codec_note") or "",
            "browser_codecs": {},
        }
        ready = threading.Event()
        with self._win_lock:
            self._windows[win_id] = rec

        def _run() -> None:
            session = None
            try:
                extra_args = ["--autoplay-policy=no-user-gesture-required"]
                if str(codec_pref.get("video") or "").lower() == "hevc" or bool(codec_pref.get("hdr")):
                    extra_args.append("--enable-features=PlatformHEVCDecoderSupport")
                session = BrowserSession(
                    self.config, self.vault,
                    portal_id=(portal or {}).get("id"),
                    storage_state=storage_state,
                    headless=False,
                    window_position=(left, top),
                    window_size=(width, height),
                    timeout=max(30, int(self.config.request_timeout)),
                    extra_args=extra_args,
                )
                session.__enter__()
                try:
                    nav = session.goto(target)
                    rec["final_url"] = nav.get("url") or target
                    rec["title"] = title or nav.get("title") or rec["title"]
                    try:
                        probed = session.page.evaluate(CODEC_PROBE_JS)
                        if isinstance(probed, dict):
                            rec["browser_codecs"] = probed
                    except Exception:
                        pass
                    rec["state"] = "open"
                    ready.set()
                    page = session.page
                    while True:
                        try:
                            if page is None or page.is_closed():
                                break
                        except Exception:
                            break
                        time.sleep(1.0)
                finally:
                    try:
                        session.__exit__(None, None, None)
                    except Exception:
                        pass
                rec["state"] = "closed"
            except Exception as exc:
                rec["error"] = f"{type(exc).__name__}: {exc}"[:400]
                rec["state"] = "error"
                ready.set()

        t = threading.Thread(target=_run, name=f"portal-player-{win_id}", daemon=True)
        t.start()
        ready.wait(timeout=6.0)
        if rec["state"] == "error":
            with self._win_lock:
                self._windows.pop(win_id, None)
            return {
                "ok": False, "error": rec["error"], "mode": rec["mode"], "drm": rec["drm"],
                "open_url": target, "position": rec["position"],
                "codec_pref": codec_pref, "codecs": codecs, "codec_hints": rec["codec_hints"],
                "codec_note": rec["codec_note"],
                "note": "Nao foi possivel abrir a janela local; abra o link no navegador na borda.",
            }
        return {
            "ok": True,
            "window_id": win_id,
            "url": rec["final_url"],
            "title": rec["title"],
            "mode": rec["mode"],
            "drm": rec["drm"],
            "edge": edge,
            "position": rec["position"],
            "state": rec["state"],
            "codec_pref": codec_pref,
            "codecs": codecs,
            "codec_hints": rec["codec_hints"],
            "video_codec": rec["video_codec"],
            "audio_codec": rec["audio_codec"],
            "codec_note": rec["codec_note"],
            "browser_codecs": rec["browser_codecs"],
            "note": "Janela aberta na borda direita da tela" if edge else "Janela aberta",
        }

    def close_window(self, window_id: str) -> Dict[str, Any]:
        with self._win_lock:
            rec = self._windows.get(window_id)
        if not rec:
            raise ValueError(f"Janela nao encontrada: {window_id}")
        rec["state"] = "closing"
        return {"ok": True, "closing": window_id}

    def list_windows(self) -> Dict[str, Any]:
        with self._win_lock:
            wins = [dict(w) for w in self._windows.values()]
        return {"ok": True, "windows": wins, "count": len(wins)}

    # -- extracao de video de portais ------------------------------------
    def portal_video(self, portal_id: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        params = dict(params or {})
        portal = self.engine.portals.get(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        target = str(params.get("url") or portal.get("url") or "").strip()
        target = validate_url(target, portal.get("url") or "")
        det = self.detect_source(target)
        if det.get("drm") or det.get("mode") == "portal_browser":
            return {
                "ok": True, "portal_id": portal["id"], "url": target, "final_url": target,
                "title": portal.get("name") or "Netflix", "mode": "portal_browser", "drm": True,
                "direct_url": "", "hls_url": "", "dash_url": "", "embed_url": "",
                "open_url": target, "candidates": [],
                "codecs": det.get("codec_hints") or list(CODEC_DRM),
                "codec_hints": det.get("codec_hints") or list(CODEC_DRM),
                "codec_note": det.get("codec_note") or "Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).",
                "note": "Servico usa DRM e bloqueia iframe; abra no player oficial na borda (sem bypass).",
            }
        perms = portal.get("permissions") or {}
        if isinstance(perms, str):
            perms = {}
        if not is_allowed_url(target, portal.get("url") or target, perms.get("allowed_origins")):
            raise ValueError("URL fora do dominio permitido do portal")
        creds = self.vault.get_portal_credentials(portal["id"]) or {}
        storage_state = self.vault.get_storage_state(portal["id"])
        meta = portal.get("metadata") or {}
        selectors = meta.get("selectors") or creds.get("selectors") or {}
        candidates: List[Dict[str, Any]] = []
        elements_sample: List[Dict[str, Any]] = []
        final_url = target
        title = portal.get("name") or ""
        try:
            with BrowserSession(
                self.config, self.vault, portal["id"], storage_state,
                ignore_https_errors=bool(portal.get("allow_self_signed")),
            ) as session:
                nav = session.goto(target)
                if session.is_login_page() and (creds.get("username") or creds.get("password")):
                    res = session.login(portal, creds, selectors=selectors)
                    if res.requires_admin or res.captcha or res.challenge:
                        return {
                            "ok": False, "requires_admin": True, "portal_id": portal["id"],
                            "url": session.page.url, "mode": "portal_browser",
                            "open_url": session.page.url or target, "drm": False,
                            "direct_url": "", "hls_url": "", "dash_url": "", "embed_url": "",
                            "candidates": [], "message": res.message or "Desafio de autenticacao requerido",
                        }
                    if res.storage_state:
                        self.vault.set_storage_state(portal["id"], res.storage_state)
                    if not res.ok:
                        return {
                            "ok": False, "portal_id": portal["id"], "url": session.page.url,
                            "mode": "portal_browser", "open_url": session.page.url or target,
                            "drm": False, "candidates": [], "message": res.message or "Login falhou",
                        }
                    nav = session.goto(target)
                final_url = session.page.url or nav.get("url") or target
                title = nav.get("title") or session.page.title() or title
                snap = session.snapshot()
                elements_sample = (snap.get("elements") or [])[:80]
                try:
                    extracted = session.page.evaluate(VIDEO_EXTRACT_JS)
                except Exception:
                    extracted = {}

                def _add(url: str, source: str, extra: Optional[Dict[str, Any]] = None) -> None:
                    u = (url or "").strip()
                    if not u or u.startswith(("blob:", "data:", "javascript:")):
                        return
                    if not _is_http_url(u):
                        return
                    if any(c.get("url") == u for c in candidates):
                        return
                    d = self.detect_source(u)
                    item = {
                        "url": u, "source": source,
                        "kind": d.get("kind") or "url", "mode": d.get("mode") or "native",
                        "codec_hints": d.get("codec_hints") or [],
                        "video_codec": d.get("video_codec") or "",
                        "audio_codec": d.get("audio_codec") or "",
                    }
                    if extra:
                        item.update(extra)
                    candidates.append(item)

                for v in (extracted or {}).get("videos") or []:
                    _add(v.get("src") or "", "video", {"tag": v.get("tag"), "title": v.get("title") or "", "poster": v.get("poster") or ""})
                for m in (extracted or {}).get("metas") or []:
                    _add(m.get("content") or "", "meta:" + str(m.get("prop") or ""))
                for j in (extracted or {}).get("jsonld") or []:
                    _add(j.get("url") or "", "jsonld", {"embed": bool(j.get("embed")), "title": j.get("name") or ""})
                for r in (extracted or {}).get("resources") or []:
                    _add(r.get("url") or "", "resource")
                for l in (extracted or {}).get("links") or []:
                    _add(l.get("url") or "", "link", {"title": l.get("text") or ""})
                for f in (extracted or {}).get("iframes") or []:
                    src = f.get("src") or ""
                    if src and _is_http_url(src):
                        d = self.detect_source(src)
                        if d.get("kind") in ("youtube", "vimeo", "twitch", "dailymotion", "drive") or d.get("mode") in ("embed", "hls", "dash"):
                            _add(src, "iframe", {"title": f.get("title") or ""})
                        else:
                            _add(src, "iframe", {"title": f.get("title") or ""})
                for m in snap.get("media") or []:
                    if isinstance(m, dict) and m.get("src"):
                        _add(str(m.get("src")), "snapshot:" + str(m.get("tag") or m.get("kind") or ""))
                for req in session.network:
                    u = req.get("url") or ""
                    if re.search(r"\.(m3u8|mpd|mp4|webm|mov|m4v|mkv|ts|mp3|m4a)(\?|#|$)", u, re.I):
                        _add(u, "network")
        except Exception as exc:
            return {
                "ok": False, "portal_id": portal["id"], "url": target, "mode": "portal_browser",
                "open_url": target, "drm": False, "candidates": [], "error": f"{type(exc).__name__}: {exc}"[:300],
            }

        hls = next((c["url"] for c in candidates if c.get("mode") == "hls" or c.get("kind") == "hls"), "")
        dash = next((c["url"] for c in candidates if c.get("mode") == "dash" or c.get("kind") == "dash"), "")
        native = next((c["url"] for c in candidates if c.get("mode") == "native" and c.get("kind") in ("native", "audio", "url")), "")
        embed = next((c["url"] for c in candidates if c.get("mode") == "embed" or c.get("kind") in ("youtube", "vimeo", "twitch", "dailymotion", "drive")), "")
        mode = "hls" if hls else ("dash" if dash else ("native" if native else ("embed" if embed else "portal_browser")))
        return {
            "ok": True, "portal_id": portal["id"], "url": target, "final_url": final_url,
            "title": title, "mode": mode, "drm": False,
            "direct_url": native,
            "hls_url": hls,
            "dash_url": dash,
            "embed_url": embed,
            "open_url": final_url,
            "codecs": det.get("codec_hints") or [],
            "codec_hints": det.get("codec_hints") or [],
            "video_codec": det.get("video_codec") or "",
            "audio_codec": det.get("audio_codec") or "",
            "codec_note": det.get("codec_note") or "",
            "candidates": candidates[:80],
            "elements_sample": elements_sample,
            "media_count": len(candidates),
        }

    # -- info -------------------------------------------------------------
    def info(self) -> Dict[str, Any]:
        portals = []
        try:
            for p in self.engine.list_portals():
                portals.append({
                    "id": p.get("id"), "name": p.get("name"), "url": p.get("url"),
                    "status": p.get("status"), "kind": p.get("kind"),
                })
        except Exception:
            pass
        with self._win_lock:
            windows = [dict(w) for w in self._windows.values()]
        return {
            "ok": True,
            "service": "portal-engine-player",
            "lan_base_url": self.lan_base_url(),
            "local_base_url": self.local_base_url(),
            "port": self.port(),
            "streams_count": len(self.db.list_media_streams(limit=1000)),
            "windows": windows,
            "portals": portals,
            "capabilities": [
                "html5-video-audio", "hls", "dash", "youtube", "vimeo", "twitch", "dailymotion",
                "google-drive", "portal-video", "netflix-portal-window", "file-import",
                "range-206", "proxy", "esp32-lan",
                "codecs-avc-vp9-av1-hevc", "codecs-aac-eac3-xhe-aac", "codec-hints",
            ],
            "codecs": {
                "video": list(CODEC_VIDEO),
                "audio": list(CODEC_AUDIO),
                "labels": CODEC_LABELS,
                "default_preference": {"video": "auto", "audio": "auto"},
                "order_auto_video": list(CODEC_AUTO_VIDEO),
                "order_auto_audio": list(CODEC_AUTO_AUDIO),
                "note": "Selecao automatica no Edge Player (HLS/DASH/nativo) e negociacao no player oficial para DRM (Netflix).",
            },
            "codec_capabilities": [
                "avc-h264", "vp9", "av1", "hevc-h265-hdr", "aac", "he-aac",
                "xhe-aac", "dolby-digital-plus-eac3", "ac3", "opus", "flac", "mp3",
            ],
            "endpoints": {
                "streams": "/player/streams",
                "register": "/player/register",
                "import": "/player/import",
                "stream": "/player/stream/{id}",
                "proxy": "/player/proxy?url=",
                "open": "/player/open",
                "info": "/player/info",
                "portal_video": "/portals/{id}/video",
            },
        }
