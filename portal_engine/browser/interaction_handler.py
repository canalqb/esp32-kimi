"""Resolucao universal de seletores e interacoes seguras com a pagina.

Suporta:
- seletores estruturados (role/name, label, placeholder, testid, id, name, css, xpath,
  texto, alternativas, primary);
- Shadow DOM aberto (prefixos ``host >> ...`` e metodos get_by_* que atravessam shadow roots);
- iframes via ``frame_path`` (cadeia de FrameLocator);
- interacoes: click (simples/duplo/direito/forcado/modificadores), hover, fill/type/clear,
  contenteditable, select nativo e dropdown custom, check/uncheck/radio/switch, press_key/hotkey,
  scroll, drag & drop, upload (input file e file chooser), wait, extract tabela/texto/atributos,
  screenshot de elemento e evaluate seguro.
"""
from __future__ import annotations

import re
import time
from typing import Any, Dict, List, Optional, Tuple

ROLE_SELECTOR_RE = re.compile(r'^role=([a-zA-Z]+)\[name="(.*)"\]$', re.DOTALL)
ROLE_CHAIN_RE = re.compile(r'^(.*?)\s*>>\s*role=([a-zA-Z]+)\[name="(.*)"\]$', re.DOTALL)

DANGEROUS_JS_PATTERNS = [
    r"\bfetch\s*\(",
    r"\bxmlhttprequest\b",
    r"document\s*\.\s*cookie",
    r"\blocalstorage\b",
    r"\bsessionstorage\b",
    r"\bindexeddb\b",
    r"\beval\s*\(",
    r"\bnew\s+function\b",
    r"\bfunction\s*\(",
    r"window\s*\.\s*location",
    r"\blocation\s*\.\s*(href|assign|replace|reload)\b",
    r"\bpostmessage\b",
    r"\bwebsocket\b",
    r"\beventsource\b",
    r"\bimport\s*\(",
    r"\bsendbeacon\b",
    r"document\s*\.\s*write",
    r"\.\s*submit\s*\(",
    r"\.\s*click\s*\(",
    r"\.\s*remove\s*\(",
    r"\.\s*innerhtml\s*=",
    r"\bwindow\s*\.\s*open\b",
    r"\brequire\s*\(",
]


def _esc_attr(value: Any) -> str:
    return str(value).replace("\\", "\\\\").replace('"', '\\"')


def _parse_role_selector(primary: str) -> Optional[Tuple[str, str]]:
    text = (primary or "").strip()
    m = ROLE_SELECTOR_RE.match(text)
    if m:
        return m.group(1), m.group(2).replace('\\"', '"')
    m = ROLE_CHAIN_RE.match(text)
    if m:
        return m.group(2), m.group(3).replace('\\"', '"')
    return None


def _frame_scope(page: Any, frame_path: Any) -> Any:
    scope = page
    if not isinstance(frame_path, (list, tuple)):
        return scope
    for fp in frame_path:
        if not fp:
            continue
        try:
            scope = scope.frame_locator(str(fp))
        except Exception:
            break
    return scope


def _shadow_prefix(shadow_path: Any) -> str:
    if isinstance(shadow_path, (list, tuple)) and shadow_path:
        return " >> ".join(str(s) for s in shadow_path if s)
    return ""


def _try_role(scope: Any, role: str, name: str) -> Optional[Tuple[Any, str, int]]:
    if not role or not name or len(str(name)) > 120:
        return None
    try:
        loc = scope.get_by_role(role, name=str(name))
        count = loc.count()
        if count:
            return loc.first, f"role:{role}:{name}", count
    except Exception:
        pass
    return None


def _try_locator(scope: Any, css: str, strategy: str) -> Optional[Tuple[Any, str, int]]:
    if not css:
        return None
    try:
        loc = scope.locator(css)
        count = loc.count()
        if count:
            return loc.first, f"{strategy}:{css}", count
    except Exception:
        pass
    return None


def _try_get_by(scope: Any, method: str, value: Any, strategy: str, exact: Optional[bool] = None) -> Optional[Tuple[Any, str, int]]:
    if not value:
        return None
    try:
        fn = getattr(scope, method)
        if exact is None:
            loc = fn(str(value))
        else:
            loc = fn(str(value), exact=exact)
        count = loc.count()
        if count:
            return loc.first, f"{strategy}:{value}", count
    except Exception:
        pass
    return None


def _resolve_from_scope(scope: Any, selector: Dict[str, Any]) -> Tuple[Any, str, int]:
    # 1) role + nome acessivel / label / texto
    role = selector.get("role") or ""
    name = selector.get("name") or selector.get("label") or selector.get("text") or ""
    got = _try_role(scope, str(role), str(name))
    if got:
        return got
    if selector.get("role") and selector.get("aria_label"):
        got = _try_role(scope, str(selector["role"]), str(selector["aria_label"]))
        if got:
            return got

    # 2) label / placeholder / testid
    got = _try_get_by(scope, "get_by_label", selector.get("label"), "label")
    if got:
        return got
    got = _try_get_by(scope, "get_by_placeholder", selector.get("placeholder"), "placeholder")
    if got:
        return got
    testid = selector.get("testid")
    if testid:
        got = _try_get_by(scope, "get_by_test_id", testid, "testid")
        if got:
            return got
        for attr in ("data-testid", "data-test", "data-cy", "data-qa"):
            got = _try_locator(scope, f'[{attr}="{_esc_attr(testid)}"]', "testid")
            if got:
                return got

    # 3) id / name / tipo+texto
    shadow = _shadow_prefix(selector.get("shadow_path"))
    if selector.get("id"):
        id_css = f'[id="{_esc_attr(selector["id"])}"]'
        if shadow:
            id_css = f"{shadow} >> css={id_css}"
        got = _try_locator(scope, id_css, "id")
        if got:
            return got
    if selector.get("name_attr"):
        tag = selector.get("tag") or "*"
        name_css = f'{tag}[name="{_esc_attr(selector["name_attr"])}"]'
        if shadow:
            name_css = f"{shadow} >> css={name_css}"
        got = _try_locator(scope, name_css, "name")
        if got:
            return got
    if selector.get("text") and len(str(selector["text"])) <= 120:
        got = _try_get_by(scope, "get_by_text", selector["text"], "text", exact=False)
        if got:
            return got

    # 4) css (pode ja conter prefixo de shadow) / xpath
    css = selector.get("css")
    if css:
        if shadow and ">>" not in str(css):
            css = f"{shadow} >> css={css}"
        got = _try_locator(scope, str(css), "css")
        if got:
            return got
    xpath = selector.get("xpath")
    if xpath and not selector.get("shadow_path"):
        got = _try_locator(scope, f"xpath={xpath}", "xpath")
        if got:
            return got

    # 5) role_selector / primary / alternatives
    for key in ("role_selector", "primary"):
        raw = selector.get(key)
        if not raw:
            continue
        parsed = _parse_role_selector(str(raw))
        if parsed:
            got = _try_role(scope, parsed[0], parsed[1])
            if got:
                return got
        if str(raw) not in (css, f"xpath={xpath}"):
            got = _try_locator(scope, str(raw), key)
            if got:
                return got

    for alt in selector.get("alternatives") or []:
        if isinstance(alt, dict):
            got_loc, got_strat, got_count = _resolve_from_scope(scope, alt)
            if got_count:
                return got_loc, got_strat, got_count
            continue
        alt_text = str(alt or "").strip()
        if not alt_text:
            continue
        parsed = _parse_role_selector(alt_text)
        if parsed:
            got = _try_role(scope, parsed[0], parsed[1])
            if got:
                return got
        got = _try_locator(scope, alt_text, "alternative")
        if got:
            return got

    return scope.locator("__portal_engine_missing__"), "missing", 0


def resolve_locator(page: Any, selector: Any, timeout: int = 5000) -> Tuple[Any, str, int]:
    """Resolve um seletor estruturado/dict ou string. Retorna (locator, estrategia, quantidade)."""
    if isinstance(selector, str):
        text = selector.strip()
        parsed = _parse_role_selector(text)
        if parsed:
            got = _try_role(page, parsed[0], parsed[1])
            if got:
                return got
        got = _try_locator(page, text, "css")
        if got:
            return got
        return page.locator("__portal_engine_missing__"), "missing", 0

    if not isinstance(selector, dict):
        raise ValueError("Seletor invalido")

    scope = _frame_scope(page, selector.get("frame_path"))
    return _resolve_from_scope(scope, selector)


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


def _resolve_or_raise(page: Any, selector: Any, timeout: int, label: str) -> Tuple[Any, str, int]:
    loc, strategy, count = resolve_locator(page, selector, timeout)
    if not count:
        raise LookupError(f"{label}: {selector}")
    return loc, strategy, count


def click_element(
    page: Any,
    selector: Any,
    timeout: int = 8000,
    *,
    button: str = "left",
    click_count: int = 1,
    force: bool = False,
    modifiers: Optional[List[str]] = None,
    hover_first: bool = False,
    position: Optional[Dict[str, float]] = None,
    no_wait: bool = False,
) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
    try:
        loc.scroll_into_view_if_needed(timeout=timeout)
    except Exception:
        pass
    if hover_first:
        try:
            loc.hover(timeout=timeout)
            time.sleep(0.15)
        except Exception:
            pass
    kwargs: Dict[str, Any] = {"timeout": timeout, "button": button, "click_count": click_count}
    if force:
        kwargs["force"] = True
    if modifiers:
        kwargs["modifiers"] = modifiers
    if position:
        kwargs["position"] = position
    loc.click(**kwargs)
    if not no_wait:
        wait_settled(page)
    return {"strategy": strategy, "matches": count, "url": getattr(page, "url", "")}


def hover_element(page: Any, selector: Any, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
    try:
        loc.scroll_into_view_if_needed(timeout=timeout)
    except Exception:
        pass
    loc.hover(timeout=timeout)
    time.sleep(0.15)
    return {"strategy": strategy, "matches": count, "hovered": True}


def _js_set_value(loc: Any, value: str) -> bool:
    try:
        loc.evaluate(
            """(el, val) => {
                const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                const desc = Object.getOwnPropertyDescriptor(proto, 'value');
                if (desc && desc.set) { desc.set.call(el, val); } else { el.value = val; }
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
            }""",
            str(value),
        )
        return True
    except Exception:
        return False


def fill_element(
    page: Any,
    selector: Any,
    value: str,
    timeout: int = 8000,
    *,
    clear: bool = True,
    press_sequentially: bool = False,
    delay: int = 0,
    js_fallback: bool = True,
) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Campo nao encontrado")
    text = str(value)
    try:
        loc.scroll_into_view_if_needed(timeout=timeout)
    except Exception:
        pass
    filled = False
    try:
        if press_sequentially:
            loc.click(timeout=timeout)
            if clear:
                try:
                    loc.fill("", timeout=timeout)
                except Exception:
                    loc.press("Control+A", timeout=timeout)
                    loc.press("Backspace", timeout=timeout)
            loc.press_sequentially(text, delay=delay, timeout=max(timeout, 15000))
            filled = True
        else:
            loc.fill(text, timeout=timeout)
            filled = True
    except Exception:
        filled = False
    if not filled:
        # contenteditable ou input custom/React
        try:
            loc.click(timeout=timeout)
            if clear:
                loc.press("Control+A", timeout=timeout)
                loc.press("Backspace", timeout=timeout)
            loc.type(text, delay=delay, timeout=max(timeout, 15000))
            filled = True
        except Exception:
            filled = False
    if not filled and js_fallback:
        try:
            loc.evaluate(
                """(el, val) => {
                    if (el.isContentEditable) {
                        el.innerText = val;
                    } else {
                        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
                        if (desc && desc.set) { desc.set.call(el, val); } else { el.value = val; }
                    }
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                    return true;
                }""",
                text,
            )
            filled = True
        except Exception:
            filled = False
    if not filled:
        raise RuntimeError(f"Falha ao preencher campo: {selector}")
    return {"strategy": strategy, "matches": count, "filled": True}


def set_contenteditable(page: Any, selector: Any, value: str, timeout: int = 8000) -> Dict[str, Any]:
    return fill_element(page, selector, value, timeout, clear=True, press_sequentially=False, js_fallback=True)


def type_text(page: Any, selector: Any, value: str, timeout: int = 8000, *, clear: bool = False, delay: int = 0) -> Dict[str, Any]:
    return fill_element(page, selector, value, timeout, clear=clear, press_sequentially=True, delay=delay)


def select_option(
    page: Any,
    selector: Any,
    value: Any = None,
    timeout: int = 8000,
    *,
    label: Optional[str] = None,
    index: Optional[int] = None,
    custom_fallback: bool = True,
) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Select nao encontrado")
    try:
        tag = str(loc.evaluate("el => (el.tagName || '').toUpperCase()"))
    except Exception:
        tag = ""
    if tag == "SELECT":
        kwargs: Dict[str, Any] = {"timeout": timeout}
        if index is not None:
            kwargs["index"] = int(index)
            loc.select_option(**kwargs)
        elif label is not None:
            try:
                loc.select_option(label=str(label), timeout=timeout)
            except Exception:
                loc.select_option(value=str(value if value is not None else label), timeout=timeout)
        else:
            target = str(value if value is not None else (label or ""))
            try:
                loc.select_option(value=target, timeout=timeout)
            except Exception:
                loc.select_option(label=target, timeout=timeout)
        return {"strategy": strategy, "matches": count, "selected": True, "native": True}

    if custom_fallback:
        # Dropdown custom / ARIA combobox / listbox
        try:
            loc.scroll_into_view_if_needed(timeout=timeout)
        except Exception:
            pass
        loc.click(timeout=timeout)
        time.sleep(0.25)
        target_text = str(label if label is not None else value)
        for candidate in (
            lambda: page.get_by_role("option", name=target_text),
            lambda: page.get_by_text(target_text, exact=True),
            lambda: page.locator(f'[role="option"]:has-text("{_esc_attr(target_text)}")'),
            lambda: page.locator(f'li:has-text("{_esc_attr(target_text)}")'),
        ):
            try:
                opt = candidate()
                if opt.count():
                    opt.first.click(timeout=timeout)
                    wait_settled(page)
                    return {"strategy": strategy, "matches": count, "selected": True, "native": False}
            except Exception:
                continue
        try:
            loc.press("ArrowDown", timeout=timeout)
            loc.press("Enter", timeout=timeout)
            return {"strategy": strategy, "matches": count, "selected": True, "native": False}
        except Exception as exc:
            raise RuntimeError(f"Falha ao selecionar opcao custom: {exc}") from exc
    raise RuntimeError("Elemento nao e um select nativo")


def check_element(page: Any, selector: Any, checked: bool = True, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Checkbox/radio nao encontrado")
    try:
        loc.scroll_into_view_if_needed(timeout=timeout)
    except Exception:
        pass
    try:
        tag = str(loc.evaluate("el => (el.tagName || '').toUpperCase()"))
        itype = str(loc.evaluate("el => (el.type || '').toLowerCase()"))
    except Exception:
        tag, itype = "", ""
    if tag == "INPUT" and itype in ("checkbox", "radio"):
        if itype == "radio":
            if checked:
                loc.check(timeout=timeout)
            return {"strategy": strategy, "matches": count, "checked": checked, "native": True}
        if checked:
            loc.check(timeout=timeout)
        else:
            loc.uncheck(timeout=timeout)
        return {"strategy": strategy, "matches": count, "checked": checked, "native": True}
    # ARIA switch/checkbox custom
    try:
        current = loc.get_attribute("aria-checked")
    except Exception:
        current = None
    desired = "true" if checked else "false"
    if current != desired:
        loc.click(timeout=timeout)
        wait_settled(page)
    return {"strategy": strategy, "matches": count, "checked": checked, "native": False}


def uncheck_element(page: Any, selector: Any, timeout: int = 8000) -> Dict[str, Any]:
    return check_element(page, selector, checked=False, timeout=timeout)


def press_key(page: Any, key: str, selector: Any = None, timeout: int = 8000, *, no_wait: bool = False) -> Dict[str, Any]:
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
        try:
            loc.scroll_into_view_if_needed(timeout=timeout)
        except Exception:
            pass
        loc.press(str(key), timeout=timeout)
        result = {"strategy": strategy, "matches": count, "key": key}
    else:
        page.keyboard.press(str(key))
        result = {"key": key}
    if not no_wait:
        wait_settled(page)
    return result


def hotkey(page: Any, keys: Any, selector: Any = None, timeout: int = 8000) -> Dict[str, Any]:
    if isinstance(keys, str):
        combo = [k.strip() for k in keys.split("+") if k.strip()]
    else:
        combo = [str(k) for k in (keys or [])]
    if not combo:
        raise ValueError("Informe teclas")
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
        loc.focus(timeout=timeout)
    for k in combo:
        page.keyboard.down(k)
    for k in reversed(combo):
        page.keyboard.up(k)
    wait_settled(page)
    return {"keys": combo}


def scroll_page(
    page: Any,
    direction: str = "down",
    amount: int = 600,
    selector: Any = None,
    timeout: int = 8000,
) -> Dict[str, Any]:
    direction = (direction or "down").lower()
    delta = abs(int(amount or 600))
    if direction in ("up", "cima"):
        delta = -delta
    elif direction in ("top", "inicio"):
        delta = -10_000_000
    elif direction in ("bottom", "fim"):
        delta = 10_000_000
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Container nao encontrado")
        loc.evaluate("(el, d) => { if (d > 100000) el.scrollTop = el.scrollHeight; else if (d < -100000) el.scrollTop = 0; else el.scrollBy(0, d); }", delta)
        time.sleep(0.2)
        return {"strategy": strategy, "matches": count, "scrolled": delta}
    try:
        page.evaluate(
            "(d) => { if (d > 100000) window.scrollTo(0, document.body.scrollHeight); else if (d < -100000) window.scrollTo(0, 0); else window.scrollBy(0, d); }",
            delta,
        )
    except Exception:
        page.mouse.wheel(0, delta)
    time.sleep(0.25)
    return {"scrolled": delta, "url": getattr(page, "url", "")}


def drag_and_drop(page: Any, source: Any, target: Any, timeout: int = 8000) -> Dict[str, Any]:
    src, s_strat, s_count = _resolve_or_raise(page, source, timeout, "Origem nao encontrada")
    dst, t_strat, t_count = _resolve_or_raise(page, target, timeout, "Destino nao encontrado")
    try:
        src.scroll_into_view_if_needed(timeout=timeout)
        dst.scroll_into_view_if_needed(timeout=timeout)
    except Exception:
        pass
    try:
        src.drag_to(dst, timeout=timeout)
    except Exception:
        sb = src.bounding_box()
        db = dst.bounding_box()
        if not sb or not db:
            raise
        page.mouse.move(sb["x"] + sb["width"] / 2, sb["y"] + sb["height"] / 2)
        page.mouse.down()
        page.mouse.move(db["x"] + db["width"] / 2, db["y"] + db["height"] / 2, steps=12)
        page.mouse.up()
    wait_settled(page)
    return {"source": s_strat, "target": t_strat, "source_matches": s_count, "target_matches": t_count, "dropped": True}


def upload_file(page: Any, selector: Any, file_path: str, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Campo de upload nao encontrado")
    try:
        tag = str(loc.evaluate("el => (el.tagName || '').toUpperCase()"))
        itype = str(loc.evaluate("el => (el.type || '').toLowerCase()"))
    except Exception:
        tag, itype = "", ""
    if tag == "INPUT" and itype == "file":
        loc.set_input_files(str(file_path), timeout=timeout)
        return {"strategy": strategy, "matches": count, "uploaded": True, "mode": "input"}
    # Botao que abre file chooser
    with page.expect_file_chooser(timeout=timeout) as fc_info:
        loc.click(timeout=timeout)
    fc = fc_info.value
    fc.set_files(str(file_path))
    wait_settled(page)
    return {"strategy": strategy, "matches": count, "uploaded": True, "mode": "filechooser"}


def wait_for(
    page: Any,
    *,
    selector: Any = None,
    text: Optional[str] = None,
    url_contains: Optional[str] = None,
    timeout: int = 8000,
    state: str = "visible",
) -> Dict[str, Any]:
    result: Dict[str, Any] = {"ok": True}
    if selector:
        loc, strategy, count = resolve_locator(page, selector, timeout)
        if not count:
            raise LookupError(f"Elemento nao encontrado: {selector}")
        loc.wait_for(state=state, timeout=timeout)
        result["selector"] = strategy
    if text:
        page.get_by_text(str(text), exact=False).first.wait_for(state="visible", timeout=timeout)
        result["text"] = text
    if url_contains:
        page.wait_for_url(f"**/*{url_contains}*", timeout=timeout)
        result["url"] = page.url
    if not selector and not text and not url_contains:
        time.sleep(min(timeout, 1000) / 1000.0)
    return result


def extract_table(page: Any, selector: Any = None, timeout: int = 8000) -> Dict[str, Any]:
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Tabela nao encontrada")
    else:
        loc = page.locator("table").first
        strategy = "first_table"
        count = page.locator("table").count()
        if not count:
            raise LookupError("Nenhuma tabela encontrada")
    data = loc.evaluate(
        """(table) => {
            const headers = [];
            const ths = table.querySelectorAll('thead th, thead td, tr:first-child th');
            ths.forEach(th => headers.push((th.innerText || th.textContent || '').trim()));
            const rows = [];
            const trs = table.querySelectorAll('tbody tr');
            const source = trs.length ? trs : table.querySelectorAll('tr');
            source.forEach(tr => {
                if (tr.querySelector('th') && !tr.querySelector('td')) return;
                const cells = [];
                tr.querySelectorAll('td, th').forEach(td => cells.push((td.innerText || td.textContent || '').trim()));
                if (cells.length) rows.push(cells);
            });
            return { headers, rows };
        }"""
    )
    return {
        "strategy": strategy,
        "matches": count,
        "headers": data.get("headers") or [],
        "rows": data.get("rows") or [],
        "count": len(data.get("rows") or []),
    }


def extract_text(page: Any, selector: Any = None, timeout: int = 8000, max_chars: int = 20000) -> Dict[str, Any]:
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
        text = loc.inner_text(timeout=timeout) or ""
        return {"strategy": strategy, "matches": count, "text": text[:max_chars], "length": len(text)}
    try:
        text = page.locator("body").inner_text(timeout=timeout) or ""
    except Exception:
        text = ""
    return {"strategy": "body", "text": text[:max_chars], "length": len(text), "url": getattr(page, "url", "")}


def extract_attributes(page: Any, selector: Any, attrs: Optional[List[str]] = None, timeout: int = 8000) -> Dict[str, Any]:
    loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
    names = attrs or ["id", "name", "class", "href", "src", "value", "type", "aria-label", "aria-checked", "aria-expanded", "data-testid"]
    data = loc.evaluate(
        """(el, names) => {
            const out = {};
            names.forEach(n => { const v = el.getAttribute(n); if (v !== null) out[n] = v; });
            out._tag = el.tagName;
            out._text = (el.innerText || el.textContent || '').trim().slice(0, 500);
            return out;
        }""",
        names,
    )
    return {"strategy": strategy, "matches": count, "attributes": data}


def get_element_state(page: Any, selector: Any, timeout: int = 5000) -> Dict[str, Any]:
    loc, strategy, count = resolve_locator(page, selector, timeout)
    if not count:
        return {"found": False, "strategy": strategy, "matches": 0}
    data = loc.evaluate(
        """(el) => {
            const r = el.getBoundingClientRect();
            return {
                tag: el.tagName,
                type: el.type || '',
                id: el.id || '',
                name: el.getAttribute('name') || '',
                value: (el.type === 'password' ? '' : (el.value !== undefined ? String(el.value) : '')),
                text: (el.innerText || el.textContent || '').trim().slice(0, 500),
                checked: !!el.checked,
                aria_checked: el.getAttribute('aria-checked'),
                aria_expanded: el.getAttribute('aria-expanded'),
                disabled: !!el.disabled,
                readOnly: !!el.readOnly,
                visible: !!(r.width && r.height),
                bbox: {x: r.x, y: r.y, width: r.width, height: r.height},
            };
        }"""
    )
    data["found"] = True
    data["strategy"] = strategy
    data["matches"] = count
    return data


def screenshot_element(page: Any, selector: Any = None, path: Optional[str] = None, timeout: int = 8000) -> Dict[str, Any]:
    if selector:
        loc, strategy, count = _resolve_or_raise(page, selector, timeout, "Elemento nao encontrado")
        raw = loc.screenshot(path=path, timeout=timeout)
        return {"strategy": strategy, "matches": count, "path": path or "", "bytes": len(raw or b"")}
    raw = page.screenshot(path=path, timeout=timeout)
    return {"strategy": "page", "path": path or "", "bytes": len(raw or b"")}


def evaluate_safe(page: Any, script: str, arg: Any = None) -> Dict[str, Any]:
    text = str(script or "")
    if not text.strip():
        raise ValueError("Script vazio")
    low = text.lower()
    for pattern in DANGEROUS_JS_PATTERNS:
        if re.search(pattern, low):
            raise ValueError(f"Script bloqueado por seguranca (padrao proibido: {pattern})")
    if len(text) > 4000:
        raise ValueError("Script muito longo (max 4000 caracteres)")
    result = page.evaluate(text, arg) if arg is not None else page.evaluate(text)
    return {"evaluated": True, "result": result}
