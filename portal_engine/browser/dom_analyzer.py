"""Extracao estruturada do DOM: textos, links, botoes, inputs, formularios, tabelas, dialogs e dicas de API."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Dict, List

EXTRACT_JS = r"""
() => {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const isVisible = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const st = window.getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && st.opacity !== '0';
  };
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const cssEsc = (s) => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
  const cssPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) return '#' + cssEsc(el.id);
    const tid = el.getAttribute('data-testid');
    if (tid) return '[data-testid="' + esc(tid) + '"]';
    const tag = el.tagName.toLowerCase();
    const nameAttr = el.getAttribute('name');
    if (nameAttr && ['input','select','textarea','form','button'].includes(tag)) {
      return tag + '[name="' + esc(nameAttr) + '"]';
    }
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let tagName = cur.tagName.toLowerCase();
      let idx = 1;
      let sib = cur;
      while ((sib = sib.previousElementSibling)) {
        if (sib.tagName === cur.tagName) idx++;
      }
      parts.unshift(tagName + ':nth-of-type(' + idx + ')');
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };
  const selectorObj = (el, kind) => {
    const tag = el.tagName.toLowerCase();
    const roleAttr = el.getAttribute('role') || '';
    const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    let text = clean(el.innerText || '');
    if (!text && ['input','button'].includes(tag)) text = clean(el.value || '');
    if (!text) text = aria;
    let role = roleAttr;
    if (!role) {
      if (tag === 'a') role = 'link';
      else if (tag === 'button') role = 'button';
      else if (tag === 'select') role = 'combobox';
      else if (tag === 'textarea') role = 'textbox';
      else if (tag === 'form') role = 'form';
      else if (tag === 'input') {
        const t = (el.getAttribute('type') || 'text').toLowerCase();
        if (t === 'submit' || t === 'button' || t === 'reset') role = 'button';
        else if (t === 'search') role = 'searchbox';
        else if (t === 'checkbox') role = 'checkbox';
        else if (t === 'radio') role = 'radio';
        else role = 'textbox';
      }
    }
    const id = el.id || '';
    const testid = el.getAttribute('data-testid') || '';
    const nameAttr = el.getAttribute('name') || '';
    const placeholder = el.getAttribute('placeholder') || '';
    const name = aria || text || placeholder || nameAttr || id || '';
    const css = cssPath(el);
    const alternatives = [];
    if (id) alternatives.push('#' + cssEsc(id));
    if (testid) alternatives.push('[data-testid="' + esc(testid) + '"]');
    if (nameAttr) alternatives.push(tag + '[name="' + esc(nameAttr) + '"]');
    if (aria) alternatives.push(tag + '[aria-label="' + esc(aria) + '"]');
    if (css) alternatives.push(css);
    let primary = css || tag;
    if (role && name && name.length <= 90 && !['textbox','searchbox'].includes(role)) {
      primary = 'role=' + role + '[name="' + esc(name) + '"]';
    }
    return {
      role, name, text, id, testid, name_attr: nameAttr, placeholder, css, primary,
      alternatives: Array.from(new Set(alternatives)), tag, kind,
      type: (el.getAttribute('type') || '').toLowerCase(),
    };
  };
  const labelFor = (el) => {
    const aria = clean(el.getAttribute('aria-label') || '');
    if (aria) return aria;
    const id = el.id;
    if (id) {
      const lab = document.querySelector('label[for="' + cssEsc(id) + '"]');
      if (lab) return clean(lab.innerText);
    }
    const parentLabel = el.closest('label');
    if (parentLabel) return clean(parentLabel.innerText);
    return clean(el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || '');
  };

  const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
    .filter(isVisible).slice(0, 80)
    .map((el) => ({ tag: el.tagName.toLowerCase(), text: clean(el.innerText).slice(0, 240) }))
    .filter((h) => h.text);

  const links = [];
  const seenLinks = new Set();
  for (const el of Array.from(document.querySelectorAll('a[href]'))) {
    if (!isVisible(el)) continue;
    const href = el.href || '';
    if (!href || href.startsWith('javascript:')) continue;
    const text = clean(el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '');
    const key = href + '|' + text;
    if (seenLinks.has(key)) continue;
    seenLinks.add(key);
    links.push({ text: text.slice(0, 160), href, selector: selectorObj(el, 'link') });
    if (links.length >= 300) break;
  }

  const buttons = [];
  const seenButtons = new Set();
  const btnEls = document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"], input[type="reset"], a.btn, a[role="button"]');
  for (const el of Array.from(btnEls)) {
    if (!isVisible(el)) continue;
    const sel = selectorObj(el, 'button');
    const key = sel.name + '|' + sel.css;
    if (seenButtons.has(key)) continue;
    seenButtons.add(key);
    buttons.push({
      text: clean(el.innerText || el.value || sel.name).slice(0, 160),
      type: sel.type || 'button',
      disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
      selector: sel,
    });
    if (buttons.length >= 200) break;
  }

  const inputs = [];
  const inputEls = document.querySelectorAll('input, select, textarea');
  for (const el of Array.from(inputEls)) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || (tag === 'select' ? 'select' : tag === 'textarea' ? 'textarea' : 'text')).toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image', 'file'].includes(type)) {
      if (!(type === 'file')) continue;
    }
    const sel = selectorObj(el, tag === 'select' ? 'select' : 'input');
    const label = labelFor(el);
    const item = {
      tag, type, name: label || sel.name, label, placeholder: sel.placeholder,
      required: !!el.required || el.getAttribute('aria-required') === 'true',
      disabled: !!el.disabled,
      options: tag === 'select' ? Array.from(el.options).slice(0, 60).map((o) => ({ value: o.value, text: clean(o.textContent) })) : [],
      selector: sel,
    };
    inputs.push(item);
    if (inputs.length >= 200) break;
  }

  const forms = [];
  for (const form of Array.from(document.querySelectorAll('form'))) {
    if (!isVisible(form)) continue;
    const sel = selectorObj(form, 'form');
    const fields = Array.from(form.querySelectorAll('input, select, textarea')).filter((el) => {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      return !['hidden', 'submit', 'button', 'reset', 'image'].includes(t);
    }).map((el) => {
      const s = selectorObj(el, el.tagName.toLowerCase() === 'select' ? 'select' : 'input');
      const t = (el.getAttribute('type') || el.tagName.toLowerCase()).toLowerCase();
      return { name: labelFor(el) || s.name, label: labelFor(el), type: t, required: !!el.required, selector: s };
    });
    const submit = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
    forms.push({
      action: form.getAttribute('action') || form.action || '',
      method: (form.getAttribute('method') || 'get').toLowerCase(),
      name: form.getAttribute('name') || form.id || clean(form.getAttribute('aria-label') || '') || 'form',
      fields, submit_text: submit ? clean(submit.innerText || submit.value || '') : '',
      submit_selector: submit ? selectorObj(submit, 'button') : null,
      selector: sel,
    });
    if (forms.length >= 40) break;
  }

  const tables = [];
  for (const table of Array.from(document.querySelectorAll('table'))) {
    if (!isVisible(table)) continue;
    const headers = Array.from(table.querySelectorAll('thead th, tr th')).slice(0, 24).map((th) => clean(th.innerText));
    const rows = [];
    for (const tr of Array.from(table.querySelectorAll('tbody tr, tr')).slice(0, 60)) {
      if (tr.querySelector('th') && tr.querySelectorAll('td').length === 0) continue;
      const cells = Array.from(tr.querySelectorAll('td, th')).slice(0, 24).map((td) => clean(td.innerText).slice(0, 200));
      if (cells.length) rows.push(cells);
    }
    const caption = table.querySelector('caption');
    tables.push({
      caption: caption ? clean(caption.innerText) : '',
      headers, rows: rows.slice(0, 50), selector: selectorObj(table, 'table'),
    });
    if (tables.length >= 20) break;
  }

  const navs = [];
  for (const nav of Array.from(document.querySelectorAll('nav, [role="navigation"], header nav'))) {
    if (!isVisible(nav)) continue;
    const items = Array.from(nav.querySelectorAll('a[href], button')).filter(isVisible).slice(0, 60).map((el) => ({
      text: clean(el.innerText || el.getAttribute('aria-label') || '').slice(0, 120),
      href: el.href || '',
      selector: selectorObj(el, el.tagName.toLowerCase() === 'a' ? 'link' : 'button'),
    }));
    if (items.length) navs.push({ selector: selectorObj(nav, 'nav'), items });
    if (navs.length >= 10) break;
  }

  const dialogs = [];
  for (const dlg of Array.from(document.querySelectorAll('[role="dialog"], dialog, .modal, .modal-dialog'))) {
    if (!isVisible(dlg)) continue;
    dialogs.push({ text: clean(dlg.innerText).slice(0, 1200), selector: selectorObj(dlg, 'dialog') });
    if (dialogs.length >= 10) break;
  }

  const apiHints = [];
  const seenApi = new Set();
  try {
    for (const entry of performance.getEntriesByType('resource')) {
      const name = entry.name || '';
      if (/(\/api\/|\/graphql|\.json($|\?)|\/rest\/|\/v\d+\/)/i.test(name) && !seenApi.has(name)) {
        seenApi.add(name);
        apiHints.push({ url: name, type: entry.initiatorType || 'resource' });
        if (apiHints.length >= 60) break;
      }
    }
  } catch (e) {}

  const metaDesc = document.querySelector('meta[name="description"]');
  const bodyText = clean(document.body ? document.body.innerText : '').slice(0, 20000);
  return {
    url: location.href,
    title: clean(document.title || ''),
    lang: document.documentElement.getAttribute('lang') || '',
    description: metaDesc ? clean(metaDesc.getAttribute('content') || '') : '',
    text: bodyText,
    headings, links, buttons, inputs, forms, tables, navs, dialogs, api_hints: apiHints,
  };
}
"""


def content_hash(data: Dict[str, Any]) -> str:
    payload = {
        "url": data.get("url"),
        "title": data.get("title"),
        "text": data.get("text"),
        "headings": data.get("headings"),
        "links": [l.get("href") for l in (data.get("links") or [])],
        "buttons": [b.get("text") for b in (data.get("buttons") or [])],
        "forms": [(f.get("action"), [x.get("name") for x in (f.get("fields") or [])]) for f in (data.get("forms") or [])],
        "tables": data.get("tables"),
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def analyze_page(page: Any) -> Dict[str, Any]:
    data = page.evaluate(EXTRACT_JS)
    if not isinstance(data, dict):
        data = {}
    data.setdefault("url", getattr(page, "url", ""))
    data.setdefault("title", "")
    data.setdefault("text", "")
    for key in ("headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints"):
        if not isinstance(data.get(key), list):
            data[key] = []
    data["content_hash"] = content_hash(data)
    return data
