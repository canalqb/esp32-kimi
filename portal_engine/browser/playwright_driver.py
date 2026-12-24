"""Driver Playwright: sessao de navegador, login assistido, snapshot e download/upload."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import Config
from ..security.action_validator import validate_url
from ..security.credential_vault import CredentialVault
from .accessibility_analyzer import accessibility_snapshot
from .dom_analyzer import analyze_page
from .interaction_handler import click_element, resolve_locator, wait_settled
from .visual_analyzer import capture_screenshot


class CaptchaOrMfaRequired(RuntimeError):
    pass


@dataclass
class LoginResult:
    ok: bool = False
    already: bool = False
    captcha: bool = False
    url: str = ""
    title: str = ""
    message: str = ""
    storage_state: Optional[Dict[str, Any]] = field(default=None, repr=False)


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
    ):
        self.config = config
        self.vault = vault
        self.portal_id = portal_id
        self.storage_state = storage_state
        self.headless = config.headless if headless is None else headless
        self.ignore_https_errors = ignore_https_errors
        self.timeout_ms = int((timeout or config.request_timeout) * 1000)
        self._pw = None
        self.browser = None
        self.context = None
        self.page = None
        self.dialogs: List[Dict[str, Any]] = []

    def __enter__(self) -> "BrowserSession":
        from playwright.sync_api import sync_playwright

        self._pw = sync_playwright().start()
        launch_args = ["--disable-dev-shm-usage", "--no-sandbox"]
        try:
            self.browser = self._pw.chromium.launch(channel="chrome", headless=self.headless, args=launch_args)
        except Exception:
            self.browser = self._pw.chromium.launch(headless=self.headless, args=launch_args)
        ctx_kwargs: Dict[str, Any] = {
            "viewport": {"width": 1366, "height": 900},
            "locale": "pt-BR",
            "ignore_https_errors": bool(self.ignore_https_errors),
            "accept_downloads": True,
        }
        if self.storage_state and isinstance(self.storage_state, dict) and (self.storage_state.get("cookies") or self.storage_state.get("origins")):
            ctx_kwargs["storage_state"] = self.storage_state
        self.context = self.browser.new_context(**ctx_kwargs)
        self.page = self.context.new_page()
        self.page.set_default_timeout(self.timeout_ms)
        self.page.on("dialog", self._handle_dialog)
        return self

    def _handle_dialog(self, dialog: Any) -> None:
        try:
            self.dialogs.append({"type": dialog.type, "message": (dialog.message or "")[:1000]})
        except Exception:
            self.dialogs.append({"type": "unknown", "message": ""})
        try:
            dialog.dismiss()
        except Exception:
            pass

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

    def _has_captcha_or_mfa(self) -> Optional[str]:
        try:
            for sel in (
                'iframe[src*="captcha" i]', '[class*="captcha" i]', '[id*="captcha" i]',
                'input[name*="captcha" i]', '[data-sitekey]',
            ):
                loc = self.page.locator(sel)
                if loc.count() > 0 and loc.first.is_visible():
                    return "captcha"
            body = (self.page.locator("body").inner_text(timeout=3000) or "").lower()
            if any(t in body for t in ("verificacao em duas etapas", "verificação em duas etapas", "two-factor", "autenticacao em dois fatores", "código de verificação", "codigo de verificacao")):
                if self.page.locator('input[type="tel"], input[name*="code" i], input[name*="otp" i]').count() > 0:
                    return "mfa"
        except Exception:
            return None
        return None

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
        if not self.is_login_page():
            return LoginResult(ok=True, already=True, url=self.page.url, title=self.page.title(), message="Sessao ja autenticada ou pagina sem login", storage_state=self.storage_state_now())
        blocked = self._has_captcha_or_mfa()
        if blocked:
            return LoginResult(ok=False, captcha=True, url=self.page.url, title=self.page.title(), message=f"Portal exige {blocked}; resolucao manual necessaria (nao ha bypass)")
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

        if self._has_captcha_or_mfa():
            return LoginResult(ok=False, captcha=True, url=self.page.url, title=self.page.title(), message="Portal exige captcha/MFA apos login; resolucao manual necessaria")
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
        data["aria_snapshot"] = accessibility_snapshot(self.page)
        data["status_code"] = 0
        data["dialogs_live"] = list(self.dialogs)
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
        loc, strategy, count = resolve_locator(self.page, selector, timeout or self.timeout_ms)
        if not count:
            raise LookupError(f"Campo de upload nao encontrado: {selector}")
        loc.set_input_files(str(path), timeout=timeout or self.timeout_ms)
        return {"filename": path.name, "size": path.stat().st_size, "strategy": strategy}
