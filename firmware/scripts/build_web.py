"""Gera firmware/src/setup_html.h e firmware/src/agent_html.h a partir de firmware/web/*.html.
Valida: ASCII puro, ausência de )HTML" no miolo e sintaxe JS via node --check.
"""
import gzip, pathlib, re, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
SRC = ROOT / "src"

def compact_html(text: str) -> str:
    """Remove a indentacao inicial das linhas fora de <pre>/<textarea>.

    HTML/CSS/JS nao dependem dessa indentacao; o agente.html nao usa template
    literals multi-linha nem continuacao de linha com barra invertida. Isso
    reduz o tamanho embutido no firmware (flash) sem alterar o comportamento.
    """
    out = []
    in_pre = False
    for line in text.split("\n"):
        low = line.lower()
        if in_pre:
            out.append(line)
            if "</pre>" in low or "</textarea>" in low:
                in_pre = False
            continue
        if re.search(r"<pre[\s>]", low) or re.search(r"<textarea[\s>]", low):
            out.append(line)
            if "</pre>" not in low and "</textarea>" not in low:
                in_pre = True
            continue
        out.append(line.lstrip(" \t"))
    return "\n".join(out)

PAGES = [
    ("setup.html", "setup_html.h", "SETUP_HTML",
     "Pagina de GATE do Google Drive (servida em / antes do Drive conectado)."),
    ("agent.html", "agent_html.h", "AGENT_HTML",
     "Pagina do AGENTE com modal de configuracoes (menu a direita)."),
]

for html_name, hdr_name, sym, comment in PAGES:
    text = (WEB / html_name).read_text(encoding="utf-8")
    text = compact_html(text)
    # Garante ASCII puro (acentos devem ser entidades HTML ou \uXXXX no JS)
    non_ascii = [(i + 1, ch) for i, ch in enumerate(text) if ord(ch) > 127]
    if non_ascii:
        print(f"ERRO: {html_name} contem {len(non_ascii)} chars nao-ASCII (primeiro: pos {non_ascii[0]})")
        sys.exit(1)
    if ')HTML"' in text:
        print(f'ERRO: {html_name} contem )HTML" no miolo')
        sys.exit(1)
    # Extrai e valida todos os blocos <script>...</script> com node --check
    scripts = re.findall(r"<script>([\s\S]*?)</script>", text)
    if not scripts:
        print(f"ERRO: {html_name} sem tag <script>")
        sys.exit(1)
    for idx, js in enumerate(scripts):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
            tf.write(js)
            tmp_js = pathlib.Path(tf.name)
        try:
            r = subprocess.run(["node", "--check", str(tmp_js)], capture_output=True, text=True)
            if r.returncode != 0:
                print(f"ERRO JS em {html_name} (script #{idx + 1}):\n{r.stderr}")
                sys.exit(1)
        finally:
            tmp_js.unlink(missing_ok=True)
    gz = gzip.compress(text.encode("ascii"), compresslevel=9, mtime=0)
    hex_lines = []
    for i in range(0, len(gz), 20):
        chunk = gz[i:i + 20]
        hex_lines.append("  " + ",".join(f"0x{b:02x}" for b in chunk))
    arr_body = ",\n".join(hex_lines)
    header = (
        "#pragma once\n"
        "#include <Arduino.h>\n"
        "#include <stddef.h>\n"
        "#include <stdint.h>\n\n"
        f"// {comment}\n"
        f"// Gerado por firmware/scripts/build_web.py a partir de firmware/web/{html_name}.\n"
        f"// HTML compactado: {len(text)} bytes -> gzip: {len(gz)} bytes.\n"
        f"static const size_t {sym}_GZ_LEN = {len(gz)};\n"
        f"static const uint8_t {sym}_GZ[] PROGMEM = {{\n"
        f"{arr_body}\n"
        "};\n"
    )
    (SRC / hdr_name).write_text(header, encoding="utf-8", newline="\n")
    print(f"OK {hdr_name}: gzip {len(gz)} bytes (HTML {len(text)} bytes, economia {len(text) - len(gz)} bytes, JS validado)")
