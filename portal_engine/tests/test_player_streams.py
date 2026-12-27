"""Testes do Player/Streams do Portal Engine (sem abrir navegador real)."""
from __future__ import annotations

import base64
import json
import shutil
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.parse import urlparse

from fastapi.testclient import TestClient

from portal_engine.api import create_app
from portal_engine.browser.playwright_driver import CAPTCHA_DETECT_JS, BrowserSession
from portal_engine.config import Config
from portal_engine.core.engine import PortalEngine
from portal_engine.memory.google_drive import FakeDriveClient


FAKE_MEDIA = b"\x00\x00\x00\x18ftypmp42" + bytes(range(256)) * 2


class MediaHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # noqa: A003
        return

    def do_GET(self):  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/video.mp4":
            data = FAKE_MEDIA
            rng = self.headers.get("Range") or ""
            if rng.startswith("bytes="):
                spec = rng.split("=", 1)[1].split(",")[0].strip()
                a, b = spec.split("-", 1)
                start = int(a) if a else 0
                end = int(b) if b else len(data) - 1
                end = min(end, len(data) - 1)
                chunk = data[start : end + 1]
                self.send_response(206)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{len(data)}")
                self.send_header("Content-Length", str(len(chunk)))
                self.end_headers()
                self.wfile.write(chunk)
                return
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self.send_response(404)
        self.end_headers()


class FakePage:
    def __init__(self, challenge_info, captcha_info, locators=None):
        self.challenge_info = challenge_info
        self.captcha_info = captcha_info
        self.locators = locators or {}

    def evaluate(self, script, *args):
        if script is CAPTCHA_DETECT_JS:
            return self.captcha_info
        return self.challenge_info

    def locator(self, sel):
        return self.locators.get(sel, FakeLocator(0, False, {}))


class FakeLocator:
    def __init__(self, count, visible, box):
        self._count = count
        self._visible = visible
        self._box = box
        self.first = self

    def count(self):
        return self._count

    def is_visible(self):
        return self._visible

    def bounding_box(self):
        return self._box


class PlayerStreamTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.media_server = ThreadingHTTPServer(("127.0.0.1", 0), MediaHandler)
        cls.media_port = cls.media_server.server_address[1]
        cls.media_thread = threading.Thread(target=cls.media_server.serve_forever, daemon=True)
        cls.media_thread.start()
        cls.media_base = f"http://127.0.0.1:{cls.media_port}"

        cls.tmp = tempfile.mkdtemp(prefix="portal_engine_player_test_")
        cls.config = Config.from_env(
            data_dir=Path(cls.tmp) / "data",
            vault_dir=Path(cls.tmp) / "vault",
            model_mode="heuristic",
            root_dir=Path(__file__).resolve().parents[2],
        )
        cls.fake_drive = FakeDriveClient(cls.config)
        cls.engine = PortalEngine(cls.config, drive_client=cls.fake_drive)
        cls.player = cls.engine.player
        cls.app = create_app(cls.engine)
        cls.client = TestClient(cls.app)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.engine.close()
        finally:
            cls.media_server.shutdown()
            cls.media_server.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_detect_source(self):
        cases = [
            ("https://www.netflix.com/br/", "netflix", "portal_browser", True),
            ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "embed", False),
            ("https://youtu.be/dQw4w9WgXcQ", "youtube", "embed", False),
            ("https://vimeo.com/123456789", "vimeo", "embed", False),
            ("https://www.twitch.tv/canalqb", "twitch", "embed", False),
            ("https://clips.twitch.tv/Abc123", "twitch", "embed", False),
            ("https://www.dailymotion.com/video/x8abc", "dailymotion", "embed", False),
            ("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view", "drive", "embed", False),
            ("drive:1AbCdEfGhIjKlMnOp", "drive", "embed", False),
            ("https://cdn.exemplo.com/live/master.m3u8?token=x", "hls", "hls", False),
            ("https://cdn.exemplo.com/manifest.mpd", "dash", "dash", False),
            ("https://cdn.exemplo.com/video.mp4", "native", "native", False),
            ("https://cdn.exemplo.com/audio.mp3", "audio", "native", False),
            ("stream:st_abc123", "stream", "stream", False),
            ("[[canalqb_stream:st_abc123]]", "stream", "stream", False),
            ("portal:portal_002", "portal", "portal", False),
            ("https://example.com/pagina", "url", "native", False),
        ]
        for url, kind, mode, drm in cases:
            d = self.player.detect_source(url)
            self.assertEqual(d.get("kind"), kind, (url, d))
            self.assertEqual(d.get("mode"), mode, (url, d))
            self.assertEqual(bool(d.get("drm")), drm, (url, d))

        yt = self.player.detect_source("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        self.assertIn("youtube.com/embed/dQw4w9WgXcQ", yt.get("embed", ""))
        dr = self.player.detect_source("drive:1AbCdEfGhIjKlMnOp")
        self.assertIn("id=1AbCdEfGhIjKlMnOp", dr.get("direct", ""))
        self.assertIn("/file/d/1AbCdEfGhIjKlMnOp/preview", dr.get("embed", ""))

    def test_02_parse_range(self):
        self.assertEqual(self.player.parse_range(None, 10), (0, 9, False))
        self.assertEqual(self.player.parse_range("bytes=0-3", 10), (0, 3, True))
        self.assertEqual(self.player.parse_range("bytes=5-", 10), (5, 9, True))
        self.assertEqual(self.player.parse_range("bytes=-3", 10), (7, 9, True))
        with self.assertRaises(ValueError):
            self.player.parse_range("bytes=99-", 10)
        with self.assertRaises(ValueError):
            self.player.parse_range("bytes=abc", 10)
        with self.assertRaises(ValueError):
            self.player.parse_range("bytes=5-2", 10)

    def test_03_register_list_resolve_delete(self):
        r = self.player.register_stream({"url": "https://cdn.exemplo.com/live/master.m3u8", "title": "HLS Teste"})
        self.assertTrue(r["ok"], r)
        sid = r["id"]
        self.assertEqual(r["marker"], f"[[canalqb_stream:{sid}]]")
        self.assertIn("/player/proxy?url=", r["play_url"])
        self.assertEqual(r["mode"], "hls")

        listed = self.player.list_streams(limit=50)
        self.assertTrue(listed["ok"])
        self.assertTrue(any(x["id"] == sid for x in listed["streams"]))

        res = self.player.resolve_stream(f"[[canalqb_stream:{sid}]]")
        self.assertTrue(res["ok"])
        self.assertEqual(res["id"], sid)
        self.assertEqual(res["mode"], "hls")
        self.assertEqual(res["hls_url"], "https://cdn.exemplo.com/live/master.m3u8")

        res2 = self.player.resolve_stream(sid)
        self.assertEqual(res2["id"], sid)

        r_nf = self.player.register_stream({"url": "https://www.netflix.com/br/", "title": "Netflix BR"})
        self.assertTrue(r_nf["ok"])
        self.assertTrue(r_nf["drm"])
        self.assertEqual(r_nf["mode"], "portal_browser")
        self.assertEqual(r_nf["stream"]["open_url"], "https://www.netflix.com/br/")

        res_nf = self.player.resolve_stream("https://www.netflix.com/br/")
        self.assertTrue(res_nf["ok"])
        self.assertTrue(res_nf["drm"])
        self.assertEqual(res_nf["mode"], "portal_browser")

        res_yt = self.player.resolve_stream("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        self.assertTrue(res_yt["ok"])
        self.assertEqual(res_yt["mode"], "embed")
        self.assertIn("youtube.com/embed/dQw4w9WgXcQ", res_yt["embed_url"])

        res_dr = self.player.resolve_stream("drive:1AbCdEfGhIjKlMnOp")
        self.assertTrue(res_dr["ok"])
        self.assertEqual(res_dr["mode"], "embed")
        self.assertIn("drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview", res_dr["embed_url"])

        d = self.player.delete_stream(sid)
        self.assertTrue(d["ok"])
        self.assertIsNone(self.player.get_stream(sid))
        with self.assertRaises(ValueError):
            self.player.delete_stream(sid)

    def test_04_import_and_range_http(self):
        b64 = base64.b64encode(FAKE_MEDIA).decode("ascii")
        r = self.player.import_stream({"filename": "filme.mp4", "title": "Filme Teste", "content_base64": b64})
        self.assertTrue(r["ok"], r)
        sid = r["id"]
        self.assertTrue(Path(r["stream"]["file_path"]).is_file())
        self.assertEqual(r["stream"]["size"], len(FAKE_MEDIA))

        # HEAD
        h = self.client.head(f"/player/stream/{sid}")
        self.assertEqual(h.status_code, 200)
        self.assertEqual(h.headers.get("accept-ranges"), "bytes")
        self.assertEqual(int(h.headers.get("content-length")), len(FAKE_MEDIA))

        # Range 206
        g = self.client.get(f"/player/stream/{sid}", headers={"Range": "bytes=0-3"})
        self.assertEqual(g.status_code, 206)
        self.assertEqual(g.content, b"\x00\x00\x00\x18")
        self.assertEqual(g.headers.get("content-range"), f"bytes 0-3/{len(FAKE_MEDIA)}")
        self.assertEqual(g.headers.get("accept-ranges"), "bytes")

        # Range invalido 416
        bad = self.client.get(f"/player/stream/{sid}", headers={"Range": "bytes=999999-"})
        self.assertEqual(bad.status_code, 416)
        self.assertEqual(bad.headers.get("content-range"), f"bytes */{len(FAKE_MEDIA)}")

        # Resolve arquivo importado
        res = self.client.post("/player/resolve", json={"ref": f"stream:{sid}"})
        self.assertEqual(res.status_code, 200)
        j = res.json()
        self.assertEqual(j["mode"], "native")
        self.assertIn(f"/player/stream/{sid}", j["esp32_url"])

        # Delete remove arquivo/pasta
        fp = Path(r["stream"]["file_path"])
        d = self.client.delete(f"/player/streams/{sid}")
        self.assertEqual(d.status_code, 200)
        self.assertTrue(d.json()["ok"])
        self.assertFalse(fp.exists())

    def test_05_proxy_range_and_blocks(self):
        with self.assertRaises(ValueError):
            self.player.open_proxy("http://169.254.169.254/latest/meta-data/")
        with self.assertRaises(ValueError):
            self.player.open_proxy("file:///etc/passwd")

        prox = self.player.open_proxy(self.media_base + "/video.mp4", "bytes=10-19")
        self.assertEqual(prox["status"], 206)
        self.assertEqual(prox["headers"].get("Content-Range"), f"bytes 10-19/{len(FAKE_MEDIA)}")
        body = b"".join(self.player.iter_proxy_response(prox["response"]))
        self.assertEqual(body, FAKE_MEDIA[10:20])

        r = self.client.get("/player/proxy", params={"url": self.media_base + "/video.mp4"}, headers={"Range": "bytes=0-7"})
        self.assertEqual(r.status_code, 206)
        self.assertEqual(r.content, FAKE_MEDIA[:8])

        blocked = self.client.get("/player/proxy", params={"url": "http://169.254.169.254/latest/meta-data/"})
        self.assertEqual(blocked.status_code, 400)

    def test_06_api_routes(self):
        info = self.client.get("/player/info")
        self.assertEqual(info.status_code, 200)
        j = info.json()
        self.assertTrue(j["ok"])
        for cap in ("html5-video-audio", "hls", "dash", "youtube", "netflix-portal-window"):
            self.assertIn(cap, j["capabilities"])

        reg = self.client.post("/player/register", json={"url": "https://cdn.exemplo.com/manifest.mpd", "title": "DASH API"})
        self.assertEqual(reg.status_code, 200)
        rj = reg.json()
        self.assertTrue(rj["ok"])
        sid = rj["id"]
        self.assertEqual(rj["mode"], "dash")

        res = self.client.post("/player/resolve", json={"ref": f"stream:{sid}"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["dash_url"], "https://cdn.exemplo.com/manifest.mpd")

        # Portal DRM (Netflix) sem abrir navegador
        portal = self.engine.register_portal("Netflix Teste", "https://www.netflix.com/br/")
        pid = portal["id"]
        pv = self.client.post(f"/portals/{pid}/video", json={"url": "https://www.netflix.com/br/"})
        self.assertEqual(pv.status_code, 200)
        pj = pv.json()
        self.assertTrue(pj["ok"])
        self.assertEqual(pj["mode"], "portal_browser")
        self.assertTrue(pj["drm"])
        self.assertEqual(pj["open_url"], "https://www.netflix.com/br/")

        # /player/open e /player/windows com mock (sem abrir navegador)
        with mock.patch.object(self.engine.player, "open_window", return_value={"ok": True, "window_id": "win_test", "mode": "portal_browser", "drm": True}):
            op = self.client.post("/player/open", json={"portal_id": pid, "edge": True})
            self.assertEqual(op.status_code, 200)
            self.assertTrue(op.json()["ok"])
            self.assertEqual(op.json()["window_id"], "win_test")
        with mock.patch.object(self.engine.player, "list_windows", return_value={"ok": True, "windows": [{"window_id": "win_test"}]}):
            wl = self.client.get("/player/windows")
            self.assertEqual(wl.status_code, 200)
            self.assertEqual(len(wl.json()["windows"]), 1)
        with mock.patch.object(self.engine.player, "close_window", return_value={"ok": True, "closed": "win_test"}):
            wc = self.client.post("/player/windows/win_test/close")
            self.assertEqual(wc.status_code, 200)
            self.assertTrue(wc.json()["ok"])

    def test_07_captcha_detection_no_false_positive(self):
        self.assertIn(".grecaptcha-badge", CAPTCHA_DETECT_JS)
        self.assertIn("size=invisible", CAPTCHA_DETECT_JS)
        self.assertIn("verify you are human", CAPTCHA_DETECT_JS.lower())

        netflix_info = {
            "url": "https://www.netflix.com/br/",
            "title": "Netflix Brasil - assistir a séries online, assistir a filmes online",
            "body": "Netflix Brasil Selecione o idioma Português English Entrar",
            "fields": [],
            "buttons": [],
            "iframes": [{"src": "https://www.google.com/recaptcha/api2/anchor?ar=1&k=abc&size=invisible"}],
            "has_password": False,
        }
        sess = BrowserSession.__new__(BrowserSession)
        sess.page = FakePage(netflix_info, {"visible": False}, locators={
            'iframe[src*="captcha" i]': FakeLocator(1, True, {"height": 60}),
        })
        self.assertIsNone(sess.detect_auth_challenge())

        # CAPTCHA real visivel
        sess.page = FakePage(netflix_info, {"visible": True})
        res = sess.detect_auth_challenge()
        self.assertIsNotNone(res)
        self.assertEqual(res["kind"], "captcha")

        # Fallback: iframe de captcha grande e visivel
        sess.page = FakePage(netflix_info, {"visible": False}, locators={
            'iframe[src*="captcha" i]': FakeLocator(1, True, {"height": 150}),
        })
        res2 = sess.detect_auth_challenge()
        self.assertIsNotNone(res2)
        self.assertEqual(res2["kind"], "captcha")

    def test_08_codecs_hints_and_open_window(self):
        # Deteccao de hints por URL/MIME
        d_hevc = self.player.detect_source("https://cdn.exemplo.com/filme_hevc_eac3.mp4")
        self.assertEqual(d_hevc.get("video_codec"), "hevc")
        self.assertEqual(d_hevc.get("audio_codec"), "eac3")
        self.assertIn("hevc", d_hevc.get("codec_hints") or [])
        self.assertIn("eac3", d_hevc.get("codec_hints") or [])

        d_mpd = self.player.detect_source("https://cdn.exemplo.com/filme_av1_xhe-aac.mpd")
        self.assertEqual(d_mpd.get("kind"), "dash")
        self.assertEqual(d_mpd.get("video_codec"), "av1")
        self.assertEqual(d_mpd.get("audio_codec"), "xhe-aac")
        self.assertEqual(d_mpd.get("manifest"), "dash")
        for c in ("h264", "vp9", "av1", "hevc", "aac", "eac3", "xhe-aac"):
            self.assertIn(c, d_mpd.get("codec_hints") or [])

        d_nf = self.player.detect_source("https://www.netflix.com/br/")
        self.assertTrue(d_nf.get("drm_codecs"))
        for c in ("h264", "vp9", "av1", "hevc", "hdr", "aac", "eac3", "xhe-aac"):
            self.assertIn(c, d_nf.get("codec_hints") or [])
        self.assertIn("H.264/VP9/AV1/HEVC", d_nf.get("codec_note") or "")

        # Registro/resolucao propagam codecs e preferencia
        reg = self.player.register_stream({
            "url": "https://cdn.exemplo.com/filme_hevc_eac3.mp4",
            "title": "Filme HEVC E-AC-3",
            "video_codec": "hevc",
            "audio_codec": "eac3",
            "codec_pref": {"video": "hevc", "audio": "eac3"},
        })
        self.assertTrue(reg["ok"], reg)
        sid = reg["id"]
        self.assertEqual(reg.get("video_codec"), "hevc")
        self.assertEqual(reg.get("audio_codec"), "eac3")
        self.assertIn("hevc", reg.get("codec_hints") or [])
        res = self.player.resolve_stream(sid)
        self.assertEqual(res.get("video_codec"), "hevc")
        self.assertEqual(res.get("audio_codec"), "eac3")
        self.assertEqual((res.get("codec_pref") or {}).get("video"), "hevc")
        self.player.delete_stream(sid)

        # /player/info expoe codecs
        info = self.client.get("/player/info").json()
        self.assertIn("codecs", info)
        self.assertEqual(info["codecs"]["video"], ["h264", "vp9", "av1", "hevc", "hdr"])
        self.assertIn("eac3", info["codecs"]["audio"])
        self.assertIn("xhe-aac", info["codecs"]["audio"])
        self.assertIn("codecs-aac-eac3-xhe-aac", info["capabilities"])
        self.assertIn("dolby-digital-plus-eac3", info["codec_capabilities"])

        # /player/open recebe codec_pref/codecs e repassa flags ao BrowserSession
        captured = []

        class FakeOpenPage:
            def evaluate(self, script, *args):
                return {
                    "video": {"h264": True, "vp9": True, "av1": True, "hevc": False, "hdr": False},
                    "audio": {"aac": True, "heac": True, "xhe-aac": False, "eac3": False, "ac3": False, "opus": True, "flac": True, "mp3": True},
                }

            def is_closed(self):
                return True

        class FakeSession:
            def __init__(self, *args, **kwargs):
                captured.append(kwargs)
                self.page = FakeOpenPage()

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def goto(self, url):
                return {"url": url, "title": "Netflix"}

        with mock.patch("portal_engine.player_manager.BrowserSession", FakeSession):
            op = self.player.open_window({
                "url": "https://www.netflix.com/br/",
                "title": "Netflix",
                "edge": True,
                "codec_pref": {"video": "hevc", "audio": "eac3"},
                "codecs": {"video": {"h264": True}},
            })
        self.assertTrue(op["ok"], op)
        self.assertEqual((op.get("codec_pref") or {}).get("video"), "hevc")
        self.assertIn("hevc", op.get("codec_hints") or [])
        self.assertTrue((op.get("browser_codecs") or {}).get("video", {}).get("h264"))
        self.assertTrue(captured, "BrowserSession nao foi chamado")
        args = captured[0].get("extra_args") or []
        self.assertIn("--autoplay-policy=no-user-gesture-required", args)
        self.assertIn("--enable-features=PlatformHEVCDecoderSupport", args)


if __name__ == "__main__":
    unittest.main()
