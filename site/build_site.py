#!/usr/bin/env python3
"""
Gera o site institucional do CanalQb a partir de:
  site.config.json   -> variaveis (dominio, marca, contato, publisher)
  pages/*.html       -> corpo de cada pagina (sem header/footer)

Saida: site/public/
  index.html, sobre.html, privacidade.html, cookies.html, termos.html,
  disclaimer.html, contato.html, 404.html, robots.txt, sitemap.xml,
  ads.txt (so quando adsense_publisher_id estiver preenchido), assets/site.css

Regra: nunca inventar dado. Se um campo obrigatorio estiver vazio, o build
falha e lista o que falta. Use --allow-missing apenas para pre-visualizar.
"""
import json
import pathlib
import re
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent
PAGES = ROOT / "pages"
OUT = ROOT / "public"

# Paginas que entram no menu principal, na ordem.
NAV = [
    ("index.html", "Início"),
    ("sobre.html", "Sobre"),
    ("contato.html", "Contato"),
    ("privacidade.html", "Privacidade"),
    ("cookies.html", "Cookies"),
    ("termos.html", "Termos"),
    ("disclaimer.html", "Aviso legal"),
]

# Campos que precisam existir antes de publicar.
OBRIGATORIOS = ["dominio", "nome_pagina", "nome_canal", "responsavel", "email_contato", "email_privacidade"]

LAYOUT = """<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{canonical}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="author" content="{nome_pagina}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{nome_pagina}">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="{base}assets/site.css">
<link rel="icon" href="{base}assets/favicon.svg" type="image/svg+xml">
{extra_head}
{schema_head}
</head>
<body>
<a class="skip" href="#conteudo">Ir para o conteúdo</a>
<header class="site">
  <div class="wrap">
    <div class="bar">
      <a class="brand" href="{base}index.html">
        <span class="logo" aria-hidden="true">Qb</span>
        <span><b>{nome_pagina}</b><span>{nicho_curto}</span></span>
      </a>
      <nav class="main" aria-label="Menu principal">
{nav}
      </nav>
    </div>
  </div>
</header>
<main id="conteudo">
  <div class="wrap">
    <article>
      <section>
{body}
      </section>
    </article>
  </div>
</main>
<footer class="site">
  <div class="wrap">
    <div class="cols">
      <div>
        <h2>Site</h2>
        <a href="{base}index.html">Início</a>
        <a href="{base}sobre.html">Sobre</a>
        <a href="{base}contato.html">Contato</a>
      </div>
      <div>
        <h2>Legal</h2>
        <a href="{base}privacidade.html">Política de Privacidade</a>
        <a href="{base}cookies.html">Política de Cookies</a>
        <a href="{base}termos.html">Termos de Uso</a>
        <a href="{base}disclaimer.html">Aviso legal</a>
        <a href="{base}lgpd-encarregado.html">LGPD e Encarregado (DPO)</a>
      </div>
      <div>
        <h2>Compliance 2026</h2>
        <a href="{base}protecao-menores.html">Proteção de Menores (Lei 15.211/2025 &amp; COPPA)</a>
        <a href="{base}dsa-conformidade.html">Conformidade DSA (União Europeia)</a>
        <a href="{base}anti-spam.html">Política Anti-Spam</a>
        <a href="{base}moderacao-conteudo.html">Moderação e Denúncias</a>
        <a href="{base}politica-anuncios.html">Transparência de Anúncios</a>
        <a href="{base}transparencia-ia.html">Transparência de IA</a>
        <a href="{base}seguranca-dados.html">Segurança da Informação</a>
        <a href="{base}direitos-autorais-dmca.html">Direitos Autorais e DMCA</a>
        <a href="{base}acessibilidade.html">Declaração de Acessibilidade</a>
      </div>
      <div>
        <h2>Redes</h2>
        <a href="{url_youtube}" target="_blank" rel="noopener noreferrer">YouTube</a>
        <a href="{social_instagram}" target="_blank" rel="noopener noreferrer">Instagram</a>
        <a href="{social_twitter}" target="_blank" rel="noopener noreferrer">X / Twitter</a>
        <a href="{social_telegram}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a href="{social_tiktok}" target="_blank" rel="noopener noreferrer">TikTok</a>
      </div>
      <div>
        <h2>Transparência</h2>
        <a href="https://iapp.org/resources/global-privacy-directory" target="_blank" rel="noopener noreferrer">Diretório global de privacidade (IAPP)</a>
        <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer">Preferências de anúncios do Google</a>
        <a href="https://optout.aboutads.info/" target="_blank" rel="noopener noreferrer">Desativar anúncios personalizados</a>
      </div>
    </div>
    <div class="legal">
      <p>&copy; {ano_copyright} {nome_pagina}. Todo o conteúdo é original e produzido com apoio de ferramentas de IA sob revisão humana.</p>
      <p>{responsavel_linha} Contato: <a href="mailto:{email_contato}">{email_contato}</a>.</p>
      <p>Última atualização desta página: {data_vigencia}.</p>
    </div>
  </div>
</footer>
<script src="{base}assets/consent.js" defer></script>
</body>
</html>
"""


def carregar_config():
    cfg = json.loads((ROOT / "site.config.json").read_text(encoding="utf-8"))
    cfg = {k: v for k, v in cfg.items() if not k.startswith("_")}
    return cfg


def ler_pagina(arquivo):
    """Le pages/x.html. As duas primeiras linhas trazem title e description."""
    txt = (PAGES / arquivo).read_text(encoding="utf-8")
    m_title = re.search(r"<!--\s*title:\s*(.+?)\s*-->", txt)
    m_desc = re.search(r"<!--\s*description:\s*(.+?)\s*-->", txt)
    if not m_title or not m_desc:
        raise SystemExit(f"FALHOU: {arquivo} precisa de <!-- title: ... --> e <!-- description: ... -->")
    body = txt[m_title.end():]
    body = body[m_desc.start() - m_title.end():] if m_desc.start() > m_title.end() else body
    body = re.sub(r"<!--\s*description:.*?-->", "", body, count=1, flags=re.S)
    return m_title.group(1).strip(), m_desc.group(1).strip(), body.strip()


BLOGGER_CSS = """<style>
/* @CanalQb - Exclusive Design License 2026 */
.qb-page{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#16223d;line-height:1.65;max-width:760px}
.qb-page h1{font-size:26px;line-height:1.25;margin:0 0 6px;color:#0d1a2f}
.qb-page h2{font-size:18px;margin:26px 0 8px;color:#0d1a2f}
.qb-page h3{font-size:15px;margin:18px 0 6px;color:#0d1a2f}
.qb-page p,.qb-page li{font-size:15px}
.qb-page .lead{color:#5a6b8a;font-size:15px;margin:0 0 18px}
.qb-page .meta{font-size:12px;color:#5a6b8a;margin:0 0 18px}
.qb-page .crumbs{font-size:12px;color:#5a6b8a;margin:0 0 12px}
.qb-page .crumbs a{color:#1f6f4a;text-decoration:none}
.qb-page .toc{background:#fff;border:1px solid #dde5f1;border-radius:12px;padding:14px 16px;margin:14px 0 18px}
.qb-page .toc b{display:block;font-size:13px;margin-bottom:6px;color:#0d1a2f}
.qb-page .toc ol{margin:0;padding-left:20px;columns:2;column-gap:24px}
.qb-page .toc li{font-size:13px;margin:3px 0;break-inside:avoid}
.qb-page .toc a{color:#1f6f4a;text-decoration:none}
.qb-page .callout{background:#f3f7fd;border:1px solid #dde5f1;border-left:4px solid #1f6f4a;border-radius:10px;padding:12px 14px;margin:14px 0;font-size:14px}
.qb-page .tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;color:#1f6f4a;background:#e8f6ef;border:1px solid #bfe3d1;border-radius:999px;padding:2px 8px;margin-right:6px}
@media(max-width:640px){.qb-page .toc ol{columns:1}}
.qb-page .card{background:#fff;border:1px solid #dde5f1;border-radius:14px;padding:18px;margin:0 0 16px}
.qb-page .note{background:#fdf3e3;border:1px solid #f2d9a8;color:#8a5a00;border-radius:12px;padding:12px 14px;font-size:13px;margin:16px 0}
.qb-page .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin:14px 0}
.qb-page .tile{background:#fff;border:1px solid #dde5f1;border-radius:12px;padding:14px}
.qb-page .tile b{display:block;font-size:14px;margin-bottom:4px;color:#0d1a2f}
.qb-page .tile span{font-size:13px;color:#5a6b8a}
.qb-page table{width:100%;border-collapse:collapse;font-size:14px}
.qb-page .tw{overflow-x:auto;margin:12px 0}
.qb-page .tw table{margin:0;min-width:480px}
.qb-page th,.qb-page td{text-align:left;padding:9px 10px;border-bottom:1px solid #dde5f1;vertical-align:top}
.qb-page thead th{background:#f3f7fd;font-size:13px;text-transform:uppercase;letter-spacing:.3px}
.qb-page code{background:#eef3fb;border:1px solid #dde5f1;border-radius:5px;padding:1px 5px;font-size:13px;font-family:ui-monospace,Consolas,monospace;word-break:break-word}
.qb-page a{color:#1f6f4a}
</style>
"""


def melhorar_tabelas(html):
    """Envolve cada tabela em container rolavel e marca o cabecalho.
    Sem isso, tabela larga estoura a pagina no celular (overflow horizontal)."""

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


def montar_nav(atual, base):
    linhas = []
    for arq, rotulo in NAV:
        sel = ' aria-current="page"' if arq == atual else ""
        linhas.append(f'        <a href="{base}{arq}"{sel}>{rotulo}</a>')
    return "\n".join(linhas)


def main():
    allow_missing = "--allow-missing" in sys.argv
    cfg = carregar_config()

    faltando = [c for c in OBRIGATORIOS if not str(cfg.get(c, "")).strip()]
    if faltando and not allow_missing:
        print("FALHOU: preencha em site/site.config.json antes de publicar:")
        for c in faltando:
            print(f"  - {c}")
        print("\nPara apenas pre-visualizar: python build_site.py --allow-missing")
        return 1
    if faltando:
        print("AVISO: campos vazios (pre-visualizacao):", ", ".join(faltando))

    dominio = str(cfg.get("dominio", "")).rstrip("/")
    base = "/"
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "assets").mkdir(parents=True)
    shutil.copy2(ROOT / "assets" / "site.css", OUT / "assets" / "site.css")
    shutil.copy2(ROOT / "assets" / "consent.js", OUT / "assets" / "consent.js")
    shutil.copy2(ROOT / "assets" / "favicon.svg", OUT / "assets" / "favicon.svg")

    resp = str(cfg.get("responsavel", "")).strip()
    razao = str(cfg.get("razao_social", "")).strip()
    cnpj = str(cfg.get("cnpj", "")).strip()
    cidade = str(cfg.get("cidade_uf", "")).strip()
    partes = []
    if razao and razao != resp:
        partes.append(razao)
    if cnpj:
        partes.append(f"CNPJ {cnpj}")
    if cidade:
        partes.append(cidade)
    if cfg.get("pais"):
        partes.append(str(cfg["pais"]))
    responsavel_linha = ("Responsável: " + (resp or "-") + (" — " + ", ".join(partes) if partes else "") + ".") if resp else ""

    # Tokens disponiveis dentro do corpo das paginas ({{nome}}).
    tokens = dict(cfg)
    tokens["responsavel"] = resp
    tokens["razao_social"] = razao
    tokens["cnpj"] = cnpj
    tokens["cidade_uf"] = cidade
    tokens["responsavel_dados"] = (", " + ", ".join(partes)) if partes else ""
    tokens["endereco_dados"] = (" — " + ", ".join(partes)) if partes else ""
    tokens["responsavel_linha"] = responsavel_linha
    tokens["localizacao"] = " — ".join(x for x in [cidade, str(cfg.get("pais", "")).strip()] if x)

    def aplicar_tokens(texto):
        return re.sub(r"\{\{(\w+)\}\}", lambda m: str(tokens.get(m.group(1), m.group(0))), texto)

    # Scripts de terceiros ficam bloqueados (type=text/plain) ate o consentimento.
    pub = str(cfg.get("adsense_publisher_id", "")).strip()
    ga = str(cfg.get("google_analytics_id", "")).strip()
    head = []
    if cfg.get("adsense_habilitado") and pub.startswith("pub-"):
        head.append(
            '<script async type="text/plain" data-consent="ads" crossorigin="anonymous"\n'
            f'        src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-{pub}"></script>'
        )
    if ga:
        head.append(
            f'<script type="text/plain" data-consent="analytics" async src="https://www.googletagmanager.com/gtag/js?id={ga}"></script>\n'
            '<script type="text/plain" data-consent="analytics">\n'
            'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}\n'
            f"gtag('js',new Date());gtag('config','{ga}',{{anonymize_ip:true}});\n"
            '</script>'
        )
    extra_head = "\n".join(head)

    geradas = []
    for arquivo in sorted(p.name for p in PAGES.glob("*.html")):
        title, description, body = ler_pagina(arquivo)
        title = aplicar_tokens(title)
        description = aplicar_tokens(description)
        body = melhorar_tabelas(aplicar_tokens(body))
        canonical = f"{dominio}/{'' if arquivo == 'index.html' else arquivo}"
        schema_type = "PrivacyPolicy" if arquivo == "privacidade.html" else "WebPage"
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
                "url": dominio,
            },
            "publisher": {
                "@type": "Organization",
                "name": cfg.get("nome_pagina", "CanalQb"),
                "url": dominio,
            },
            "breadcrumb": {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "Início", "item": f"{dominio}/"},
                    {"@type": "ListItem", "position": 2, "name": title, "item": canonical},
                ],
            },
        }
        schema_head = '<script type="application/ld+json">\n' + json.dumps(schema, ensure_ascii=False, indent=2) + '\n</script>'
        html = LAYOUT.format(
            title=title,
            description=description,
            canonical=canonical,
            base=base,
            nav=montar_nav(arquivo, base),
            body=body,
            extra_head=extra_head,
            schema_head=schema_head,
            nome_pagina=cfg.get("nome_pagina", ""),
            nome_canal=cfg.get("nome_canal", ""),
            nicho_curto="tecnologia, automação e ferramentas práticas",
            url_youtube=cfg.get("url_youtube", ""),
            social_instagram=cfg.get("social_instagram", ""),
            social_twitter=cfg.get("social_twitter", ""),
            social_telegram=cfg.get("social_telegram", ""),
            social_tiktok=cfg.get("social_tiktok", ""),
            ano_copyright=cfg.get("ano_copyright", "2026"),
            data_vigencia=cfg.get("data_vigencia", ""),
            email_contato=cfg.get("email_contato", ""),
            responsavel_linha=responsavel_linha,
        )
        (OUT / arquivo).write_text(html, encoding="utf-8")
        geradas.append((arquivo, len(html)))
        restantes = sorted(set(re.findall(r"\{\{\w+\}\}", html)))
        if restantes:
            print(f"  AVISO {arquivo}: tokens nao resolvidos -> {', '.join(restantes)}")

    # robots.txt
    robots = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /404.html\n"
        "\n"
        "User-agent: Mediapartners-Google\n"
        "Allow: /\n"
        "\n"
        "User-agent: AdsBot-Google\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {dominio}/sitemap.xml\n"
    )
    (OUT / "robots.txt").write_text(robots, encoding="utf-8")

    # sitemap.xml
    urls = []
    for arquivo, _ in geradas:
        if arquivo == "404.html":
            continue
        loc = f"{dominio}/{'' if arquivo == 'index.html' else arquivo}"
        prio = "1.0" if arquivo == "index.html" else ("0.6" if arquivo in ("privacidade.html", "termos.html", "cookies.html", "disclaimer.html") else "0.8")
        urls.append(f"  <url><loc>{loc}</loc><lastmod>{cfg.get('data_iso', '2026-12-16')}</lastmod><priority>{prio}</priority></url>")
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls) + "\n</urlset>\n"
    )
    (OUT / "sitemap.xml").write_text(sitemap, encoding="utf-8")

    # ads.txt — so quando houver publisher id real
    pub = str(cfg.get("adsense_publisher_id", "")).strip()
    if pub and pub.startswith("pub-"):
        (OUT / "ads.txt").write_text(f"google.com, {pub}, DIRECT, f08c47fec0942fa0\n", encoding="utf-8")
        print(f"ads.txt gerado ({pub})")
    else:
        print("ads.txt NAO gerado (adsense_publisher_id vazio ou invalido)")

    for arquivo, tamanho in geradas:
        print(f"  {arquivo:20s} {tamanho:6d} bytes")
    print(f"\nOK: {len(geradas)} páginas em {OUT}")

    # ---- modo Blogger: fragmentos de corpo prontos para colar em "Paginas" ----
    if "--blogger" in sys.argv:
        frag = OUT / "blogger"
        frag.mkdir(exist_ok=True)
        redirs = []
        for arquivo in sorted(p.name for p in PAGES.glob("*.html")):
            if arquivo == "404.html":
                continue
            _, _, body = ler_pagina(arquivo)
            body = melhorar_tabelas(aplicar_tokens(body))
            # Blogger serve paginas em /p/<slug>.html
            body = re.sub(r'href="/([a-z0-9-]+\.html)"', r'href="/p/\1"', body)
            body = BLOGGER_CSS + '<div class="qb-page">' + body + "</div>"
            (frag / arquivo).write_text(body, encoding="utf-8")
            if arquivo != "index.html":
                redirs.append(f"/{arquivo}  ->  /p/{arquivo}")
        (frag / "LEIA-ME.txt").write_text(
            "Fragmentos de corpo para o Blogger (sem <head>, sem menu, sem rodape).\n"
            "Cole o conteudo de cada arquivo em Paginas > Nova pagina > modo HTML.\n"
            "Crie um redirecionamento para cada linha abaixo em\n"
            "Configuracoes > Erros e redirecionamentos > Redirecionamentos personalizados.\n\n"
            + "\n".join(redirs) + "\n",
            encoding="utf-8",
        )
        print(f"Blogger: {len(list(frag.glob('*.html')))} fragmentos em {frag}")

    if faltando:
        print("Lembrete: campos vazios impedem publicação real.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
