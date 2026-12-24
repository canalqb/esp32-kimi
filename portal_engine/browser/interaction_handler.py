"""Resolucao de seletores estruturados e interacoes seguras com a pagina."""
from __future__ import annotations

import re
import time
from typing import Any, Dict, Optional, Tuple

ROLE_SELECTOR_RE = re.compile(r'^role=([a-zA-Z]+)\[name="(.*)"\]$', re.DOTALL)


def _parse_role_selector(primary: str) -> Optional[Tuple[str, str]]:
    m = ROLE_SELECTOR_RE.match((primary or "").strip())
    if not m:
        return None
    return m.group(1), m.group(2).replace('\\"', '"')


def resolve_locator(page: Any, selector: Any, timeout: int = 5000) -> Tuple[Any, str, int]:
    """Resolve um seletor estruturado ou string. Retorna (locator, estrategia, quantidade)."""
    if isinstance(selector, str):
        text = selector.strip()
        parsed = _parse_role_selector(text)
        if parsed:
            role, name = parsed
            loc = page.get_by_role(role, name=name)
            try:
                count = loc.count()
            except Exception:
                count = 0
            if count:
                return loc.first, f"role:{role}:{name}", count
        loc = page.locator(text)
        try:
            count = loc.count()
        except Exception:
            count = 0
        return loc.first, f"css:{text}", count

    if not isinstance(selector, dict):
        raise ValueError("Seletor invalido")

    role = selector.get("role") or ""
    name = selector.get("text") or selector.get("name") or ""
    if role and name and len(str(name)) <= 90:
        try:
            loc = page.get_by_role(role, name=str(name))
            count = loc.count()
            if count:
                return loc.first, f"role:{role}:{name}", count
        except Exception:
            pass

    candidates = []
    if selector.get("id"):
        candidates.append(("#" + str(selector["id"]).replace(" ", "\\ "), "id"))
    if selector.get("testid"):
        candidates.append((f'[data-testid="{selector["testid"]}"]', "testid"))
    if selector.get("name_attr"):
        tag = selector.get("tag") or "*"
        candidates.append((f'{tag}[name="{selector["name_attr"]}"]', "name"))
    if selector.get("css"):
        candidates.append((selector["css"], "css"))
    for alt in selector.get("alternatives") or []:
        candidates.append((alt, "alternative"))
    if selector.get("primary"):
        parsed = _parse_role_selector(selector["primary"])
        if parsed:
            role2, name2 = parsed
            try:
                loc = page.get_by_role(role2, name=name2)
                count = loc.count()
                if count:
                    return loc.first, f"role:{role2}:{name2}", count
            except Exception:
                pass
        elif selector["primary"] not in [c[0] for c in candidates]:
            candidates.append((selector["primary"], "primary"))

    for css, strategy in candidates:
        if not css:
            continue
        try:
            loc = page.locator(css)
            count = loc.count()
            if count:
                return loc.first, f"{strategy}:{css}", count
        except Exception:
            continue
    return page.locator("__portal_engine_missing__"), "missing", 0


def wait_settled(page: Any, timeout: int = 8000) -> None:
    try:
        page.wait_for_load_state("domcontentloaded", timeout=timeout)
    except Exception:
        pass
    try:
        page.wait_for_load_state("networkidle", timeout=min(timeout, 4000))
    except Exception:
        pass
    time.sleep(0.15)


def click_element(page: Any, selector: Any, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = resolve_locator(page, selector, timeout)
    if not count:
        raise LookupError(f"Elemento nao encontrado: {selector}")
    loc.scroll_into_view_if_needed(timeout=timeout)
    loc.click(timeout=timeout)
    wait_settled(page)
    return {"strategy": strategy, "matches": count, "url": page.url}


def fill_element(page: Any, selector: Any, value: str, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = resolve_locator(page, selector, timeout)
    if not count:
        raise LookupError(f"Campo nao encontrado: {selector}")
    loc.scroll_into_view_if_needed(timeout=timeout)
    loc.fill(str(value), timeout=timeout)
    return {"strategy": strategy, "matches": count, "filled": True}


def select_option(page: Any, selector: Any, value: str, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = resolve_locator(page, selector, timeout)
    if not count:
        raise LookupError(f"Select nao encontrado: {selector}")
    try:
        loc.select_option(value=str(value), timeout=timeout)
    except Exception:
        loc.select_option(label=str(value), timeout=timeout)
    return {"strategy": strategy, "matches": count, "selected": True}
