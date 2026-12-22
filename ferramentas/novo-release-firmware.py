#!/usr/bin/env python3
"""Cria a pasta de release de um firmware em releases/vX.Y.Z/.

Uso:
  python ferramentas/novo-release-firmware.py
  python ferramentas/novo-release-firmware.py --summary "Resumo da release"
  python ferramentas/novo-release-firmware.py --notes-file caminho/notas.md

O script:
  - le a versao de firmware/platformio.ini (FW_VERSION) ou --version;
  - copia bootloader.bin, partitions.bin e firmware.bin do build do PlatformIO;
  - gera SHA256SUMS.txt, manifest.json e RELEASE_NOTES.md;
  - atualiza a tabela de releases em releases/README.md.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PIO_INI = ROOT / "firmware" / "platformio.ini"
BUILD_DIR_DEFAULT = ROOT / "firmware" / ".pio" / "build" / "esp32s3"
RELEASES_DIR = ROOT / "releases"
README_PATH = RELEASES_DIR / "README.md"

FILES = [
    ("bootloader.bin", "0x0"),
    ("partitions.bin", "0x8000"),
    ("firmware.bin", "0x10000"),
]

START_MARK = "<!-- RELEASES_TABLE_START -->"
END_MARK = "<!-- RELEASES_TABLE_END -->"

FLASH_CMD = (
    "python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub "
    "write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin"
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def read_pio_version() -> str:
    text = PIO_INI.read_text(encoding="utf-8", errors="ignore")
    m = re.search(r"FW_VERSION[^0-9]*([0-9]+\.[0-9]+\.[0-9]+)", text)
    if not m:
        raise SystemExit(f"Nao foi possivel ler FW_VERSION em {PIO_INI}")
    return m.group(1)


def git_info() -> dict:
    info = {"git_commit": "", "git_dirty": False}
    try:
        info["git_commit"] = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=str(ROOT), text=True, stderr=subprocess.DEVNULL
        ).strip()
        status = subprocess.check_output(
            ["git", "status", "--porcelain"], cwd=str(ROOT), text=True, stderr=subprocess.DEVNULL
        )
        info["git_dirty"] = bool(status.strip())
    except Exception:
        pass
    return info


def write_lf(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.replace("\r\n", "\n"), encoding="utf-8", newline="\n")


def default_notes(version: str, release_date: str, manifest: dict) -> str:
    lines = [
        f"# Firmware {version}",
        "",
        f"- Data da release: {release_date}",
        "- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)",
        "- Ambiente PlatformIO: esp32s3",
        "",
        "## Resumo",
        "",
        "TODO: descrever as mudancas desta release.",
        "",
        "## Arquivos",
        "",
        "| Arquivo | Offset | Tamanho | SHA-256 |",
        "|---|---|---|---|",
    ]
    for f in manifest["files"]:
        lines.append(f"| `{f['name']}` | `{f['offset']}` | {f['size']} B | `{f['sha256']}` |")
    lines += [
        "",
        "## Gravacao",
        "",
        "```bash",
        manifest["flash_command"],
        "```",
        "",
        "- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.",
        "- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.",
        "",
    ]
    return "\n".join(lines)


def update_readme_index() -> None:
    entries = []
    if RELEASES_DIR.exists():
        for mf in RELEASES_DIR.glob("v*/manifest.json"):
            try:
                data = json.loads(mf.read_text(encoding="utf-8"))
                ver = str(data.get("version") or mf.parent.name.lstrip("v"))
                parts = tuple(int(x) for x in ver.split("."))
                fw = next((f for f in data.get("files", []) if f.get("name") == "firmware.bin"), {})
                entries.append((parts, ver, data, fw))
            except Exception:
                continue
    entries.sort(key=lambda x: x[0], reverse=True)

    table = [
        "| Versao | Data | Firmware | Tamanho | SHA-256 (firmware.bin) | Documentacao |",
        "|---|---|---|---|---|---|",
    ]
    for _, ver, data, fw in entries:
        tag = f"v{ver}"
        size = int(fw.get("size") or 0)
        sha = str(fw.get("sha256") or "")
        date = str(data.get("release_date") or "")
        table.append(
            f"| [{tag}]({tag}/RELEASE_NOTES.md) | {date} | {ver} | {size} B | `{sha}` | "
            f"[Notas]({tag}/RELEASE_NOTES.md) - [Manifesto]({tag}/manifest.json) - [SHA256SUMS]({tag}/SHA256SUMS.txt) |"
        )
    block = "\n".join(table)

    if README_PATH.exists():
        text = README_PATH.read_text(encoding="utf-8")
    else:
        text = (
            "# Releases de Firmware\n\n"
            "Cada firmware novo e salvo em `releases/vX.Y.Z/` com binarios, checksums, manifesto e notas.\n\n"
            "## Indice de releases\n\n"
            f"{START_MARK}\n{END_MARK}\n"
        )
    if START_MARK in text and END_MARK in text:
        pre = text.split(START_MARK, 1)[0]
        post = text.split(END_MARK, 1)[1]
        text = f"{pre}{START_MARK}\n{block}\n{END_MARK}{post}"
    else:
        text = text.rstrip() + f"\n\n## Indice de releases\n\n{START_MARK}\n{block}\n{END_MARK}\n"
    write_lf(README_PATH, text)


def main() -> int:
    parser = argparse.ArgumentParser(description="Cria release de firmware em releases/vX.Y.Z/")
    parser.add_argument("--version", help="Versao X.Y.Z (padrao: FW_VERSION do platformio.ini)")
    parser.add_argument("--build-dir", default=str(BUILD_DIR_DEFAULT), help="Pasta do build do PlatformIO")
    parser.add_argument("--notes-file", help="Arquivo com as notas da release (Markdown)")
    parser.add_argument("--summary", help="Resumo curto para gerar RELEASE_NOTES.md automaticamente")
    parser.add_argument("--date", default=dt.date.today().isoformat(), help="Data da release (YYYY-MM-DD)")
    parser.add_argument("--force", action="store_true", help="Sobrescreve uma release existente")
    parser.add_argument("--skip-version-check", action="store_true", help="Nao exige --version igual ao platformio.ini")
    parser.add_argument("--no-index", action="store_true", help="Nao atualiza releases/README.md")
    args = parser.parse_args()

    pio_ver = read_pio_version()
    version = args.version or pio_ver
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise SystemExit(f"Versao invalida: {version!r} (use X.Y.Z)")
    if not args.skip_version_check and version != pio_ver:
        raise SystemExit(
            f"Versao {version} difere de FW_VERSION no platformio.ini ({pio_ver}). "
            "Atualize o platformio.ini ou use --skip-version-check."
        )

    build_dir = Path(args.build_dir)
    if not build_dir.is_absolute():
        build_dir = ROOT / build_dir
    missing = [name for name, _ in FILES if not (build_dir / name).is_file()]
    if missing:
        raise SystemExit(f"Arquivos ausentes em {build_dir}: {', '.join(missing)}. Rode o build do PlatformIO antes.")

    rel_dir = RELEASES_DIR / f"v{version}"
    if rel_dir.exists() and not args.force:
        raise SystemExit(f"Release ja existe: {rel_dir}. Use --force para sobrescrever.")
    rel_dir.mkdir(parents=True, exist_ok=True)

    files_meta = []
    sum_lines = []
    for name, offset in FILES:
        src = build_dir / name
        dst = rel_dir / name
        shutil.copy2(src, dst)
        size = dst.stat().st_size
        digest = sha256_file(dst)
        files_meta.append({"name": name, "offset": offset, "size": size, "sha256": digest})
        sum_lines.append(f"{digest}  {name}")

    write_lf(rel_dir / "SHA256SUMS.txt", "\n".join(sum_lines) + "\n")

    git = git_info()
    manifest = {
        "name": "Inteligencia CanalQb",
        "version": version,
        "tag": f"v{version}",
        "release_date": args.date,
        "chip": "esp32s3",
        "board": "esp32-s3-devkitc-1",
        "flash_size": "4MB",
        "flash_mode": "qio",
        "partition_scheme": "min_spiffs.csv",
        "fw_version": version,
        "files": files_meta,
        "flash_command": FLASH_CMD,
        "source": {
            "platformio_env": "esp32s3",
            "git_commit": git["git_commit"],
            "git_dirty": git["git_dirty"],
        },
    }
    write_lf(rel_dir / "manifest.json", json.dumps(manifest, indent=2, ensure_ascii=True) + "\n")

    notes_path = rel_dir / "RELEASE_NOTES.md"
    if args.notes_file:
        notes = Path(args.notes_file).read_text(encoding="utf-8", errors="ignore")
        write_lf(notes_path, notes)
    elif args.summary:
        lines = [
            f"# Firmware {version}",
            "",
            f"- Data da release: {args.date}",
            "- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)",
            "- Ambiente PlatformIO: esp32s3",
            "",
            "## Resumo",
            "",
            args.summary.strip(),
            "",
            "## Arquivos",
            "",
            "| Arquivo | Offset | Tamanho | SHA-256 |",
            "|---|---|---|---|",
        ]
        for f in files_meta:
            lines.append(f"| `{f['name']}` | `{f['offset']}` | {f['size']} B | `{f['sha256']}` |")
        lines += [
            "",
            "## Gravacao",
            "",
            "```bash",
            FLASH_CMD,
            "```",
            "",
            "- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.",
            "- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.",
            "",
        ]
        write_lf(notes_path, "\n".join(lines))
    elif not notes_path.exists():
        write_lf(notes_path, default_notes(version, args.date, manifest))
        print("AVISO: RELEASE_NOTES.md criado como template (preencha o resumo ou use --notes-file).")

    if not args.no_index:
        update_readme_index()

    print(f"Release v{version} criada em {rel_dir}")
    for f in files_meta:
        print(f"  {f['name']}: {f['size']} B  {f['offset']}  sha256={f['sha256']}")
    print(f"  manifesto: {rel_dir / 'manifest.json'}")
    print(f"  notas:     {notes_path}")
    print(f"  checksums: {rel_dir / 'SHA256SUMS.txt'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
