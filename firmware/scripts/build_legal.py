#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gera firmware/src/legal_html.h com as paginas legais/institucionais
(privacidade, termos, cookies, contato, sobre, disclaimer e inicio)
servidas pelo proprio ESP32 em https://esp32.canalqb.com.br/<slug>.

As paginas sao autocontidas (CSS embutido, sem JS externo) e usam os mesmos
textos de site/pages/*.html e site/site.config.json do site institucional.
"""
import gzip
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SITE = ROOT / "site"
PAGES = SITE / "pages"
ASSETS = SITE / "assets"
OUT = ROOT / "firmware" / "src" / "legal_html.h"

BASE_URL = "https://esp32.canalqb.com.br"
APP_NAME = "IA no ESP32"

# (arquivo html, slug/rota, simbolo C, rotulo no menu)
PAGES_SPEC = [
    ("sobre.html", "sobre", "SOBRE", "Sobre"),
    ("contato.html", "contato", "CONTATO", "Contato"),
    ("privacidade.html", "privacidade", "PRIVACIDADE", "Privacidade"),
    ("cookies.html", "cookies", "COOKIES", "Cookies"),
    ("termos.html", "termos", "TERMOS", "Termos"),
    ("disclaimer.html", "disclaimer", "DISCLAIMER", "Aviso legal"),
]

NAV = [("", "Início")] + [(slug, label) for _, slug, _, label in PAGES_SPEC]


def read(path):
    return path.read_text(encoding="utf-8")


def ler_pagina(arquivo):
    txt = read(PAGES / arquivo)
    m_title = re.search(r"<!--\s*title:\s*(.+?)\s*-->", txt)
    m_desc = re.search(r"<!--\s*description:\s*(.+?)\s*-->", txt)
    if not m_title or not m_desc:
        raise SystemExit(f"FALHOU: {arquivo} precisa de <!-- title: ... --> e <!-- description: ... -->")
    body = txt[m_title.end():]
    body = body[m_desc.start() - m_title.end():] if m_desc.start() > m_title.end() else body
    body = re.sub(r"<!--\s*description:.*?-->", "", body, count=1, flags=re.S)
    return m_title.group(1).strip(), m_desc.group(1).strip(), body.strip()


def melhorar_tabelas(html):
    def fix(m):
        inner = m.group(1)
        mrow = re.search(r"<tr>.*?</tr>", inner, re.S)
        if not mrow or "<th" not in mrow.group(0):
            return '<div class="tw" tabindex="0" role="region" aria-label="Tabela com rolagem horizontal"><table>' + inner + "</table></div>"
        head = mrow.group(0).replace("<th>", '<th scope="col">')
        resto = inner[mrow.end():]
        return ('<div class="tw" tabindex="0" role="region" aria-label="Tabela com rolagem horizontal"><table><thead>' + head + "</thead><tbody>"
                + resto + "</tbody></table></div>")

    return re.sub(r"<table>(.*?)</table>", fix, html, flags=re.S)


def montar_nav(atual):
    linhas = []
    for slug, rotulo in NAV:
        href = "/" if slug == "" else "/" + slug
        sel = ' aria-current="page"' if slug == atual else ""
        linhas.append(f'        <a href="{href}"{sel}>{rotulo}</a>')
    return "\n".join(linhas)


def montar_layout(cfg, title, description, canonical, body, atual, css):
    resp = str(cfg.get("responsavel", "")).strip()
    razao = str(cfg.get("razao_social", "")).strip()
    cnpj = str(cfg.get("cnpj", "")).strip()
    cidade = str(cfg.get("cidade_uf", "")).strip()
    pais = str(cfg.get("pais", "")).strip()
    partes = []
    if razao and razao != resp:
        partes.append(razao)
    if cnpj:
        partes.append(f"CNPJ {cnpj}")
    if cidade:
        partes.append(cidade)
    if pais:
        partes.append(pais)
    responsavel_linha = ("Responsável: " + (resp or "-") + (" — " + ", ".join(partes) if partes else "") + ".") if resp else ""
    ano = cfg.get("ano_copyright", "2026")
    data_vig = cfg.get("data_vigencia", "")
    email = cfg.get("email_contato", "")
    schema_type = "PrivacyPolicy" if atual == "privacidade" else "WebPage"
    schema = {
        "@context": "https://schema.org",
        "@type": schema_type,
        "name": title,
        "description": description,
        "url": canonical,
        "inLanguage": "pt-BR",
        "dateModified": cfg.get("data_iso", "2026-12-23"),
        "isPartOf": {
            "@type": "WebSite",
            "name": cfg.get("nome_pagina", "CanalQb"),
            "url": cfg.get("dominio", "https://canalqb.com.br"),
        },
        "publisher": {
            "@type": "Organization",
            "name": cfg.get("nome_pagina", "CanalQb"),
            "url": cfg.get("dominio", "https://canalqb.com.br"),
        },
        "breadcrumb": {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Início", "item": BASE_URL + "/"},
                {"@type": "ListItem", "position": 2, "name": title, "item": canonical},
            ],
        },
    }
    schema_json = json.dumps(schema, ensure_ascii=False, indent=2)
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="author" content="{cfg.get('nome_pagina', 'CanalQb')}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{cfg.get('nome_pagina', 'CanalQb')}">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">
{schema_json}
</script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
{css}
.esp-tag{{display:inline-block;font-size:11px;color:#9fb0cc;margin-top:2px}}
.esp-back{{display:inline-block;margin-top:18px;font-weight:600}}
</style>
</head>
<body>
<a class="skip" href="#conteudo">Ir para o conteúdo</a>
<header class="site">
  <div class="wrap">
    <div class="bar">
      <a class="brand" href="/">
        <span class="logo" aria-hidden="true">Qb</span>
        <span><b>{cfg.get('nome_pagina', 'CanalQb')}</b><span>{APP_NAME} · assistente local no ESP32-S3</span></span>
      </a>
      <nav class="main" aria-label="Menu principal">
{montar_nav(atual)}
      </nav>
    </div>
  </div>
</header>
<main id="conteudo">
  <div class="wrap">
    <nav class="crumbs" aria-label="Trilha de navegação"><a href="/">Início</a> / <span aria-current="page">{title}</span></nav>
{body}
    <p><a class="esp-back" href="/">&larr; Voltar ao agente IA no ESP32</a></p>
  </div>
</main>
<footer class="site">
  <div class="wrap">
    <div class="cols">
      <div>
        <h2>Site</h2>
        <a href="/">Início</a>
        <a href="/sobre">Sobre</a>
        <a href="/contato">Contato</a>
      </div>
      <div>
        <h2>Legal</h2>
        <a href="/privacidade">Política de Privacidade</a>
        <a href="/cookies">Política de Cookies</a>
        <a href="/termos">Termos de Uso</a>
        <a href="/disclaimer">Aviso legal</a>
      </div>
      <div>
        <h2>Redes</h2>
        <a href="{cfg.get('url_youtube', '')}" target="_blank" rel="noopener noreferrer">YouTube</a>
        <a href="{cfg.get('social_instagram', '')}" target="_blank" rel="noopener noreferrer">Instagram</a>
        <a href="{cfg.get('social_twitter', '')}" target="_blank" rel="noopener noreferrer">X / Twitter</a>
        <a href="{cfg.get('social_telegram', '')}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a href="{cfg.get('social_tiktok', '')}" target="_blank" rel="noopener noreferrer">TikTok</a>
      </div>
      <div>
        <h2>Transparência</h2>
        <a href="https://iapp.org/resources/global-privacy-directory" target="_blank" rel="noopener noreferrer">Diretório global de privacidade (IAPP)</a>
        <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer">Preferências de anúncios do Google</a>
        <a href="https://optout.aboutads.info/" target="_blank" rel="noopener noreferrer">Desativar anúncios personalizados</a>
      </div>
    </div>
    <div class="legal">
      <p>&copy; {ano} {cfg.get('nome_pagina', 'CanalQb')} · {APP_NAME}. Todo o conteúdo é original e produzido com apoio de ferramentas de IA sob revisão humana.</p>
      <p>{responsavel_linha} Contato: <a href="mailto:{email}">{email}</a>.</p>
      <p>Última atualização desta página: {data_vig}.</p>
    </div>
  </div>
</footer>
</body>
</html>
"""


def main():
    cfg = json.loads(read(SITE / "site.config.json"))
    cfg = {k: v for k, v in cfg.items() if not k.startswith("_")}
    faltando = [c for c in ["dominio", "nome_pagina", "nome_canal", "responsavel", "email_contato", "email_privacidade"] if not str(cfg.get(c, "")).strip()]
    if faltando:
        print("FALHOU: preencha site/site.config.json:", ", ".join(faltando))
        return 1

    css = read(ASSETS / "site.css")
    resp = str(cfg.get("responsavel", "")).strip()
    razao = str(cfg.get("razao_social", "")).strip()
    cnpj = str(cfg.get("cnpj", "")).strip()
    cidade = str(cfg.get("cidade_uf", "")).strip()
    pais = str(cfg.get("pais", "")).strip()
    partes = []
    if razao and razao != resp:
        partes.append(razao)
    if cnpj:
        partes.append(f"CNPJ {cnpj}")
    if cidade:
        partes.append(cidade)
    if pais:
        partes.append(pais)
    responsavel_linha = ("Responsável: " + (resp or "-") + (" — " + ", ".join(partes) if partes else "") + ".") if resp else ""
    tokens = dict(cfg)
    tokens["responsavel"] = resp
    tokens["razao_social"] = razao
    tokens["cnpj"] = cnpj
    tokens["cidade_uf"] = cidade
    tokens["responsavel_dados"] = (", " + ", ".join(partes)) if partes else ""
    tokens["endereco_dados"] = (" — " + ", ".join(partes)) if partes else ""
    tokens["responsavel_linha"] = responsavel_linha
    tokens["localizacao"] = " — ".join(x for x in [cidade, pais] if x)

    def aplicar_tokens(texto):
        return re.sub(r"\{\{(\w+)\}\}", lambda m: str(tokens.get(m.group(1), m.group(0))), texto)

    def limpar_links(html):
        # No ESP32 as rotas sao limpas (/privacidade, /termos, ...)
        for _, slug, _, _ in PAGES_SPEC:
            if not slug:
                continue
            html = html.replace(f'href="/{slug}.html"', f'href="/{slug}"')
        html = html.replace('href="/index.html"', 'href="/"')
        return html

    arrays = []
    for arquivo, slug, sym, label in PAGES_SPEC:
        title, description, body = ler_pagina(arquivo)
        title = aplicar_tokens(title)
        description = aplicar_tokens(description)
        body = limpar_links(melhorar_tabelas(aplicar_tokens(body)))
        canonical = f"{BASE_URL}/" if slug == "" else f"{BASE_URL}/{slug}"
        html = montar_layout(cfg, title, description, canonical, body, slug, css)
        restantes = sorted(set(re.findall(r"\{\{\w+\}\}", html)))
        if restantes:
            print(f"ERRO {arquivo}: tokens nao resolvidos -> {', '.join(restantes)}")
            return 1
        raw = html.encode("utf-8")
        gz = gzip.compress(raw, compresslevel=9, mtime=0)
        hex_lines = []
        for i in range(0, len(gz), 20):
            chunk = gz[i:i + 20]
            hex_lines.append("  " + ",".join(f"0x{b:02x}" for b in chunk))
        arrays.append((sym, len(raw), len(gz), ",\n".join(hex_lines)))
        print(f"  {arquivo:18s} -> /{slug:12s} HTML {len(raw):6d} B  gzip {len(gz):5d} B")

    robots = (
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        "User-agent: Mediapartners-Google\n"
        "Allow: /\n"
        "\n"
        "User-agent: AdsBot-Google\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {BASE_URL}/sitemap.xml\n"
    )
    urls = [f'  <url><loc>{BASE_URL}/</loc><lastmod>{cfg.get("data_iso", "2026-12-23")}</lastmod><priority>1.0</priority></url>']
    for _, slug, _, _ in PAGES_SPEC:
        loc = f"{BASE_URL}/" if slug == "" else f"{BASE_URL}/{slug}"
        prio = "1.0" if slug == "" else ("0.6" if slug in ("privacidade", "termos", "cookies", "disclaimer") else "0.8")
        urls.append(f"  <url><loc>{loc}</loc><lastmod>{cfg.get('data_iso', '2026-12-23')}</lastmod><priority>{prio}</priority></url>")
    sitemap = ('<?xml version="1.0" encoding="UTF-8"?>\n'
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
               + "\n".join(urls) + "\n</urlset>\n")
    favicon = read(ASSETS / "favicon.svg").strip()

    for name, val in [("robots", robots), ("sitemap", sitemap), ("favicon", favicon)]:
        if ")LEGALDOC\"" in val:
            print(f"ERRO: {name} contem delimitador raw string")
            return 1

    out = []
    out.append("#pragma once")
    out.append("#include <Arduino.h>")
    out.append("#include <stddef.h>")
    out.append("#include <stdint.h>")
    out.append("")
    out.append("// Paginas legais/institucionais servidas pelo ESP32 (gerado por firmware/scripts/build_legal.py).")
    out.append("// Fontes: site/pages/*.html + site/site.config.json + site/assets/site.css.")
    out.append("// Nao editar manualmente: rode python firmware/scripts/build_legal.py.")
    out.append("")
    for sym, raw_len, gz_len, body in arrays:
        out.append(f"// HTML {raw_len} bytes -> gzip {gz_len} bytes")
        out.append(f"static const size_t LEGAL_{sym}_GZ_LEN = {gz_len};")
        out.append(f"static const uint8_t LEGAL_{sym}_GZ[] PROGMEM = {{")
        out.append(body)
        out.append("};")
        out.append("")
    out.append("static const char LEGAL_ROBOTS_TXT[] PROGMEM = R\"LEGALDOC(" + robots + ")LEGALDOC\";")
    out.append("")
    out.append("static const char LEGAL_SITEMAP_XML[] PROGMEM = R\"LEGALDOC(" + sitemap + ")LEGALDOC\";")
    out.append("")
    out.append("static const char LEGAL_FAVICON_SVG[] PROGMEM = R\"LEGALDOC(" + favicon + ")LEGALDOC\";")
    out.append("")
    OUT.write_text("\n".join(out), encoding="utf-8", newline="\n")
    total_gz = sum(a[2] for a in arrays)
    print(f"OK {OUT.name}: {len(arrays)} paginas, gzip total {total_gz} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
