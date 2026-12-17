# Site institucional CanalQb — páginas legais para AdSense

Conjunto de páginas estáticas que o Google exige (ou recomenda com força) para aprovar um site no AdSense e manter a conta em conformidade: política de privacidade, política de cookies, termos, aviso legal, sobre, contato e página 404.

## Estrutura

```
site/
├── site.config.json     ← VOCÊ preenche aqui (domínio, marca, contato, publisher)
├── build_site.py        ← gera public/ (não editar as páginas geradas)
├── assets/
│   ├── site.css         ← folha de estilo única
│   └── consent.js       ← banner de consentimento (sem dependência externa)
├── pages/               ← conteúdo de cada página (edite aqui)
│   ├── index.html
│   ├── sobre.html
│   ├── privacidade.html
│   ├── cookies.html
│   ├── termos.html
│   ├── disclaimer.html
│   ├── contato.html
│   └── 404.html
└── public/              ← SAÍDA (é o que vai para o servidor)
```

Cada arquivo em `pages/` começa com duas linhas obrigatórias:

```html
<!-- title: Título com até 60 caracteres -->
<!-- description: Descrição de 50 a 165 caracteres, falando do conteúdo -->
```

## Como gerar

```powershell
cd site
python build_site.py                 # falha se faltar campo obrigatório
python build_site.py --allow-missing # pré-visualização com campos vazios
python build_site.py --blogger       # também gera public/blogger/ (fragmentos)
```

Saída em `public/`: 8 páginas HTML, `robots.txt`, `sitemap.xml`, `assets/` e `ads.txt` (só quando houver publisher id).

## O que preencher em `site.config.json`

| Campo | Obrigatório | Para quê |
|---|---|---|
| `dominio` | sim | canonical, sitemap, links absolutos |
| `nome_pagina`, `nome_canal` | sim | marca no cabeçalho e no rodapé |
| `responsavel` | **sim** | identificação do responsável (exigência de transparência do Google) |
| `email_contato` | **sim** | contato geral e correções |
| `email_privacidade` | **sim** | LGPD/DPO |
| `razao_social`, `cnpj`, `cidade_uf`, `pais` | recomendado | qualificação do responsável |
| `adsense_publisher_id` | depois da aprovação | gera o `ads.txt` (`pub-0000000000000000`) |
| `adsense_habilitado` | depois da aprovação | injeta o script do AdSense, bloqueado até o consentimento |
| `google_analytics_id` | opcional | medição, também bloqueada até o consentimento |
| `data_vigencia`, `ano_copyright` | sim | data exibida nas páginas legais |

> Sem `responsavel`, `email_contato` e `email_privacidade` o build **falha de propósito**. Nenhum dado é inventado.

## Duas formas de publicar

### A) Hospedagem estática (recomendado para estas páginas)

Suba o conteúdo de `public/` em Cloudflare Pages, Netlify, Vercel ou GitHub Pages e aponte o domínio. Os links internos já são absolutos a partir da raiz (`/privacidade.html`), então funciona em qualquer host.

### B) Blogger com domínio próprio

Se `canalqb.com.br` está no Blogger, as páginas viram "Páginas" do blog e o endereço passa a ser `/p/arquivo.html`. Nesse caso:

1. Rode `python build_site.py --blogger`.
2. Em **Páginas → Nova página**, cole o conteúdo de `public/blogger/<pagina>.html` no modo HTML (o fragmento já vem sem `<head>`, sem menu e sem rodapé, porque o tema do Blogger fornece isso).
3. Em **Configurações → Erros e redirecionamentos → Redirecionamentos personalizados**, crie as regras listadas em `public/blogger/LEIA-ME.txt` (ex.: `/privacidade.html` → `/p/privacidade.html`).
4. O `robots.txt` e o `sitemap.xml` do Blogger são gerados por ele; não suba os arquivos estáticos nesse caso.

## O que o AdSense verifica nestas páginas

| Exigência | Onde está atendida |
|---|---|
| Política de privacidade acessível no rodapé de todas as páginas | `privacidade.html` + rodapé do layout |
| Divulgação de cookies de terceiros e do cookie DoubleClick/DART | `privacidade.html` §4 |
| Como desativar anúncios personalizados | `privacidade.html` §4 e `cookies.html` §5 |
| Consentimento antes de cookies de publicidade/medição | `assets/consent.js` + `cookies.html` |
| Identificação do responsável e contato | `sobre.html`, `contato.html`, rodapé |
| Termos de uso | `termos.html` |
| Avisos para conteúdo sensível (cripto, finanças, scripts) | `disclaimer.html` |
| Página de erro útil (sem 404 quebrado) | `404.html` |
| `ads.txt` | gerado quando `adsense_publisher_id` é preenchido |
| Favicon e `theme` visual consistentes | `assets/favicon.svg` + `assets/site.css` |

## Pendências que dependem de você

1. **Preencher `site.config.json`** — principalmente `responsavel`, `email_contato` e `email_privacidade`.
2. **CMP certificada para EEE/Reino Unido.** O banner incluído (`consent.js`) é próprio, sem dependência externa, e funciona como base. Para tráfego europeu o Google exige uma CMP certificada: ative em **AdSense → Privacidade e mensagens** e mantenha o banner local como fallback para as demais regiões.
3. **`ads.txt`** só depois de ter o `pub-…`; antes disso o arquivo não é gerado (de propósito).
4. **Conteúdo real publicado.** Páginas legais sozinhas não aprovam um site: o AdSense avalia o conteúdo. Este pacote cobre a parte institucional/legal, não os artigos.
5. **Search Console** — enviar o `sitemap.xml` depois de publicar.

## Manutenção

- Mudou texto legal? Edite `pages/*.html`, atualize `data_vigencia` no config e rode o build.
- Mudou o domínio? Só o `dominio` no config; canonical, sitemap e rodapé se ajustam.
- O validador usado no desenvolvimento checa tags balanceadas, `id` duplicado, tokens não resolvidos, links internos quebrados, `title`/`description` fora de faixa e contagem de palavras por página.
