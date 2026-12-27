"""Driver Playwright: sessao de navegador, login assistido, desafios de autenticacao,
snapshot universal, abas/popups, rede/console, dialogos e download/upload.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import Config
from ..security.action_validator import validate_url
from ..security.credential_vault import CredentialVault
from .accessibility_analyzer import accessibility_snapshot
from .dom_analyzer import analyze_page
from .interaction_handler import (
    click_element,
    fill_element,
    resolve_locator,
    upload_file,
    wait_settled,
)
from .visual_analyzer import capture_screenshot

CAPTCHA_SELECTORS = (
    'iframe[src*="captcha" i]',
    'iframe[src*="recaptcha" i]',
    'iframe[src*="hcaptcha" i]',
    'iframe[src*="turnstile" i]',
    '[class*="captcha" i]',
    '[id*="captcha" i]',
    'input[name*="captcha" i]',
    '[data-sitekey]',
    '.cf-turnstile',
    '#challenge-form',
)

CAPTCHA_DETECT_JS = """() => {
    const vis = (el) => {
        if (!el) return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return !!(r.width >= 20 && r.height >= 20);
    };
    const isBadge = (el) => {
        try {
            if (!el) return false;
            if (el.closest && el.closest('.grecaptcha-badge, [class*="grecaptcha-badge"], [id*="grecaptcha-badge"]')) return true;
            const cls = ((el.className && el.className.toString) ? el.className.toString() : '') + ' ' + (el.id || '');
            if (/grecaptcha-badge|recaptcha-badge/i.test(cls)) return true;
            const tag = (el.tagName || '').toLowerCase();
            if (tag === 'iframe') {
                const src = (el.getAttribute('src') || '').toLowerCase();
                if (/recaptcha\\/(api2|enterprise)\\/anchor/.test(src) && /(badge=|size=invisible)/.test(src)) return true;
            }
            return false;
        } catch (e) { return false; }
    };
    const selectors = [
        'iframe[src*="captcha" i]', 'iframe[src*="recaptcha" i]', 'iframe[src*="hcaptcha" i]',
        'iframe[src*="turnstile" i]', '[class*="captcha" i]', '[id*="captcha" i]',
        'input[name*="captcha" i]', '[data-sitekey]', '.cf-turnstile', '#challenge-form',
    ];
    for (const sel of selectors) {
        let nodes = [];
        try { nodes = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
        for (const el of nodes) {
            if (isBadge(el)) continue;
            if (!vis(el)) continue;
            const tag = (el.tagName || '').toLowerCase();
            const src = (el.getAttribute('src') || '').toLowerCase();
            if (tag === 'iframe') {
                if (/recaptcha\\/(api2|enterprise)\\/anchor/.test(src) && !el.closest('form, .g-recaptcha, [data-sitekey], #captcha, [class*="challenge"]')) {
                    const r = el.getBoundingClientRect();
                    if (r.height <= 90) continue;
                }
                if (/recaptcha\\/(api2|enterprise)\\/(bframe|anchor)/.test(src)) return {visible: true, reason: 'iframe:' + sel};
                if (/hcaptcha|turnstile|captcha/.test(src)) return {visible: true, reason: 'iframe:' + sel};
                continue;
            }
            if (tag === 'input' || el.hasAttribute('data-sitekey') || el.classList.contains('cf-turnstile') || el.id === 'challenge-form') {
                return {visible: true, reason: 'element:' + sel};
            }
            const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
            const r = el.getBoundingClientRect();
            if (el.querySelector && el.querySelector('input, iframe, button')) return {visible: true, reason: 'container:' + sel};
            if (/(captcha|nao sou um robo|não sou um robô|verify you are human|i'm not a robot|i am not a robot)/i.test(txt)) return {visible: true, reason: 'text:' + sel};
            if (r.width >= 120 && r.height >= 50 && /captcha|challenge/i.test((el.className || '') + ' ' + (el.id || ''))) return {visible: true, reason: 'box:' + sel};
        }
    }
    const body = (document.body ? (document.body.innerText || '') : '').toLowerCase();
    const phrases = [
        'nao sou um robo', 'não sou um robô', 'verify you are human', 'verifique que voce e humano',
        'verifique que você é humano', "i'm not a robot", 'i am not a robot', 'complete o captcha',
        'resolva o captcha', 'digite o captcha', 'captcha obrigatorio', 'captcha obrigatório',
        'captcha necessario', 'captcha necessário', 'prove you are human',
        'confirme que voce nao e um robo', 'confirme que você não é um robô',
        'marque a caixa abaixo', 'check the box below',
    ];
    for (const p of phrases) {
        if (body.includes(p)) return {visible: true, reason: 'phrase:' + p};
    }
    return {visible: false, reason: ''};
}"""

CHALLENGE_JS = """() => {
    const vis = (el) => {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return !!(r.width && r.height);
    };
    const txt = (el) => (el.innerText || el.textContent || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
    const fields = [];
    document.querySelectorAll('input, textarea, select').forEach(el => {
        if (!vis(el)) return;
        const type = (el.getAttribute('type') || el.tagName.toLowerCase()).toLowerCase();
        if (['hidden', 'submit', 'button', 'reset', 'checkbox', 'radio', 'file'].includes(type)) return;
        let label = '';
        if (el.id) {
            const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
            if (l) label = txt(l);
        }
        if (!label && el.closest('label')) label = txt(el.closest('label'));
        fields.push({
            tag: el.tagName.toLowerCase(),
            type,
            name: el.getAttribute('name') || '',
            id: el.id || '',
            placeholder: el.getAttribute('placeholder') || '',
            autocomplete: el.getAttribute('autocomplete') || '',
            aria_label: el.getAttribute('aria-label') || '',
            label,
            maxlength: el.getAttribute('maxlength') || '',
            visible: true,
        });
    });
    const buttons = [];
    document.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], a[href]').forEach(el => {
        if (!vis(el)) return;
        const t = txt(el).slice(0, 120);
        if (!t) return;
        buttons.push({tag: el.tagName.toLowerCase(), text: t, type: el.getAttribute('type') || '', href: el.getAttribute('href') || '', id: el.id || ''});
    });
    const body = (document.body ? (document.body.innerText || document.body.textContent || '') : '').slice(0, 8000);
    const iframes = [];
    document.querySelectorAll('iframe').forEach(f => { if (vis(f)) iframes.push({src: f.getAttribute('src') || '', title: f.getAttribute('title') || '', id: f.id || ''}); });
    return {
        url: location.href,
        title: document.title || '',
        body: body,
        fields,
        buttons,
        iframes,
        has_password: fields.some(f => f.type === 'password'),
    };
}"""


class CaptchaOrMfaRequired(RuntimeError):
    def __init__(self, message: str = "", challenge: Optional[Dict[str, Any]] = None):
        super().__init__(message or "Desafio de autenticacao requerido")
        self.challenge = challenge or {}


@dataclass
class LoginResult:
    ok: bool = False
    already: bool = False
    captcha: bool = False
    url: str = ""
    title: str = ""
    message: str = ""
    storage_state: Optional[Dict[str, Any]] = field(default=None, repr=False)
    requires_admin: bool = False
    challenge: Optional[Dict[str, Any]] = None
    challenge_kind: str = ""


def _redact_text(text: str) -> str:
    if not text:
        return ""
    return re.sub(r'("(?:password|senha|token|secret|access_token|refresh_token)"\s*:\s*")[^"]*(")', r"\1***\2", text, flags=re.I)


class BrowserSession:
    def __init__(
        self,
        config: Config,
        vault: Optional[CredentialVault] = None,
        portal_id: Optional[str] = None,
        storage_state: Optional[Dict[str, Any]] = None,
        headless: Optional[bool] = None,
        ignore_https_errors: bool = False,
        timeout: Optional[int] = None,
        window_position: Optional[tuple] = None,
        window_size: Optional[tuple] = None,
        extra_args: Optional[List[str]] = None,
    ):
        self.config = config
        self.vault = vault
        self.portal_id = portal_id
        self.storage_state = storage_state
        self.headless = config.headless if headless is None else headless
        self.ignore_https_errors = ignore_https_errors
        self.timeout_ms = int((timeout or config.request_timeout) * 1000)
        self.window_position = window_position
        self.window_size = window_size
        self.extra_args = list(extra_args or [])
        self._pw = None
        self.browser = None
        self.context = None
        self.page = None
        self.pages: List[Any] = []
        self.dialogs: List[Dict[str, Any]] = []
        self.dialog_responses: List[Dict[str, Any]] = []
        self.auto_accept_dialogs: bool = False
        self.dialog_prompt_text: str = ""
        self.network: List[Dict[str, Any]] = []
        self.console: List[Dict[str, Any]] = []
        self.page_errors: List[Dict[str, Any]] = []
        self.popups: List[Dict[str, Any]] = []
        self._req_by_key: Dict[Any, Dict[str, Any]] = {}

    def __enter__(self) -> "BrowserSession":
        from playwright.sync_api import sync_playwright

        self._pw = sync_playwright().start()
        launch_args = ["--disable-dev-shm-usage", "--no-sandbox"]
        if self.window_position:
            try:
                launch_args.append(f"--window-position={int(self.window_position[0])},{int(self.window_position[1])}")
            except Exception:
                pass
        if self.window_size:
            try:
                launch_args.append(f"--window-size={int(self.window_size[0])},{int(self.window_size[1])}")
            except Exception:
                pass
        launch_args.extend(self.extra_args)
        try:
            self.browser = self._pw.chromium.launch(channel="chrome", headless=self.headless, args=launch_args)
        except Exception:
            self.browser = self._pw.chromium.launch(headless=self.headless, args=launch_args)
        ctx_kwargs: Dict[str, Any] = {
            "locale": "pt-BR",
            "ignore_https_errors": bool(self.ignore_https_errors),
            "accept_downloads": True,
        }
        if self.headless:
            ctx_kwargs["viewport"] = {"width": 1366, "height": 900}
        else:
            ctx_kwargs["no_viewport"] = True
        if self.storage_state and isinstance(self.storage_state, dict) and (self.storage_state.get("cookies") or self.storage_state.get("origins")):
            ctx_kwargs["storage_state"] = self.storage_state
        self.context = self.browser.new_context(**ctx_kwargs)
        self.context.on("page", self._on_new_page)
        self.page = self.context.new_page()
        self.pages = [self.page]
        self.page.set_default_timeout(self.timeout_ms)
        self._attach_page(self.page)
        return self

    def _attach_page(self, page: Any) -> None:
        try:
            page.on("dialog", self._handle_dialog)
            page.on("console", self._on_console)
            page.on("pageerror", self._on_page_error)
            page.on("request", self._on_request)
            page.on("response", self._on_response)
        except Exception:
            pass

    def _on_new_page(self, page: Any) -> None:
        if page is self.page or page in self.pages:
            return
        self.pages.append(page)
        try:
            page.set_default_timeout(self.timeout_ms)
        except Exception:
            pass
        self._attach_page(page)
        self.popups.append({"index": len(self.pages) - 1, "url": "", "event": "popup", "at": time.time()})
        try:
            page.wait_for_load_state("domcontentloaded", timeout=5000)
        except Exception:
            pass
        try:
            self.popups[-1]["url"] = page.url
            self.popups[-1]["title"] = page.title()
        except Exception:
            pass

    def _handle_dialog(self, dialog: Any) -> None:
        rec: Dict[str, Any] = {"type": "unknown", "message": "", "default_value": "", "accepted": False, "prompt_text": None}
        try:
            rec["type"] = dialog.type
            rec["message"] = (dialog.message or "")[:1000]
            rec["default_value"] = (getattr(dialog, "default_value", "") or "")[:500]
        except Exception:
            pass
        accept = bool(self.auto_accept_dialogs)
        prompt_text = self.dialog_prompt_text or None
        if self.dialog_responses:
            resp = self.dialog_responses.pop(0)
            accept = bool(resp.get("accept", True))
            if resp.get("prompt_text") is not None:
                prompt_text = str(resp.get("prompt_text"))
        rec["accepted"] = accept
        rec["prompt_text"] = prompt_text
        self.dialogs.append(rec)
        if len(self.dialogs) > 100:
            self.dialogs = self.dialogs[-100:]
        try:
            if accept:
                if prompt_text is not None:
                    dialog.accept(prompt_text)
                else:
                    dialog.accept()
            else:
                dialog.dismiss()
        except Exception:
            pass

    def set_dialog_response(self, accept: bool = True, prompt_text: Optional[str] = None, once: bool = True) -> None:
        if once:
            self.dialog_responses.append({"accept": bool(accept), "prompt_text": prompt_text})
        else:
            self.auto_accept_dialogs = bool(accept)
            self.dialog_prompt_text = str(prompt_text or "")

    def _on_console(self, msg: Any) -> None:
        try:
            rec = {"type": getattr(msg, "type", "log"), "text": (getattr(msg, "text", "") or "")[:500]}
            loc = getattr(msg, "location", None)
            if isinstance(loc, dict):
                rec["url"] = loc.get("url", "")
                rec["line"] = loc.get("lineNumber", 0)
            self.console.append(rec)
            if len(self.console) > 300:
                self.console = self.console[-300:]
        except Exception:
            pass

    def _on_page_error(self, err: Any) -> None:
        try:
            self.page_errors.append({"message": str(err)[:500]})
            if len(self.page_errors) > 100:
                self.page_errors = self.page_errors[-100:]
        except Exception:
            pass

    def _on_request(self, req: Any) -> None:
        try:
            rtype = getattr(req, "resource_type", "")
            if rtype not in ("xhr", "fetch", "document", "script", "stylesheet", "image", "font", "other"):
                return
            rec: Dict[str, Any] = {
                "method": getattr(req, "method", "GET"),
                "url": (getattr(req, "url", "") or "")[:1000],
                "resource_type": rtype,
                "status": None,
                "content_type": "",
                "is_json": False,
                "body_preview": "",
            }
            self.network.append(rec)
            if len(self.network) > 300:
                self.network = self.network[-300:]
            try:
                self._req_by_key[id(req)] = rec
            except Exception:
                pass
        except Exception:
            pass

    def _on_response(self, resp: Any) -> None:
        try:
            req = resp.request
            rec = self._req_by_key.get(id(req))
            if rec is None:
                # Em Playwright Python o wrapper de request na resposta pode ter id
                # diferente; localiza pelo ultimo registro pendente da mesma URL.
                url = (getattr(req, "url", "") or "")[:1000]
                method = getattr(req, "method", "GET")
                for item in reversed(self.network):
                    if item.get("status") is None and item.get("url") == url and item.get("method") == method:
                        rec = item
                        break
            if rec is None:
                return
            rec["status"] = resp.status
            ctype = (resp.headers or {}).get("content-type", "")
            rec["content_type"] = ctype[:120]
            if "json" in ctype.lower() and rec.get("method") == "GET" and resp.status < 400:
                rec["is_json"] = True
                try:
                    body = resp.text()
                    if body and len(body) <= 6000:
                        rec["body_preview"] = _redact_text(body[:1200])
                except Exception:
                    pass
        except Exception:
            pass

    def network_summary(self, limit: int = 80) -> Dict[str, Any]:
        items = list(self.network)
        api = [
            r for r in items
            if r.get("resource_type") in ("xhr", "fetch") or "/api/" in (r.get("url") or "").lower() or r.get("is_json")
        ]
        return {
            "count": len(items),
            "api_count": len(api),
            "api_calls": api[-limit:],
            "requests": items[-limit:],
        }

    def console_summary(self, limit: int = 80) -> Dict[str, Any]:
        errors = [c for c in self.console if c.get("type") == "error"]
        warnings = [c for c in self.console if c.get("type") == "warning"]
        return {
            "count": len(self.console),
            "error_count": len(errors),
            "warning_count": len(warnings),
            "errors": errors[-limit:],
            "warnings": warnings[-limit:],
            "messages": self.console[-limit:],
            "page_errors": list(self.page_errors[-limit:]),
        }

    def list_tabs(self) -> List[Dict[str, Any]]:
        out = []
        alive = []
        for i, p in enumerate(self.pages):
            try:
                if p.is_closed():
                    continue
            except Exception:
                continue
            alive.append(p)
            try:
                out.append({"index": i, "url": p.url, "title": p.title(), "active": p is self.page})
            except Exception:
                out.append({"index": i, "url": "", "title": "", "active": p is self.page})
        if alive:
            self.pages = alive
        return out

    def switch_tab(self, target: Any) -> Dict[str, Any]:
        tabs = self.list_tabs()
        chosen = None
        if isinstance(target, int):
            for t in tabs:
                if t["index"] == target:
                    chosen = t
                    break
        else:
            needle = str(target or "").lower()
            for t in tabs:
                if needle and (needle in (t.get("url") or "").lower() or needle in (t.get("title") or "").lower()):
                    chosen = t
                    break
        if not chosen:
            raise LookupError(f"Aba nao encontrada: {target}")
        page = self.pages[chosen["index"]]
        self.page = page
        try:
            page.bring_to_front()
        except Exception:
            pass
        return {"index": chosen["index"], "url": page.url, "title": page.title()}

    def close_tab(self, target: Any = None) -> Dict[str, Any]:
        tabs = self.list_tabs()
        if len(tabs) <= 1:
            raise RuntimeError("Nao e possivel fechar a unica aba")
        chosen = None
        if target is None:
            chosen = next((t for t in tabs if t["active"]), tabs[-1])
        elif isinstance(target, int):
            chosen = next((t for t in tabs if t["index"] == target), None)
        else:
            needle = str(target).lower()
            chosen = next((t for t in tabs if needle in (t.get("url") or "").lower() or needle in (t.get("title") or "").lower()), None)
        if not chosen:
            raise LookupError(f"Aba nao encontrada: {target}")
        page = self.pages[chosen["index"]]
        try:
            page.close()
        except Exception:
            pass
        try:
            self.pages.remove(page)
        except ValueError:
            pass
        if self.page is page:
            self.page = self.pages[0]
            try:
                self.page.bring_to_front()
            except Exception:
                pass
        return {"closed": chosen["index"], "active_url": self.page.url}

    def __exit__(self, exc_type, exc, tb) -> None:
        try:
            if self.context:
                self.context.close()
        except Exception:
            pass
        try:
            if self.browser:
                self.browser.close()
        except Exception:
            pass
        try:
            if self._pw:
                self._pw.stop()
        except Exception:
            pass

    # -- navegacao --------------------------------------------------------
    def goto(self, url: str, timeout: Optional[int] = None) -> Dict[str, Any]:
        target = validate_url(url)
        timeout_ms = timeout or self.timeout_ms
        resp = self.page.goto(target, wait_until="domcontentloaded", timeout=timeout_ms)
        wait_settled(self.page, timeout=min(timeout_ms, 8000))
        # SPA/React: aguarda hidratacao minima do body (texto ou controles interativos)
        try:
            self.page.wait_for_function(
                "() => { const b = document.body; if (!b) return false;"
                " const t = (b.innerText || '').trim();"
                " return t.length > 20 || b.querySelectorAll('a,button,input,video,iframe,[role=\"button\"]').length > 0; }",
                timeout=min(timeout_ms, 5000),
            )
        except Exception:
            pass
        try:
            self.page.wait_for_load_state("networkidle", timeout=min(timeout_ms, 1500))
        except Exception:
            pass
        return {
            "url": self.page.url,
            "status": resp.status if resp is not None else 0,
            "title": self.page.title(),
        }

    def is_login_page(self) -> bool:
        try:
            pw = self.page.locator('input[type="password"]')
            return pw.count() > 0 and pw.first.is_visible()
        except Exception:
            return False

    # -- desafios de autenticacao ----------------------------------------
    def detect_auth_challenge(self) -> Optional[Dict[str, Any]]:
        """Detecta CAPTCHA, MFA, PIN, OAuth ou codigo/link por e-mail/SMS.

        Retorna dict {kind, message, url, title, fields, buttons, details} ou None.
        Nunca tenta burlar o desafio: apenas identifica para solicitar acao do admin.
        """
        try:
            info = self.page.evaluate(CHALLENGE_JS)
        except Exception:
            return None
        if not isinstance(info, dict):
            return None
        url = str(info.get("url") or "")
        title = str(info.get("title") or "")
        body = str(info.get("body") or "")
        low = body.lower()
        fields = info.get("fields") or []
        buttons = info.get("buttons") or []
        iframes = info.get("iframes") or []
        has_password = bool(info.get("has_password"))
        button_text = " ".join(str(b.get("text") or "") for b in buttons).lower()
        iframe_src = " ".join(str(f.get("src") or "") for f in iframes).lower()

        def _challenge(kind: str, message: str) -> Dict[str, Any]:
            return {
                "kind": kind,
                "message": message,
                "url": url,
                "title": title,
                "fields": fields,
                "buttons": buttons,
                "links": [b for b in buttons if b.get("href")],
                "details": {
                    "body_excerpt": body[:1500],
                    "has_password": has_password,
                    "iframes": iframes,
                },
            }

        # 1) CAPTCHA (somente elemento interativo/visivel real; ignora badge reCAPTCHA de rodape)
        captcha_visible = False
        try:
            cap = self.page.evaluate(CAPTCHA_DETECT_JS)
            if isinstance(cap, dict) and cap.get("visible"):
                captcha_visible = True
        except Exception:
            captcha_visible = False
        if not captcha_visible:
            # fallback conservador: apenas seletores de desafio real (sem badge/iframe anchor)
            for sel in CAPTCHA_SELECTORS:
                try:
                    loc = self.page.locator(sel)
                    if loc.count() > 0:
                        first = loc.first
                        if first.is_visible():
                            box = first.bounding_box() or {}
                            if sel.startswith('iframe') and (box.get("height") or 0) <= 90:
                                continue
                            captcha_visible = True
                            break
                except Exception:
                    continue
        if captcha_visible:
            return _challenge("captcha", "Portal exige CAPTCHA; conclusao manual pelo admin necessaria (sem bypass)")

        # 2) Codigo/PIN/MFA (somente se nao houver senha visivel ou se houver campo de codigo visivel)
        code_fields = []
        for f in fields:
            blob = " ".join(str(f.get(k) or "") for k in ("name", "id", "placeholder", "autocomplete", "aria_label", "label")).lower()
            if f.get("type") in ("tel", "number") or any(k in blob for k in ("code", "codigo", "código", "otp", "pin", "token", "verif", "2fa", "twofa", "mfa", "totp")):
                code_fields.append(f)
        pin_fields = [f for f in fields if any(k in " ".join(str(f.get(k) or "") for k in ("name", "id", "placeholder", "aria_label", "label")).lower() for k in ("pin", "senha de", "passcode"))]
        oauth_words = (
            "entrar com google", "continue with google", "sign in with google", "login with google",
            "entrar com microsoft", "sign in with microsoft", "continue with microsoft",
            "entrar com github", "sign in with github", "continue with github",
            "entrar com facebook", "login with facebook", "entrar com apple", "sign in with apple",
            "single sign-on", "conectar com google", "autenticar com google", "login com google",
            "login com microsoft", "login com github",
        )
        oauth_url = any(h in url.lower() for h in ("accounts.google.com", "login.microsoftonline.com", "github.com/login/oauth", "/oauth", "/sso", "/auth/authorize"))
        oauth_button = any(w in button_text for w in oauth_words) or bool(re.search(r"(?<![a-z0-9])(sso|oauth|saml|openid)(?![a-z0-9])", button_text))
        oauth_body = any(w in low for w in oauth_words) or bool(re.search(r"(?<![a-z0-9])(sso|oauth|saml|openid)(?![a-z0-9])", low))

        if not has_password:
            if oauth_url or oauth_button or (oauth_body and not code_fields):
                return _challenge("oauth", "Portal exige login OAuth/SSO; conclusao pelo admin necessaria")

            sms_words = ("sms", "mensagem de texto", "text message", "codigo enviado para seu celular", "código enviado para seu celular", "enviamos um sms")
            email_words = ("enviamos um codigo", "enviamos um código", "codigo enviado para seu e-mail", "código enviado para seu e-mail", "verifique seu e-mail", "verifique seu email", "email de verificacao", "email de verificação", "check your email", "codigo de verificacao", "código de verificação", "verification code", "one-time code", "codigo de seguranca", "código de segurança")
            mfa_words = ("verificacao em duas etapas", "verificação em duas etapas", "two-factor", "2fa", "autenticacao em dois fatores", "autenticação em dois fatores", "autenticador", "authenticator", "codigo do aplicativo", "código do aplicativo", "google authenticator", "authy")
            link_words = ("link de verificacao", "link de verificação", "link de acesso", "link magico", "link mágico", "magic link", "clique no link", "enviamos um link", "enviamos o link", "check your email for a link", "sign-in link", "login link")

            if link_words and any(w in low for w in link_words):
                kind = "sms_link" if ("sms" in low or "celular" in low or "text message" in low) else "email_link"
                return _challenge(kind, "Portal enviou link de acesso por e-mail/SMS; informe o link ao admin para concluir")

            if pin_fields or any(w in low for w in ("digite seu pin", "informe o pin", "pin de acesso", "codigo pin", "código pin", "senha de 4 digitos", "senha de 4 dígitos")):
                return _challenge("pin", "Portal exige PIN de acesso; informe o PIN ao admin")

            if code_fields:
                if "sms" in low or "celular" in low or "text message" in low:
                    return _challenge("sms_code", "Portal enviou codigo por SMS; informe o codigo ao admin")
                if any(w in low for w in email_words) or "email" in low or "e-mail" in low:
                    return _challenge("email_code", "Portal enviou codigo por e-mail; informe o codigo ao admin")
                if any(w in low for w in mfa_words):
                    return _challenge("mfa", "Portal exige codigo MFA/2FA; informe o codigo ao admin")
                return _challenge("mfa", "Portal exige codigo de verificacao; informe o codigo ao admin")

            if any(w in low for w in mfa_words):
                return _challenge("mfa", "Portal exige autenticacao em duas etapas; conclusao pelo admin necessaria")

        # 3) Pagina de login normal com senha: apenas captcha/MFA bloqueiam antes do login
        if has_password and code_fields and any(w in low for w in ("duas etapas", "two-factor", "2fa", "autenticador", "authenticator")):
            return _challenge("mfa", "Portal exige MFA/2FA; informe o codigo ao admin")
        return None

    def _has_captcha_or_mfa(self) -> Optional[str]:
        ch = self.detect_auth_challenge()
        if not ch:
            return None
        return str(ch.get("kind") or "mfa")

    def _try_auth_secret(self, challenge: Dict[str, Any], timeout_ms: int) -> Optional[Dict[str, Any]]:
        if not (self.vault and self.portal_id):
            return None
        try:
            secret = self.vault.get_auth_secret(self.portal_id)
        except Exception:
            secret = None
        if not secret:
            return None
        res = self.complete_auth_challenge(secret, challenge, timeout=timeout_ms)
        if res.get("ok"):
            try:
                self.vault.delete_auth_secret(self.portal_id)
            except Exception:
                pass
            return res
        return None

    def complete_auth_challenge(
        self,
        secret: Dict[str, Any],
        challenge: Optional[Dict[str, Any]] = None,
        timeout: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Aplica aprovacao explicita do admin (codigo/PIN/token/link/cookies) e revalida."""
        timeout_ms = timeout or self.timeout_ms
        secret = secret or {}
        challenge = challenge or self.detect_auth_challenge() or {}
        # 1) cookies / storage_state aprovados
        cookies = secret.get("cookies")
        if isinstance(cookies, list) and cookies:
            try:
                self.context.add_cookies(cookies)
            except Exception as exc:
                return {"ok": False, "message": f"Falha ao aplicar cookies: {exc}"}
        state = secret.get("storage_state")
        if isinstance(state, dict):
            if isinstance(state.get("cookies"), list) and state["cookies"]:
                try:
                    self.context.add_cookies(state["cookies"])
                except Exception:
                    pass
            origins = state.get("origins")
            if isinstance(origins, list):
                try:
                    cur = self.page.url
                    for origin in origins:
                        if not isinstance(origin, dict):
                            continue
                        o = str(origin.get("origin") or "")
                        if o and cur.startswith(o):
                            for item in origin.get("localStorage") or []:
                                if isinstance(item, dict) and item.get("name"):
                                    self.page.evaluate("([k, v]) => { try { localStorage.setItem(k, v); } catch(e) {} }", [str(item["name"]), str(item.get("value") or "")])
                except Exception:
                    pass

        # 2) link/url aprovado
        link = secret.get("link") or secret.get("url")
        if link:
            try:
                target = validate_url(str(link))
                self.goto(target, timeout_ms)
            except Exception as exc:
                return {"ok": False, "message": f"Link aprovado invalido ou inacessivel: {exc}"}

        # 3) codigo / PIN / token / OTP
        code = secret.get("code") or secret.get("pin") or secret.get("token") or secret.get("otp") or ""
        if code and not link:
            code_str = str(code).strip()
            fields = challenge.get("fields") or []
            target_field = None
            for f in fields:
                blob = " ".join(str(f.get(k) or "") for k in ("name", "id", "placeholder", "autocomplete", "aria_label", "label")).lower()
                if f.get("type") in ("tel", "number", "text", "password") and any(k in blob for k in ("code", "codigo", "código", "otp", "pin", "token", "verif", "2fa", "mfa", "totp")):
                    target_field = f
                    break
            if target_field is None and fields:
                target_field = fields[0]
            try:
                filled = False
                if target_field and target_field.get("id"):
                    sel: Any = {"id": target_field["id"], "tag": target_field.get("tag") or "input"}
                elif target_field and target_field.get("name"):
                    sel = {"name_attr": target_field["name"], "tag": target_field.get("tag") or "input"}
                else:
                    sel = 'input[name*="code" i], input[name*="otp" i], input[name*="pin" i], input[autocomplete="one-time-code"], input[type="tel"]'
                try:
                    fill_element(self.page, sel, code_str, timeout=timeout_ms, clear=True)
                    filled = True
                except Exception:
                    filled = False
                if not filled:
                    # OTP segmentado (varios inputs maxlength=1)
                    seg = self.page.locator('input[maxlength="1"]')
                    if seg.count() >= 2:
                        digits = list(code_str)
                        for i in range(min(seg.count(), len(digits))):
                            seg.nth(i).fill(digits[i], timeout=timeout_ms)
                        filled = True
                if not filled:
                    return {"ok": False, "message": "Campo de codigo/PIN nao encontrado na pagina de desafio"}
            except Exception as exc:
                return {"ok": False, "message": f"Falha ao preencher codigo/PIN: {exc}"}
            # submit
            clicked = False
            for b in challenge.get("buttons") or []:
                txt = str(b.get("text") or "").lower()
                if any(k in txt for k in ("confirm", "verif", "valid", "continu", "entrar", "acess", "enviar", "submit", "sign in", "login")):
                    try:
                        if b.get("id"):
                            click_element(self.page, {"id": b["id"], "tag": b.get("tag") or "button"}, timeout=timeout_ms)
                        else:
                            click_element(self.page, f'role=button[name="{str(b.get("text") or "").replace(chr(34), "")}"]', timeout=timeout_ms)
                        clicked = True
                        break
                    except Exception:
                        continue
            if not clicked:
                try:
                    self.page.keyboard.press("Enter")
                except Exception:
                    pass
            wait_settled(self.page, timeout=min(timeout_ms, 8000))
            time.sleep(0.35)

        # 4) revalidar
        remaining = self.detect_auth_challenge()
        if remaining:
            return {"ok": False, "challenge": remaining, "message": f"Desafio {remaining.get('kind')} permanece apos tentativa"}
        if self.is_login_page():
            return {"ok": False, "challenge": None, "message": "Login nao confirmado (pagina de login permanece)"}
        state_now = self.storage_state_now()
        if self.vault and self.portal_id and state_now:
            try:
                self.vault.set_storage_state(self.portal_id, state_now)
            except Exception:
                pass
        return {"ok": True, "url": self.page.url, "title": self.page.title(), "storage_state": state_now, "message": "Desafio concluido com aprovacao do admin"}

    def login(
        self,
        portal: Dict[str, Any],
        credentials: Dict[str, Any],
        selectors: Optional[Dict[str, Any]] = None,
        timeout: Optional[int] = None,
    ) -> LoginResult:
        selectors = selectors or {}
        timeout_ms = timeout or self.timeout_ms
        username = credentials.get("username") or credentials.get("user") or credentials.get("email") or ""
        pw_value = credentials.get("password") or credentials.get("senha") or ""
        login_url = credentials.get("login_url") or selectors.get("login_url") or portal.get("url")
        if not login_url:
            return LoginResult(ok=False, message="Portal sem URL")
        try:
            self.goto(login_url, timeout_ms)
        except Exception as exc:
            return LoginResult(ok=False, url=self.page.url if self.page else "", message=f"Falha ao abrir pagina de login: {exc}")

        def _requires(ch: Dict[str, Any], prefix: str = "") -> LoginResult:
            kind = str(ch.get("kind") or "mfa")
            msg = prefix or str(ch.get("message") or f"Portal exige {kind}")
            return LoginResult(
                ok=False,
                captcha=(kind == "captcha"),
                url=self.page.url,
                title=self.page.title(),
                message=msg,
                requires_admin=True,
                challenge=ch,
                challenge_kind=kind,
            )

        # Desafio antes de qualquer preenchimento (captcha/oauth/2fa/pin/codigo/link)
        pre_ch = self.detect_auth_challenge()
        if pre_ch:
            done = self._try_auth_secret(pre_ch, timeout_ms)
            if done:
                return LoginResult(ok=True, url=done.get("url", self.page.url), title=done.get("title", self.page.title()), message=done.get("message", "Login realizado"), storage_state=done.get("storage_state") or self.storage_state_now())
            return _requires(pre_ch)

        if not self.is_login_page():
            return LoginResult(ok=True, already=True, url=self.page.url, title=self.page.title(), message="Sessao ja autenticada ou pagina sem login", storage_state=self.storage_state_now())
        if not username or not pw_value:
            return LoginResult(ok=False, url=self.page.url, title=self.page.title(), message="Credenciais nao configuradas no cofre")

        user_sel = selectors.get("username") or 'input[type="email"], input[name*="user" i], input[name*="email" i], input[name*="login" i], input[type="text"]'
        pass_sel = selectors.get("password") or 'input[type="password"]'
        submit_sel = selectors.get("submit") or 'button[type="submit"], input[type="submit"], button:has-text("Entrar"), button:has-text("Login"), button:has-text("Acessar"), button:has-text("Sign in")'
        try:
            uloc, _, ucount = resolve_locator(self.page, user_sel, timeout_ms)
            if ucount:
                uloc.fill(str(username), timeout=timeout_ms)
            ploc, _, pcount = resolve_locator(self.page, pass_sel, timeout_ms)
            if not pcount:
                return LoginResult(ok=False, url=self.page.url, title=self.page.title(), message="Campo de senha nao encontrado")
            ploc.fill(str(pw_value), timeout=timeout_ms)
            sloc, _, scount = resolve_locator(self.page, submit_sel, timeout_ms)
            if scount:
                sloc.click(timeout=timeout_ms)
            else:
                ploc.press("Enter", timeout=timeout_ms)
            wait_settled(self.page, timeout=min(timeout_ms, 10000))
            time.sleep(0.3)
        except Exception as exc:
            return LoginResult(ok=False, url=self.page.url, title=self.page.title(), message=f"Falha ao preencher login: {exc}")

        post_ch = self.detect_auth_challenge()
        if post_ch:
            done = self._try_auth_secret(post_ch, timeout_ms)
            if done:
                return LoginResult(ok=True, url=done.get("url", self.page.url), title=done.get("title", self.page.title()), message=done.get("message", "Login realizado"), storage_state=done.get("storage_state") or self.storage_state_now())
            return _requires(post_ch, f"Portal exige {post_ch.get('kind')} apos login; aprovacao do admin necessaria")
        still_login = self.is_login_page()
        state = self.storage_state_now()
        if still_login:
            return LoginResult(ok=False, url=self.page.url, title=self.page.title(), message="Login nao confirmado (pagina de login permanece)", storage_state=state)
        return LoginResult(ok=True, url=self.page.url, title=self.page.title(), message="Login realizado", storage_state=state)

    def storage_state_now(self) -> Dict[str, Any]:
        try:
            return self.context.storage_state()
        except Exception:
            return {}

    def save_storage_state(self) -> None:
        if self.vault and self.portal_id:
            state = self.storage_state_now()
            if state:
                self.vault.set_storage_state(self.portal_id, state)

    # -- snapshot ---------------------------------------------------------
    def snapshot(self, screenshot_path: Optional[Path] = None, ocr: bool = False) -> Dict[str, Any]:
        data = analyze_page(self.page)
        page_tabs = data.get("tabs") or []
        browser_tabs = self.list_tabs()
        data["aria_snapshot"] = accessibility_snapshot(self.page)
        data["status_code"] = 0
        data["dialogs_live"] = list(self.dialogs)
        data["tabs"] = page_tabs
        data["page_tabs"] = page_tabs
        data["browser_tabs"] = browser_tabs
        data["popups"] = list(self.popups[-20:])
        data["network"] = self.network_summary()
        data["console"] = self.console_summary()
        data["active_url"] = self.page.url if self.page else data.get("url", "")
        if screenshot_path:
            shot = capture_screenshot(self.page, Path(screenshot_path), ocr=ocr or self.config.ocr_enabled)
            data["screenshot"] = shot
            data["screenshot_path"] = shot.get("path", "")
        return data

    # -- download/upload --------------------------------------------------
    def download(self, download_dir: Path, selector: Any = None, url: Optional[str] = None, timeout: Optional[int] = None) -> Dict[str, Any]:
        download_dir = Path(download_dir)
        download_dir.mkdir(parents=True, exist_ok=True)
        timeout_ms = timeout or max(self.timeout_ms, 30000)
        if selector:
            loc, strategy, count = resolve_locator(self.page, selector, timeout_ms)
            if not count:
                raise LookupError(f"Elemento de download nao encontrado: {selector}")
            with self.page.expect_download(timeout=timeout_ms) as info:
                loc.click(timeout=timeout_ms)
            dl = info.value
            name = dl.suggested_filename or "download.bin"
            target = download_dir / Path(name).name
            dl.save_as(str(target))
            return {"path": str(target), "filename": target.name, "size": target.stat().st_size, "url": dl.url, "strategy": strategy}
        if url:
            target_url = validate_url(url)
            resp = self.context.request.get(target_url, timeout=timeout_ms)
            if not resp.ok:
                raise RuntimeError(f"Download falhou (HTTP {resp.status})")
            name = "download.bin"
            cd = resp.headers.get("content-disposition", "")
            if "filename=" in cd:
                name = cd.split("filename=", 1)[1].strip().strip('"').split(";")[0]
            target = download_dir / Path(name).name
            target.write_bytes(resp.body())
            return {"path": str(target), "filename": target.name, "size": target.stat().st_size, "url": target_url}
        raise ValueError("Informe selector ou url para download")

    def upload(self, selector: Any, file_path: str | Path, timeout: Optional[int] = None) -> Dict[str, Any]:
        path = Path(file_path)
        if not path.is_file():
            raise FileNotFoundError(str(path))
        res = upload_file(self.page, selector, str(path), timeout=timeout or self.timeout_ms)
        return {"uploaded": bool(res.get("uploaded", True)), "filename": path.name, "size": path.stat().st_size, "strategy": res.get("strategy", ""), "mode": res.get("mode", "input")}
