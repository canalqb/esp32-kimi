"""Extracao universal de elementos do DOM (documento, Shadow DOM aberto e iframes).

Mantem as chaves legadas (headings, links, buttons, inputs, forms, tables, navs,
dialogs, api_hints) e adiciona o catalogo universal `elements` com todos os
tipos de controles/interacoes, seletores robustos, caminhos de shadow/frame,
estado, atributos aria/data, bounding box e metadados de validacao.
"""
from __future__ import annotations

import hashlib
import json
from typing import Any, Dict, List

EXTRACT_JS = r"""
() => {
  const MAX_ELEMENTS = 6000;
  const MAX_PER_KIND = 2500;
  const MAX_TEXT = 30000;
  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const trunc = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n) : s; };
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const cssEsc = (s) => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
  const hash32 = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const rootOf = (el) => { try { return el.getRootNode ? el.getRootNode() : document; } catch (e) { return document; } };
  const isShadowRoot = (r) => !!(r && r.nodeType === 11 && r.host);
  const isVisible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.hidden) return false;
      if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      const st = window.getComputedStyle(el);
      if (!st) return false;
      if (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse' || st.opacity === '0') return false;
      return true;
    } catch (e) { return false; }
  };
  const cssPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const root = rootOf(el);
    const doc = (root && root.nodeType === 9) ? root : (root.ownerDocument || document);
    const scope = (root && root.querySelectorAll) ? root : doc;
    const q = (sel) => { try { return Array.from(scope.querySelectorAll(sel)); } catch (e) { return []; } };
    if (el.id) {
      const sel = '#' + cssEsc(el.id);
      const m = q(sel);
      if (m.length === 1 && m[0] === el) return sel;
    }
    const tid = el.getAttribute('data-testid');
    if (tid) {
      const sel = '[data-testid="' + esc(tid) + '"]';
      const m = q(sel);
      if (m.length === 1 && m[0] === el) return sel;
    }
    const tag = el.tagName.toLowerCase();
    const nameAttr = el.getAttribute('name');
    if (nameAttr && ['input', 'select', 'textarea', 'form', 'button'].includes(tag)) {
      const sel = tag + '[name="' + esc(nameAttr) + '"]';
      const m = q(sel);
      if (m.length === 1 && m[0] === el) return sel;
    }
    const parts = [];
    let cur = el;
    const stop = isShadowRoot(root) ? null : (doc.documentElement || null);
    let guard = 0;
    while (cur && cur.nodeType === 1 && cur !== stop && guard < 80) {
      guard++;
      if (cur.id) {
        const sel = '#' + cssEsc(cur.id);
        const m = q(sel);
        if (m.length === 1 && m[0] === cur) { parts.unshift(sel); break; }
      }
      let idx = 1;
      let sib = cur;
      while ((sib = sib.previousElementSibling)) {
        if (sib.tagName === cur.tagName) idx++;
      }
      parts.unshift(cur.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };
  const xpathPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    if (isShadowRoot(rootOf(el))) return '';
    const parts = [];
    let cur = el;
    let guard = 0;
    while (cur && cur.nodeType === 1 && guard < 80) {
      guard++;
      let idx = 1;
      let sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(cur.tagName.toLowerCase() + '[' + idx + ']');
      cur = cur.parentElement;
    }
    return '/' + parts.join('/');
  };
  const shadowPathOf = (el) => {
    const chain = [];
    let cur = el;
    let guard = 0;
    while (cur && guard < 20) {
      guard++;
      const root = rootOf(cur);
      if (!isShadowRoot(root)) break;
      const host = root.host;
      chain.unshift(cssPath(host));
      cur = host;
    }
    return chain;
  };
  const labelFor = (el) => {
    const aria = clean(el.getAttribute && el.getAttribute('aria-label'));
    if (aria) return trunc(aria, 160);
    const labelledby = el.getAttribute && el.getAttribute('aria-labelledby');
    if (labelledby) {
      const root = rootOf(el);
      const scope = (root && root.querySelector) ? root : document;
      const texts = labelledby.split(/\s+/).map((id) => {
        try {
          const n = scope.querySelector('#' + cssEsc(id));
          return n ? clean(n.innerText || n.textContent) : '';
        } catch (e) { return ''; }
      }).filter(Boolean);
      if (texts.length) return trunc(texts.join(' '), 160);
    }
    const id = el.id;
    if (id) {
      try {
        const root = rootOf(el);
        const scope = (root && root.querySelector) ? root : document;
        const lab = scope.querySelector('label[for="' + cssEsc(id) + '"]');
        if (lab) return trunc(lab.innerText || lab.textContent, 160);
      } catch (e) {}
    }
    try {
      const parentLabel = el.closest ? el.closest('label') : null;
      if (parentLabel) return trunc(parentLabel.innerText || parentLabel.textContent, 160);
    } catch (e) {}
    return '';
  };
  const inferRole = (el, tag, type) => {
    const explicit = clean(el.getAttribute('role')).split(/\s+/)[0];
    if (explicit) return explicit;
    if (tag === 'a') return el.hasAttribute('href') ? 'link' : '';
    if (tag === 'button') return 'button';
    if (tag === 'select') return (el.multiple || el.size > 1) ? 'listbox' : 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'form') return 'form';
    if (tag === 'table') return 'table';
    if (tag === 'dialog') return 'dialog';
    if (tag === 'nav') return 'navigation';
    if (tag === 'menu') return 'menu';
    if (tag === 'summary') return 'button';
    if (tag === 'details') return 'group';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'img') return 'img';
    if (tag === 'input') {
      if (type === 'submit' || type === 'button' || type === 'reset' || type === 'image' || type === 'file') return 'button';
      if (type === 'search') return 'searchbox';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'hidden') return '';
      return 'textbox';
    }
    if (el.isContentEditable) return 'textbox';
    return '';
  };
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'meta', 'link', 'head', 'title', 'br', 'hr', 'template', 'source', 'track', 'col', 'colgroup', 'param', 'base']);
  const ROLE_KIND = {
    button: 'button', link: 'link', checkbox: 'checkbox', radio: 'radio', switch: 'switch',
    tab: 'tab', tabpanel: 'tabpanel', menuitem: 'menuitem', menuitemcheckbox: 'menuitem',
    menuitemradio: 'menuitem', menu: 'menu', menubar: 'menu', combobox: 'combobox',
    listbox: 'listbox', option: 'option', textbox: 'input', searchbox: 'search',
    dialog: 'dialog', alertdialog: 'dialog', alert: 'alert', status: 'status',
    navigation: 'nav', form: 'form', table: 'table', grid: 'table', treegrid: 'table',
    row: 'row', gridcell: 'cell', cell: 'cell', heading: 'heading', img: 'image',
    slider: 'range', spinbutton: 'input', progressbar: 'progress', tree: 'tree',
    treeitem: 'treeitem', banner: 'landmark', contentinfo: 'landmark', main: 'landmark',
    complementary: 'landmark', region: 'landmark', search: 'landmark',
  };
  const classify = (el, tag, type) => {
    const role = clean(el.getAttribute('role')).split(/\s+/)[0].toLowerCase();
    if (el.isContentEditable && !role) return 'contenteditable';
    if (role) return ROLE_KIND[role] || 'element';
    if (tag === 'a') return (el.hasAttribute('href') || el.hasAttribute('onclick')) ? 'link' : (el.hasAttribute('tabindex') ? 'clickable' : null);
    if (tag === 'button') return 'button';
    if (tag === 'input') {
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'file') return 'file';
      if (type === 'submit' || type === 'button' || type === 'reset' || type === 'image') return 'button';
      if (type === 'range') return 'range';
      if (type === 'color') return 'color';
      if (type === 'date' || type === 'datetime-local' || type === 'month' || type === 'week' || type === 'time') return 'date';
      if (type === 'search') return 'search';
      if (type === 'hidden') return 'hidden_input';
      return 'input';
    }
    if (tag === 'select') return 'select';
    if (tag === 'textarea') return 'textarea';
    if (tag === 'form') return 'form';
    if (tag === 'table') return 'table';
    if (tag === 'dialog') return 'dialog';
    if (tag === 'iframe' || tag === 'frame') return 'iframe';
    if (tag === 'img' || tag === 'picture') return 'image';
    if (tag === 'video') return 'video';
    if (tag === 'audio') return 'audio';
    if (tag === 'canvas') return 'canvas';
    if (tag === 'svg') return 'svg';
    if (tag === 'nav') return 'nav';
    if (tag === 'header' || tag === 'footer' || tag === 'main' || tag === 'aside' || tag === 'section') return 'landmark';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'label') return 'label';
    if (tag === 'summary') return 'summary';
    if (tag === 'details') return 'details';
    if (tag === 'menu') return 'menu';
    if (tag.includes('-')) return 'custom';
    if (el.hasAttribute('onclick') || el.hasAttribute('tabindex') || el.hasAttribute('data-action') || el.hasAttribute('data-toggle') || el.hasAttribute('data-bs-toggle') || el.hasAttribute('data-testid') || el.hasAttribute('contenteditable')) return 'element';
    return null;
  };
  const collectOptions = (el, kind) => {
    const opts = [];
    if (el.tagName === 'SELECT') {
      const pushOpt = (o, group) => {
        if (opts.length >= 300) return;
        opts.push({
          value: o.value != null ? String(o.value) : '',
          text: trunc(o.textContent, 160),
          label: trunc(o.label || o.textContent, 160),
          disabled: !!o.disabled,
          selected: !!o.selected,
          group: group || '',
        });
      };
      for (const child of Array.from(el.children || [])) {
        if (child.tagName === 'OPTGROUP') {
          const g = child.getAttribute('label') || '';
          for (const o of Array.from(child.children || [])) if (o.tagName === 'OPTION') pushOpt(o, g);
        } else if (child.tagName === 'OPTION') pushOpt(child, '');
      }
    } else if (kind === 'listbox' || kind === 'combobox' || el.getAttribute('role') === 'listbox') {
      for (const o of Array.from(el.querySelectorAll('[role="option"], option')).slice(0, 300)) {
        opts.push({
          value: o.getAttribute('data-value') || o.value || '',
          text: trunc(o.innerText || o.textContent, 160),
          label: trunc(o.getAttribute('aria-label') || o.innerText || o.textContent, 160),
          disabled: o.getAttribute('aria-disabled') === 'true' || !!o.disabled,
          selected: o.getAttribute('aria-selected') === 'true' || !!o.selected,
          group: '',
        });
      }
    }
    return opts;
  };
  const safeValue = (el, tag, type, kind) => {
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (type === 'password') return '';
      const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (ac.includes('password') || ac.includes('one-time-code')) return '';
      const nm = (el.getAttribute('name') || '').toLowerCase();
      if (/(password|senha|secret|token|otp|pin|cvv|cvc|card)/.test(nm)) return '';
      if (el.type === 'checkbox' || el.type === 'radio') return !!el.checked;
      return trunc(el.value || '', 300);
    }
    if (kind === 'contenteditable') return trunc(el.innerText || el.textContent || '', 1000);
    return '';
  };
  const selectorObj = (el, kind, shadowPath, nameOverride) => {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const role = inferRole(el, tag, type);
    const label = labelFor(el);
    const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title') || '');
    const placeholder = el.getAttribute('placeholder') || '';
    const id = el.id || '';
    const testid = el.getAttribute('data-testid') || '';
    const nameAttr = el.getAttribute('name') || '';
    const href = el.href || el.getAttribute('href') || '';
    const src = el.currentSrc || el.src || el.getAttribute('src') || '';
    const alt = el.getAttribute('alt') || '';
    let text = trunc(el.innerText || el.textContent || '', 300);
    if (!text && ['input', 'button'].includes(tag)) text = trunc(el.value || '', 300);
    if (!text && tag === 'img') text = trunc(alt, 300);
    if (!text) text = trunc(aria, 300);
    let name = nameOverride || '';
    const inputLike = ['input', 'select', 'textarea', 'checkbox', 'radio', 'switch', 'combobox', 'listbox', 'contenteditable', 'search', 'range', 'color', 'date', 'file', 'hidden_input'].includes(kind);
    if (!name) {
      if (inputLike) {
        name = label || aria || placeholder || nameAttr || id || text || tag;
      } else if (kind === 'table') {
        const cap = el.querySelector ? el.querySelector('caption') : null;
        const headers = el.querySelectorAll ? Array.from(el.querySelectorAll('thead th, tr th, [role="columnheader"]')).slice(0, 3).map((x) => clean(x.innerText || x.textContent)).filter(Boolean) : [];
        name = (cap ? clean(cap.innerText || cap.textContent) : '') || ('tabela ' + headers.join(' ')).trim() || 'tabela';
      } else if (kind === 'form') {
        name = el.getAttribute('name') || el.id || clean(el.getAttribute('aria-label') || '') || 'form';
      } else {
        name = text || aria || alt || placeholder || nameAttr || id || clean(el.getAttribute('title') || '') || tag;
      }
    }
    name = trunc(name, 160);
    const css = cssPath(el);
    const xpath = (shadowPath && shadowPath.length) ? '' : xpathPath(el);
    const sp = (shadowPath && shadowPath.length) ? shadowPath.join(' >> ') : '';
    const roleSel = (role && name && name.length <= 90) ? (sp ? sp + ' >> role=' + role + '[name="' + esc(name) + '"]' : 'role=' + role + '[name="' + esc(name) + '"]') : '';
    const cssSel = sp ? sp + ' >> css=' + css : css;
    const alts = [];
    const pushAlt = (v) => { if (v && !alts.includes(v)) alts.push(v); };
    if (id) pushAlt('#' + cssEsc(id));
    if (testid) pushAlt('[data-testid="' + esc(testid) + '"]');
    if (nameAttr) pushAlt(tag + '[name="' + esc(nameAttr) + '"]');
    if (aria) pushAlt(tag + '[aria-label="' + esc(aria) + '"]');
    if (placeholder) pushAlt(tag + '[placeholder="' + esc(placeholder) + '"]');
    if (cssSel) pushAlt(cssSel);
    if (xpath) pushAlt('xpath=' + xpath);
    if (roleSel) pushAlt(roleSel);
    let primary = cssSel || tag;
    if (roleSel && !inputLike) primary = roleSel;
    else if (id) primary = '#' + cssEsc(id);
    else if (testid) primary = '[data-testid="' + esc(testid) + '"]';
    else if (nameAttr && ['input', 'select', 'textarea', 'form', 'button'].includes(tag)) primary = tag + '[name="' + esc(nameAttr) + '"]';
    else if (roleSel && inputLike && !cssSel) primary = roleSel;
    return {
      role, name, text, label, id, testid, name_attr: nameAttr, placeholder, href, src, alt,
      title: clean(el.getAttribute('title') || ''), type, tag, kind, css: cssSel, inner_css: css,
      xpath, shadow_path: shadowPath || [], role_selector: roleSel, primary, alternatives: alts.slice(0, 14),
    };
  };
  const elementInfo = (el, kind, shadowPath) => {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || '').toLowerCase();
    const sel = selectorObj(el, kind, shadowPath);
    let rect = { x: 0, y: 0, width: 0, height: 0 };
    try {
      const r = el.getBoundingClientRect();
      rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    } catch (e) {}
    const aria = {};
    const data = {};
    const events = [];
    try {
      for (const a of Array.from(el.attributes || [])) {
        if (a.name.startsWith('aria-') || a.name === 'role') aria[a.name] = trunc(a.value, 120);
        if (a.name.startsWith('data-')) data[a.name] = trunc(a.value, 120);
        const n = a.name.toLowerCase();
        if (n.startsWith('on') || ['@click', 'v-on:click', 'wire:click', 'ng-click', 'hx-get', 'hx-post'].includes(n)) events.push(n);
      }
    } catch (e) {}
    const options = collectOptions(el, kind);
    const disabled = !!el.disabled || el.getAttribute('aria-disabled') === 'true';
    const visible = isVisible(el);
    const checked = (typeof el.checked === 'boolean') ? !!el.checked : (el.getAttribute('aria-checked') === 'true');
    const selected = (typeof el.selected === 'boolean') ? !!el.selected : (el.getAttribute('aria-selected') === 'true');
    const expanded = (el.getAttribute('aria-expanded') === 'true') || !!el.open;
    const pressed = el.getAttribute('aria-pressed') === 'true';
    const required = !!el.required || el.getAttribute('aria-required') === 'true';
    const readonly = !!el.readOnly || el.getAttribute('aria-readonly') === 'true';
    const multiple = !!el.multiple || el.getAttribute('aria-multiselectable') === 'true';
    const focusable = (typeof el.tabIndex === 'number' && el.tabIndex >= 0) || ['a', 'button', 'input', 'select', 'textarea', 'summary'].includes(tag) || !!el.isContentEditable;
    const value = safeValue(el, tag, type, kind);
    let form = null;
    try { form = el.closest ? el.closest('form') : null; } catch (e) {}
    let contextText = '';
    try {
      const sec = el.closest ? el.closest('section, fieldset, article, main, [role="region"], [role="dialog"]') : null;
      if (sec && sec !== el) contextText = trunc(sec.innerText || sec.textContent || '', 160);
    } catch (e) {}
    let fields = null;
    let submitSelector = null;
    let submitText = '';
    let formAction = '';
    let formMethod = '';
    if (kind === 'form') {
      formAction = el.getAttribute('action') || el.action || '';
      formMethod = (el.getAttribute('method') || 'get').toLowerCase();
      fields = Array.from(el.querySelectorAll('input, select, textarea, [contenteditable="true"], [contenteditable=""]')).filter((x) => {
        const t = (x.getAttribute('type') || x.tagName.toLowerCase()).toLowerCase();
        return !['hidden', 'submit', 'button', 'reset', 'image'].includes(t);
      }).slice(0, 200).map((x) => {
        const s = selectorObj(x, x.tagName.toLowerCase() === 'select' ? 'select' : 'input', shadowPath, '');
        return { name: labelFor(x) || s.name, label: labelFor(x), type: (x.getAttribute('type') || x.tagName.toLowerCase()).toLowerCase(), required: !!x.required, selector: s };
      });
      const sub = el.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
      if (sub) {
        submitSelector = selectorObj(sub, 'button', shadowPath, '');
        submitText = trunc(sub.innerText || sub.value || '', 80);
      }
    }
    let tableData = null;
    if (kind === 'table') {
      const headers = Array.from(el.querySelectorAll('thead th, tr th, [role="columnheader"]')).slice(0, 50).map((th) => trunc(th.innerText || th.textContent, 120)).filter(Boolean);
      const rows = [];
      for (const tr of Array.from(el.querySelectorAll('tbody tr, tr')).slice(0, 200)) {
        if (tr.querySelector('th') && tr.querySelectorAll('td').length === 0) continue;
        const cells = Array.from(tr.querySelectorAll('td, th')).slice(0, 50).map((td) => trunc(td.innerText || td.textContent, 200));
        if (cells.length) {
          const actions = Array.from(tr.querySelectorAll('button, a, [role="button"]')).slice(0, 10).map((a) => ({
            text: trunc(a.innerText || a.value || a.getAttribute('aria-label') || '', 80),
            selector: selectorObj(a, 'button', shadowPath, ''),
          }));
          rows.push({ cells, actions });
        }
      }
      const cap = el.querySelector('caption');
      tableData = { caption: cap ? trunc(cap.innerText || cap.textContent, 160) : '', headers, rows };
    }
    let navItems = null;
    if (kind === 'nav') {
      navItems = Array.from(el.querySelectorAll('a[href], button')).filter(isVisible).slice(0, 100).map((x) => ({
        text: trunc(x.innerText || x.getAttribute('aria-label') || '', 120),
        href: x.href || '',
        selector: selectorObj(x, x.tagName.toLowerCase() === 'a' ? 'link' : 'button', shadowPath, ''),
      }));
    }
    let menuItems = null;
    if (kind === 'menu') {
      menuItems = Array.from(el.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], a, button')).slice(0, 100).map((x) => ({
        text: trunc(x.innerText || x.getAttribute('aria-label') || '', 120),
        href: x.href || '',
        selector: selectorObj(x, 'menuitem', shadowPath, ''),
      }));
    }
    const refBase = [kind, sel.name, sel.css, (shadowPath || []).join('>'), sel.xpath].join('|');
    return {
      ref: 'el_' + hash32(refBase),
      kind, tag, role: sel.role, name: sel.name, label: sel.label, text: sel.text,
      value, placeholder: sel.placeholder, type, id: sel.id, testid: sel.testid, name_attr: sel.name_attr,
      href: sel.href, src: sel.src, alt: sel.alt, title: sel.title,
      aria, data, events, options,
      checked, selected, expanded, pressed, required, readonly, multiple, disabled, visible,
      enabled: !disabled, focusable,
      bbox: rect, shadow_path: shadowPath || [], frame_path: [],
      in_form: !!form, form_id: form ? (form.id || form.getAttribute('name') || '') : '',
      context_text: contextText, scrollable: false,
      form_action: formAction, form_method: formMethod, fields, submit_selector: submitSelector, submit_text: submitText,
      table: tableData, nav_items: navItems, menu_items: menuItems,
      selector: sel,
    };
  };

  const elements = [];
  const shadowHosts = [];
  const scrollContainers = [];
  const cookiesBanners = [];
  const paginationList = [];
  const validationList = [];
  const frames = [];
  const routeHints = [];
  const alerts = [];
  const domCounts = {};
  const kindCounts = {};
  const cookieAncestors = new Set();
  let totalDom = 0;
  let truncated = false;
  let shadowText = '';

  const addElement = (info) => {
    if (elements.length >= MAX_ELEMENTS) { truncated = true; return; }
    const k = info.kind || 'element';
    kindCounts[k] = (kindCounts[k] || 0) + 1;
    if (kindCounts[k] > MAX_PER_KIND) { truncated = true; return; }
    elements.push(info);
  };

  const walk = (root, shadowPath) => {
    let all = [];
    try { all = Array.from(root.querySelectorAll('*')); } catch (e) { return; }
    if (isShadowRoot(root)) {
      try { shadowText += ' ' + (root.textContent || ''); } catch (e) {}
    }
    for (const el of all) {
      if (!el || el.nodeType !== 1) continue;
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) continue;
      totalDom++;
      domCounts[tag] = (domCounts[tag] || 0) + 1;
      if (tag === 'svg') {
        addElement(elementInfo(el, 'svg', shadowPath));
        continue;
      }
      if (tag === 'option' || tag === 'optgroup') continue;
      if (el.shadowRoot) {
        try {
          const hostCss = cssPath(el);
          const innerCount = el.shadowRoot.querySelectorAll('*').length;
          shadowHosts.push({
            tag, id: el.id || '',
            css: (shadowPath && shadowPath.length ? shadowPath.join(' >> ') + ' >> ' : '') + hostCss,
            host_css: hostCss, mode: 'open', inner_count: innerCount,
          });
          walk(el.shadowRoot, (shadowPath || []).concat([hostCss]));
        } catch (e) {}
      }
      let scrollable = false;
      try {
        if (tag !== 'body' && tag !== 'html') {
          const st = window.getComputedStyle(el);
          const oy = (st.overflowY || '') + ' ' + (st.overflow || '');
          if (/(auto|scroll)/.test(oy) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 10) {
            scrollable = true;
            const scSel = selectorObj(el, 'scroll_container', shadowPath, '');
            scrollContainers.push({
              tag, id: el.id || '', selector: scSel, scroll_height: el.scrollHeight,
              client_height: el.clientHeight, text_excerpt: trunc(el.innerText || el.textContent || '', 160),
            });
          }
        }
      } catch (e) {}
      if (tag === 'iframe' || tag === 'frame') {
        const sel = selectorObj(el, 'iframe', shadowPath, '');
        frames.push({
          tag, src: el.src || el.getAttribute('src') || '', name: el.name || el.getAttribute('name') || '',
          id: el.id || '', title: el.getAttribute('title') || '', selector: sel, visible: isVisible(el),
        });
        addElement(elementInfo(el, 'iframe', shadowPath));
        continue;
      }
      let cookieHit = false;
      try {
        const idc = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-testid') || '')).toLowerCase();
        if (/(cookie|consent|lgpd|privacidade)/.test(idc) && isVisible(el) && ['div', 'section', 'aside', 'dialog', 'footer'].includes(tag)) {
          let ancestorHit = false;
          let p = el.parentElement;
          while (p) { if (cookieAncestors.has(p)) { ancestorHit = true; break; } p = p.parentElement; }
          if (!ancestorHit) {
            cookieAncestors.add(el);
            cookieHit = true;
            const sel = selectorObj(el, 'cookies_banner', shadowPath, '');
            const btns = Array.from(el.querySelectorAll('button, a, [role="button"]')).slice(0, 10).map((b) => ({
              text: trunc(b.innerText || b.value || b.getAttribute('aria-label') || '', 80),
              selector: selectorObj(b, 'button', shadowPath, ''),
            }));
            cookiesBanners.push({ text: trunc(el.innerText || el.textContent || '', 800), selector: sel, buttons: btns });
          }
        }
      } catch (e) {}
      let paginationHit = false;
      try {
        const idc = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
        if (/(pagination|paginacao|pager|page-nav|paging)/.test(idc) && ['nav', 'ul', 'div', 'ol', 'section'].includes(tag)) {
          const items = Array.from(el.querySelectorAll('a, button, [role="button"], li')).slice(0, 40).map((x) => ({
            text: trunc(x.innerText || x.getAttribute('aria-label') || '', 60),
            href: x.href || '',
            current: x.getAttribute('aria-current') === 'page' || /active|current/i.test(String(x.className || '')),
            selector: selectorObj(x, 'link', shadowPath, ''),
          })).filter((x) => x.text || x.href);
          if (items.length >= 2) {
            paginationHit = true;
            paginationList.push({ selector: selectorObj(el, 'pagination', shadowPath, ''), items });
          }
        }
      } catch (e) {}
      const type = (el.getAttribute('type') || '').toLowerCase();
      let kind = classify(el, tag, type);
      if (!kind && scrollable) kind = 'scroll_container';
      if (!kind && cookieHit) kind = 'cookies_banner';
      if (!kind && paginationHit) kind = 'pagination';
      try {
        if (el.getAttribute('aria-invalid') === 'true' || (/\b(error|invalid|erro|obrigatorio|required)\b/i.test(String(el.className || '')) && ['span', 'div', 'p', 'small', 'label'].includes(tag) && isVisible(el) && (el.innerText || '').length < 300)) {
          validationList.push({ kind: 'error', message: trunc(el.innerText || el.textContent || '', 240), selector: selectorObj(el, 'validation', shadowPath, '') });
        }
      } catch (e) {}
      try {
        for (const attr of ['data-route', 'data-href', 'data-to', 'data-url', 'data-link']) {
          const v = el.getAttribute(attr);
          if (v) routeHints.push({ url: v, text: trunc(el.innerText || el.getAttribute('aria-label') || '', 80), selector: selectorObj(el, 'link', shadowPath, '') });
        }
        if (tag === 'a') {
          const h = el.getAttribute('href') || '';
          if (h.startsWith('#/') || h.startsWith('#!')) routeHints.push({ url: h, text: trunc(el.innerText || '', 80), selector: selectorObj(el, 'link', shadowPath, '') });
        }
      } catch (e) {}
      if (!kind) continue;
      const info = elementInfo(el, kind, shadowPath);
      if (scrollable) info.scrollable = true;
      if (tag === 'input' || tag === 'select' || tag === 'textarea') {
        try {
          if (info.required || el.getAttribute('aria-invalid') === 'true' || el.getAttribute('pattern') || el.getAttribute('min') || el.getAttribute('max') || el.getAttribute('minlength') || el.getAttribute('maxlength')) {
            validationList.push({
              kind: 'field', field: info.name, required: info.required,
              pattern: el.getAttribute('pattern') || '', min: el.getAttribute('min') || '',
              max: el.getAttribute('max') || '', minlength: el.getAttribute('minlength') || '',
              maxlength: el.getAttribute('maxlength') || '', invalid: el.getAttribute('aria-invalid') === 'true',
              message: trunc(el.validationMessage || '', 200), selector: info.selector,
            });
          }
        } catch (e) {}
      }
      if (kind === 'alert' || kind === 'status' || el.getAttribute('role') === 'alert' || el.getAttribute('aria-live')) {
        alerts.push({ role: info.role || 'alert', text: trunc(el.innerText || el.textContent || '', 400), selector: info.selector });
      }
      addElement(info);
    }
  };
  walk(document, []);

  const headings = [];
  const links = [];
  const buttons = [];
  const inputs = [];
  const forms = [];
  const tables = [];
  const navs = [];
  const dialogs = [];
  const tabs = [];
  const menus = [];
  const media = [];
  const customElements = [];
  const landmarks = [];
  const seenLinks = new Set();
  const seenButtons = new Set();
  const seenInputs = new Set();
  const seenForms = new Set();
  const seenTables = new Set();
  const seenNavs = new Set();
  const seenDialogs = new Set();

  for (const el of elements) {
    const sel = el.selector || {};
    if (el.kind === 'heading' && el.visible && el.text) {
      if (headings.length < 300) headings.push({ tag: el.tag, text: trunc(el.text, 240), selector: sel });
    } else if (el.kind === 'link' && el.visible && el.href) {
      const key = el.href + '|' + (el.text || el.name);
      if (!seenLinks.has(key) && links.length < 1500) {
        seenLinks.add(key);
        links.push({ text: trunc(el.text || el.name, 160), href: el.href, selector: sel });
      }
    } else if (el.kind === 'button' && el.visible) {
      const key = (el.name || el.text) + '|' + (sel.css || sel.primary || '');
      if (!seenButtons.has(key) && buttons.length < 1000) {
        seenButtons.add(key);
        buttons.push({ text: trunc(el.text || el.name, 160), type: el.type || 'button', disabled: !!el.disabled, selector: sel });
      }
    } else if (['input', 'select', 'textarea', 'checkbox', 'radio', 'switch', 'search', 'range', 'color', 'date', 'file', 'hidden_input'].includes(el.kind) && el.visible) {
      if (['hidden_input'].includes(el.kind)) continue;
      if (el.tag === 'input' && ['hidden', 'submit', 'button', 'reset', 'image'].includes(el.type)) continue;
      if (!['input', 'select', 'textarea'].includes(el.tag)) continue;
      const key = (el.name || el.label || '') + '|' + (sel.css || sel.primary || '');
      if (!seenInputs.has(key) && inputs.length < 800) {
        seenInputs.add(key);
        inputs.push({
          tag: el.tag, type: el.type || (el.tag === 'select' ? 'select' : el.tag === 'textarea' ? 'textarea' : 'text'),
          name: el.label || el.name, label: el.label, placeholder: el.placeholder,
          required: !!el.required, disabled: !!el.disabled, checked: !!el.checked,
          options: el.options || [], selector: sel,
        });
      }
    } else if (el.kind === 'form' && el.visible) {
      const key = (el.name || 'form') + '|' + (sel.css || sel.primary || '');
      if (!seenForms.has(key) && forms.length < 100) {
        seenForms.add(key);
        forms.push({
          action: el.form_action || '', method: el.form_method || 'get', name: el.name || 'form',
          fields: el.fields || [], submit_text: el.submit_text || '',
          submit_selector: el.submit_selector || null, selector: sel,
        });
      }
    } else if (el.kind === 'table' && el.visible && el.table) {
      const key = (el.name || 'tabela') + '|' + (sel.css || sel.primary || '');
      if (!seenTables.has(key) && tables.length < 100) {
        seenTables.add(key);
        tables.push({
          caption: el.table.caption || '', headers: el.table.headers || [],
          rows: (el.table.rows || []).map((r) => r.cells),
          row_actions: (el.table.rows || []).map((r) => r.actions || []),
          selector: sel,
        });
      }
    } else if (el.kind === 'nav' && el.visible) {
      const key = (sel.css || sel.primary || 'nav');
      if (!seenNavs.has(key) && navs.length < 50) {
        seenNavs.add(key);
        if (el.nav_items && el.nav_items.length) navs.push({ selector: sel, items: el.nav_items });
      }
    } else if (el.kind === 'dialog' && el.visible) {
      const key = (sel.css || sel.primary || 'dialog');
      if (!seenDialogs.has(key) && dialogs.length < 50) {
        seenDialogs.add(key);
        dialogs.push({ text: trunc(el.text || el.context_text || '', 1200), selector: sel });
      }
    } else if (el.kind === 'tab') {
      if (tabs.length < 200) tabs.push({ text: trunc(el.text || el.name, 120), selected: !!el.selected, controls: (el.aria && el.aria['aria-controls']) || '', selector: sel });
    } else if (el.kind === 'menu') {
      if (menus.length < 100) menus.push({ selector: sel, items: el.menu_items || [] });
    } else if (['image', 'video', 'audio', 'canvas', 'svg'].includes(el.kind)) {
      if (media.length < 500) media.push({ kind: el.kind, tag: el.tag, src: el.src || '', alt: el.alt || '', title: el.title || '', selector: sel, visible: !!el.visible });
    } else if (el.kind === 'custom') {
      if (customElements.length < 300) customElements.push({ tag: el.tag, name: el.name, text: trunc(el.text, 160), selector: sel, visible: !!el.visible });
    } else if (el.kind === 'landmark' || el.kind === 'nav') {
      if (landmarks.length < 150) landmarks.push({ tag: el.tag, role: el.role, label: el.label || el.name, selector: sel });
    }
  }

  if (!paginationList.length) {
    const pItems = elements.filter((e) => (e.kind === 'link' || e.kind === 'button') && (/(proximo|próximo|anterior|next|prev|previous|^[0-9]+$)/i.test(e.text || e.name || '') || /(next|prev|proximo|anterior)/i.test((e.aria && (e.aria['aria-label'] || '')) || ''))).slice(0, 40);
    if (pItems.length >= 2) {
      paginationList.push({
        selector: {},
        items: pItems.map((e) => ({ text: e.text || e.name, href: e.href || '', current: false, selector: e.selector })),
      });
    }
  }

  const apiHints = [];
  const seenApi = new Set();
  try {
    for (const entry of performance.getEntriesByType('resource')) {
      const name = entry.name || '';
      if (/(\/api\/|\/graphql|\.json($|\?)|\/rest\/|\/v\d+\/)/i.test(name) && !seenApi.has(name)) {
        seenApi.add(name);
        apiHints.push({ url: name, type: entry.initiatorType || 'resource' });
        if (apiHints.length >= 200) break;
      }
    }
  } catch (e) {}

  const seenRoutes = new Set();
  const routeHintsOut = [];
  for (const r of routeHints) {
    const key = (r.url || '') + '|' + (r.text || '');
    if (!r.url || seenRoutes.has(key)) continue;
    seenRoutes.add(key);
    routeHintsOut.push(r);
    if (routeHintsOut.length >= 200) break;
  }

  const metaDesc = document.querySelector('meta[name="description"]');
  let bodyText = '';
  try { bodyText = clean(document.body ? document.body.innerText : ''); } catch (e) {}
  if (shadowText) bodyText = clean(bodyText + ' ' + shadowText);
  const text = bodyText.slice(0, MAX_TEXT);

  return {
    url: location.href,
    title: clean(document.title || ''),
    lang: document.documentElement.getAttribute('lang') || '',
    description: metaDesc ? clean(metaDesc.getAttribute('content') || '') : '',
    text,
    headings, links, buttons, inputs, forms, tables, navs, dialogs, api_hints: apiHints,
    elements,
    counts: kindCounts,
    element_counts: kindCounts,
    dom_counts: domCounts,
    total_dom_elements: totalDom,
    truncated,
    frames,
    shadow_hosts: shadowHosts,
    tabs,
    menus,
    media,
    custom_elements: customElements,
    landmarks,
    scroll_containers: scrollContainers,
    pagination: paginationList,
    validation: validationList,
    cookies_banner: cookiesBanners,
    alerts,
    route_hints: routeHintsOut,
  };
}
"""

FRAME_CSS_JS = r"""
(el) => {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const cssEsc = (s) => (window.CSS && CSS.escape) ? CSS.escape(String(s)) : String(s).replace(/[^a-zA-Z0-9_-]/g, (ch) => '\\' + ch);
  if (!el || el.nodeType !== 1) return '';
  if (el.id) return '#' + cssEsc(el.id);
  const tid = el.getAttribute('data-testid');
  if (tid) return '[data-testid="' + esc(tid) + '"]';
  const name = el.getAttribute('name');
  if (name) return el.tagName.toLowerCase() + '[name="' + esc(name) + '"]';
  const parts = [];
  let cur = el;
  while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
    let idx = 1;
    let sib = cur;
    while ((sib = sib.previousElementSibling)) {
      if (sib.tagName === cur.tagName) idx++;
    }
    parts.unshift(cur.tagName.toLowerCase() + ':nth-of-type(' + idx + ')');
    cur = cur.parentElement;
  }
  return parts.join(' > ') || 'iframe';
}
"""

LIST_KEYS = (
    "headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs",
    "api_hints", "elements", "frames", "shadow_hosts", "tabs", "menus", "media",
    "custom_elements", "landmarks", "scroll_containers", "pagination", "validation",
    "cookies_banner", "alerts", "route_hints",
)


def _finalize_element(el: Dict[str, Any], frame_path: List[str], frame_index: int) -> Dict[str, Any]:
    if not isinstance(el, dict):
        return {}
    out = dict(el)
    out["frame_path"] = list(frame_path or [])
    sel = dict(out.get("selector") or {})
    if frame_path:
        sel["frame_path"] = list(frame_path)
    out["selector"] = sel
    base = "|".join([
        "/".join(frame_path or []),
        "/".join(out.get("shadow_path") or []),
        str(out.get("kind") or ""),
        str(out.get("name") or ""),
        str(sel.get("css") or ""),
        str(sel.get("xpath") or ""),
        str(out.get("tag") or ""),
    ])
    out["ref"] = "el_" + hashlib.sha1(base.encode("utf-8")).hexdigest()[:10]
    return out


def _frame_chain(frame: Any) -> List[str]:
    chain: List[str] = []
    cur = frame
    guard = 0
    while cur is not None and guard < 10:
        guard += 1
        try:
            parent = cur.parent_frame
        except Exception:
            parent = None
        if parent is None:
            break
        css = ""
        try:
            handle = cur.frame_element()
            css = handle.evaluate(FRAME_CSS_JS) or ""
        except Exception:
            css = ""
        if not css:
            try:
                siblings = parent.child_frames
                idx = 0
                for i, f in enumerate(siblings):
                    if f == cur:
                        idx = i
                        break
                css = f"iframe >> nth={idx}"
            except Exception:
                css = "iframe"
        chain.insert(0, str(css))
        cur = parent
    return chain


def content_hash(data: Dict[str, Any]) -> str:
    elements = data.get("elements") or []
    payload = {
        "url": data.get("url"),
        "title": data.get("title"),
        "text": data.get("text"),
        "headings": data.get("headings"),
        "links": [l.get("href") for l in (data.get("links") or [])],
        "buttons": [b.get("text") for b in (data.get("buttons") or [])],
        "forms": [(f.get("action"), [x.get("name") for x in (f.get("fields") or [])]) for f in (data.get("forms") or [])],
        "tables": data.get("tables"),
        "elements": [f"{e.get('kind')}:{e.get('name')}:{e.get('ref')}" for e in elements[:2000]],
        "counts": data.get("counts") or {},
        "frames": [f.get("url") for f in (data.get("frames") or [])],
        "shadow_hosts": [s.get("css") for s in (data.get("shadow_hosts") or [])],
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _normalize_data(data: Any, page: Any) -> Dict[str, Any]:
    if not isinstance(data, dict):
        data = {}
    data.setdefault("url", getattr(page, "url", ""))
    data.setdefault("title", "")
    data.setdefault("text", "")
    for key in LIST_KEYS:
        if not isinstance(data.get(key), list):
            data[key] = []
    for key in ("counts", "element_counts", "dom_counts"):
        if not isinstance(data.get(key), dict):
            data[key] = {}
    if not isinstance(data.get("total_dom_elements"), int):
        data["total_dom_elements"] = 0
    data["truncated"] = bool(data.get("truncated"))
    return data


def analyze_page(page: Any) -> Dict[str, Any]:
    """Analisa a pagina principal e todos os frames (inclusive cross-origin)."""
    try:
        data = page.evaluate(EXTRACT_JS)
    except Exception:
        data = {}
    data = _normalize_data(data, page)
    main_url = getattr(page, "url", "") or data.get("url") or ""
    main_origin = ""
    try:
        from urllib.parse import urlparse

        parsed = urlparse(main_url)
        main_origin = f"{parsed.scheme}://{parsed.netloc}".lower()
    except Exception:
        main_origin = ""

    main_elements: List[Dict[str, Any]] = []
    for el in data.get("elements") or []:
        fin = _finalize_element(el, [], 0)
        if fin:
            main_elements.append(fin)
    data["elements"] = main_elements
    for key in ("frames", "shadow_hosts", "tabs", "menus", "media", "custom_elements", "landmarks", "scroll_containers", "pagination", "validation", "cookies_banner", "alerts", "route_hints"):
        if not isinstance(data.get(key), list):
            data[key] = []

    frame_meta: List[Dict[str, Any]] = list(data.get("frames") or [])
    try:
        frames = list(getattr(page, "frames", []) or [])
    except Exception:
        frames = []
    main_frame = None
    try:
        main_frame = page.main_frame
    except Exception:
        main_frame = None
    frame_index = 0
    for frame in frames:
        if main_frame is not None and frame == main_frame:
            continue
        frame_index += 1
        frame_path = _frame_chain(frame)
        try:
            fdata = frame.evaluate(EXTRACT_JS)
        except Exception as exc:
            frame_meta.append({
                "url": getattr(frame, "url", ""), "name": getattr(frame, "name", "") or "",
                "title": "", "frame_path": frame_path, "same_origin": False,
                "element_count": 0, "error": str(exc)[:160],
            })
            continue
        if not isinstance(fdata, dict):
            continue
        furl = str(fdata.get("url") or getattr(frame, "url", "") or "")
        try:
            from urllib.parse import urlparse

            fp = urlparse(furl)
            forigin = f"{fp.scheme}://{fp.netloc}".lower()
        except Exception:
            forigin = ""
        same_origin = bool(main_origin and forigin == main_origin)
        felements = []
        for el in fdata.get("elements") or []:
            fin = _finalize_element(el, frame_path, frame_index)
            if fin:
                felements.append(fin)
        data["elements"].extend(felements)
        frame_meta.append({
            "url": furl, "name": getattr(frame, "name", "") or "",
            "title": fdata.get("title") or "", "frame_path": frame_path,
            "same_origin": same_origin, "element_count": len(felements),
            "counts": fdata.get("counts") or {},
        })
        # merge listas legadas do frame
        for key in ("headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "tabs", "menus", "media", "custom_elements", "landmarks", "scroll_containers", "pagination", "validation", "cookies_banner", "alerts", "route_hints"):
            items = fdata.get(key)
            if isinstance(items, list) and items:
                merged = []
                for item in items:
                    if isinstance(item, dict):
                        it = dict(item)
                        if isinstance(it.get("selector"), dict):
                            s = dict(it["selector"])
                            s["frame_path"] = frame_path
                            it["selector"] = s
                        merged.append(it)
                    else:
                        merged.append(item)
                data.setdefault(key, []).extend(merged)
        for key in ("shadow_hosts", "frames"):
            items = fdata.get(key)
            if isinstance(items, list) and items:
                for item in items:
                    if isinstance(item, dict):
                        it = dict(item)
                        it["frame_path"] = frame_path
                        data.setdefault(key, []).append(it)
        # atualiza contagens
        for k, v in (fdata.get("counts") or {}).items():
            if isinstance(v, int):
                data["counts"][k] = int(data["counts"].get(k) or 0) + v
                data["element_counts"][k] = int(data["element_counts"].get(k) or 0) + v
        for k, v in (fdata.get("dom_counts") or {}).items():
            if isinstance(v, int):
                data["dom_counts"][k] = int(data["dom_counts"].get(k) or 0) + v
        data["total_dom_elements"] = int(data.get("total_dom_elements") or 0) + int(fdata.get("total_dom_elements") or 0)
        if fdata.get("truncated"):
            data["truncated"] = True
        if fdata.get("text"):
            extra = str(fdata.get("text"))
            if len(data.get("text") or "") < 30000:
                data["text"] = (str(data.get("text") or "") + "\n" + extra)[:30000]
        if fdata.get("api_hints"):
            data.setdefault("api_hints", []).extend(fdata["api_hints"])
    data["frames"] = frame_meta
    # garante campos legados presentes
    for key in ("headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints"):
        if not isinstance(data.get(key), list):
            data[key] = []
    data["content_hash"] = content_hash(data)
    return data
