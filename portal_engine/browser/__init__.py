"""Camada de navegacao e analise visual/DOM (Playwright)."""
from .dom_analyzer import analyze_page, EXTRACT_JS
from .accessibility_analyzer import accessibility_snapshot
from .visual_analyzer import capture_screenshot
from .interaction_handler import (
    resolve_locator,
    click_element,
    fill_element,
    select_option,
    wait_settled,
)
from .playwright_driver import BrowserSession, LoginResult, CaptchaOrMfaRequired

__all__ = [
    "analyze_page",
    "EXTRACT_JS",
    "accessibility_snapshot",
    "capture_screenshot",
    "resolve_locator",
    "click_element",
    "fill_element",
    "select_option",
    "wait_settled",
    "BrowserSession",
    "LoginResult",
    "CaptchaOrMfaRequired",
]
