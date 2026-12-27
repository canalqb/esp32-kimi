#!/usr/bin/env python3
"""
Motor TTS Local e Gratuito do Agente CanalQb (CPU / Windows 10-11 / Linux).

Implementa a arquitetura modular descrita em leitura/Plano_Implementacao_TTS_CanalQb.txt:
- Interface unica TtsBackend (initialize, health_check, list_voices, synthesize, unload,
  get_capabilities, get_license_info).
- Registro de modelos locais: Kokoro-82M (principal CPU pt-BR), Piper TTS (reserva leve),
  Qwen3-TTS (opcional), Chatterbox Multilingual pt-BR (opcional), CosyVoice (experimental)
  e fallback nativo offline Windows SAPI5/OneCore (zero download para validacao imediata).
- Nunca baixa pesos automaticamente sem consentimento do usuario.
- Pre-processamento de texto pt-BR (moedas, datas, horas, porcentagens, unidades, e-mails,
  URLs, siglas) e divisao segura por frases sem cortar palavras.
- Pos-processamento PCM/WAV (pausas, fade-in/out, ajuste de volume, normalizacao com
  soft-limiter, conversao opcional para MP3/OGG se ffmpeg estiver instalado).
- Fila com concorrencia configuravel (padrao 1 tarefa por vez em CPU), timeout por bloco,
  deduplicacao em voo e metricas (tempo de sintese, duracao, fator de tempo real RTF).
- API HTTP local em 127.0.0.1:8782 (POST /tts/synthesize, POST /v1/audio/speech compativel
  com OpenAI/CanalQb, GET /tts/models, GET /tts/voices, GET /tts/health,
  POST /tts/models/{id}/load, POST /tts/models/{id}/unload).

Uso:
  python ferramentas/tts-local-agent.py --diagnose
  python ferramentas/tts-local-agent.py --self-test
  python ferramentas/tts-local-agent.py --serve --port 8782
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
import wave
from abc import ABC, abstractmethod
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

VERSION = "1.0.0"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8782
DEFAULT_MODELS_DIR = Path.home() / ".canalqb_tts" / "models"
DEFAULT_OUTPUT_DIR = Path.home() / ".canalqb_tts" / "outputs"
MAX_TEXT_CHARS = 4000
ALLOWED_CORS_ORIGINS = (
    "https://esp32.canalqb.com.br",
    "http://127.0.0.1",
    "http://localhost",
    "https://127.0.0.1",
    "https://localhost",
)

# ---------------------------------------------------------------------------
# Fase 5 - Perfis emocionais (contrato interno independente do modelo)
# ---------------------------------------------------------------------------

EMOTION_PROFILES: dict[str, dict[str, Any]] = {
    "neutro":     {"speed": 1.00, "volume_db": 0.0,  "pause_ms": 180, "pitch_st": 0.0},
    "neutral":    {"speed": 1.00, "volume_db": 0.0,  "pause_ms": 180, "pitch_st": 0.0},
    "alegre":     {"speed": 1.06, "volume_db": 0.6,  "pause_ms": 150, "pitch_st": 0.6},
    "joy":        {"speed": 1.06, "volume_db": 0.6,  "pause_ms": 150, "pitch_st": 0.6},
    "triste":     {"speed": 0.88, "volume_db": -1.5, "pause_ms": 340, "pitch_st": -0.6},
    "sadness":    {"speed": 0.88, "volume_db": -1.5, "pause_ms": 340, "pitch_st": -0.6},
    "empolgado":  {"speed": 1.10, "volume_db": 1.2,  "pause_ms": 130, "pitch_st": 0.8},
    "enthusiasm": {"speed": 1.10, "volume_db": 1.2,  "pause_ms": 130, "pitch_st": 0.8},
    "calmo":      {"speed": 0.96, "volume_db": -0.4, "pause_ms": 260, "pitch_st": 0.0},
    "calm":       {"speed": 0.96, "volume_db": -0.4, "pause_ms": 260, "pitch_st": 0.0},
    "serio":      {"speed": 0.95, "volume_db": 0.0,  "pause_ms": 240, "pitch_st": -0.3},
    "suspense":   {"speed": 0.86, "volume_db": -1.2, "pause_ms": 520, "pitch_st": -0.4},
    "medo":       {"speed": 0.94, "volume_db": -1.8, "pause_ms": 320, "pitch_st": 0.4},
    "fear":       {"speed": 0.94, "volume_db": -1.8, "pause_ms": 320, "pitch_st": 0.4},
    "surpresa":   {"speed": 1.05, "volume_db": 0.8,  "pause_ms": 200, "pitch_st": 0.8},
    "surprise":   {"speed": 1.05, "volume_db": 0.8,  "pause_ms": 200, "pitch_st": 0.8},
    "ironia":     {"speed": 0.97, "volume_db": 0.0,  "pause_ms": 260, "pitch_st": -0.2},
    "irony":      {"speed": 0.97, "volume_db": 0.0,  "pause_ms": 260, "pitch_st": -0.2},
    "empatico":   {"speed": 0.93, "volume_db": -0.8, "pause_ms": 260, "pitch_st": 0.2},
    "urgente":    {"speed": 1.12, "volume_db": 1.4,  "pause_ms": 120, "pitch_st": 0.4},
    "narracao":   {"speed": 0.96, "volume_db": 0.2,  "pause_ms": 280, "pitch_st": 0.0},
    "sussurro":   {"speed": 0.90, "volume_db": -4.5, "pause_ms": 280, "pitch_st": 0.0, "whisper_approx": True},
    "whisper":    {"speed": 0.90, "volume_db": -4.5, "pause_ms": 280, "pitch_st": 0.0, "whisper_approx": True},
    "personagem": {"speed": 1.00, "volume_db": 0.4,  "pause_ms": 220, "pitch_st": 0.5},
}

# ---------------------------------------------------------------------------
# Fase 3 - Registro oficial de modelos locais (sem inferir licenca pelo nome)
# ---------------------------------------------------------------------------

MODEL_REGISTRY: list[dict[str, Any]] = [
    {
        "id": "kokoro",
        "nome": "Kokoro-82M",
        "fornecedor": "hexgrad / thewh1teagle (ONNX)",
        "repositorio_url": "https://github.com/hexgrad/kokoro",
        "model_url": "https://huggingface.co/hexgrad/Kokoro-82M",
        "onnx_url": "https://github.com/thewh1teagle/kokoro-onnx",
        "versao": "v1.0",
        "runtime": "kokoro-onnx (CPU ONNX Runtime)",
        "idioma": "pt-BR",
        "idiomas_suportados": ["pt-BR", "en", "es", "fr", "it", "ja", "zh"],
        "vozes_disponiveis": ["pf_dora", "pm_alex", "pm_santa"],
        "clonagem_de_voz": False,
        "controle_de_emocao": False,
        "streaming": True,
        "cpu_suportada": True,
        "gpu_suportada": True,
        "memoria_minima_estimada": "1.5 GB RAM",
        "tamanho_download": "~330 MB (ONNX + voices-v1.0.bin)",
        "licenca_modelo": "Apache-2.0 (conferir licenca dos arquivos de voz/dependencias)",
        "licenca_voz": "Verificar model card oficial",
        "uso_comercial_permitido": "Verificar model card oficial e licenca das vozes",
        "prioridade": 10,
        "habilitado": True,
        "observacoes": "Voz principal recomendada para CPU (i5-13420H / 16 GB RAM). Nao faz clonagem nativa.",
    },
    {
        "id": "piper",
        "nome": "Piper TTS",
        "fornecedor": "OHF-Voice (piper1-gpl)",
        "repositorio_url": "https://github.com/OHF-Voice/piper1-gpl",
        "model_url": "https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md",
        "versao": "1.x",
        "runtime": "piper CLI / piper-tts (ONNX CPU)",
        "idioma": "pt-BR",
        "idiomas_suportados": ["pt-BR", "en", "es", "fr", "de"],
        "vozes_disponiveis": ["pt_BR-faber-medium", "pt_BR-edresson-low"],
        "clonagem_de_voz": False,
        "controle_de_emocao": False,
        "streaming": False,
        "cpu_suportada": True,
        "gpu_suportada": False,
        "memoria_minima_estimada": "512 MB RAM",
        "tamanho_download": "~65 MB por voz ONNX",
        "licenca_modelo": "GPL-3.0 (mecanismo); conferir MODEL_CARD de cada voz separadamente",
        "licenca_voz": "Varia por voz (verificar VOICES.md / MODEL_CARD)",
        "uso_comercial_permitido": "Depende da licenca da voz escolhida",
        "prioridade": 20,
        "habilitado": True,
        "observacoes": "Reserva leve, rapida e 100% offline em CPU.",
    },
    {
        "id": "windows_sapi",
        "nome": "Windows SAPI5 / OneCore (nativo offline)",
        "fornecedor": "Microsoft Windows (local)",
        "repositorio_url": "",
        "model_url": "",
        "versao": "SO local",
        "runtime": "System.Speech.Synthesis (CPU offline)",
        "idioma": "pt-BR",
        "idiomas_suportados": ["pt-BR", "en-US"],
        "vozes_disponiveis": ["default"],
        "clonagem_de_voz": False,
        "controle_de_emocao": False,
        "streaming": False,
        "cpu_suportada": True,
        "gpu_suportada": False,
        "memoria_minima_estimada": "100 MB RAM",
        "tamanho_download": "0 MB (ja instalado no Windows)",
        "licenca_modelo": "Componente local do sistema operacional Windows",
        "licenca_voz": "Vozes instaladas localmente no Windows",
        "uso_comercial_permitido": "Conforme termos do Windows",
        "prioridade": 90,
        "habilitado": platform.system().lower() == "windows",
        "observacoes": "Fallback offline imediato no Windows enquanto Kokoro/Piper nao estiverem instalados.",
    },
    {
        "id": "qwen3_tts",
        "nome": "Qwen3-TTS (0.6B / 1.7B)",
        "fornecedor": "QwenLM",
        "repositorio_url": "https://github.com/QwenLM/Qwen3-TTS",
        "model_url": "https://huggingface.co/collections/Qwen/qwen3-tts",
        "versao": "0.6B / 1.7B",
        "runtime": "PyTorch / opcional sob demanda",
        "idioma": "pt-BR",
        "idiomas_suportados": ["pt-BR", "en", "es", "zh"],
        "vozes_disponiveis": ["Base", "VoiceDesign", "CustomVoice"],
        "clonagem_de_voz": True,
        "controle_de_emocao": True,
        "streaming": False,
        "cpu_suportada": True,
        "gpu_suportada": True,
        "memoria_minima_estimada": "4-8 GB RAM",
        "tamanho_download": "~1.5-3.5 GB",
        "licenca_modelo": "Apache-2.0 (confirmar no model card da variante)",
        "licenca_voz": "Exige autorizacao do titular para clonagem",
        "uso_comercial_permitido": "Verificar model card oficial",
        "prioridade": 40,
        "habilitado": False,
        "observacoes": "Opcional em CPU: testar RAM e RTF antes de habilitar como padrao.",
    },
    {
        "id": "chatterbox",
        "nome": "Chatterbox Multilingual pt-BR",
        "fornecedor": "Resemble AI",
        "repositorio_url": "https://github.com/resemble-ai/chatterbox",
        "model_url": "https://huggingface.co/ResembleAI/Chatterbox-Multilingual-pt-br",
        "versao": "multilingual-pt-br",
        "runtime": "PyTorch / opcional sob demanda",
        "idioma": "pt-BR",
        "idiomas_suportados": ["pt-BR", "en", "es"],
        "vozes_disponiveis": ["default"],
        "clonagem_de_voz": True,
        "controle_de_emocao": True,
        "streaming": False,
        "cpu_suportada": True,
        "gpu_suportada": True,
        "memoria_minima_estimada": "6-8 GB RAM",
        "tamanho_download": "~2 GB",
        "licenca_modelo": "Verificar licenca e marca d'agua no model card",
        "licenca_voz": "Exige autorizacao do titular para clonagem",
        "uso_comercial_permitido": "Verificar model card oficial",
        "prioridade": 50,
        "habilitado": False,
        "observacoes": "Opcional para expressividade/clonagem; pesado em CPU sem GPU.",
    },
    {
        "id": "cosyvoice",
        "nome": "CosyVoice (experimental)",
        "fornecedor": "FunAudioLLM",
        "repositorio_url": "https://github.com/FunAudioLLM/CosyVoice",
        "model_url": "https://github.com/FunAudioLLM/CosyVoice/tree/main",
        "versao": "experimental",
        "runtime": "PyTorch / experimental",
        "idioma": "pt-BR",
        "idiomas_suportados": ["en", "zh"],
        "vozes_disponiveis": ["default"],
        "clonagem_de_voz": True,
        "controle_de_emocao": True,
        "streaming": False,
        "cpu_suportada": False,
        "gpu_suportada": True,
        "memoria_minima_estimada": "8+ GB RAM / GPU recomendada",
        "tamanho_download": "~3+ GB",
        "licenca_modelo": "Verificar repositorio oficial antes de integrar",
        "licenca_voz": "Verificar repositorio oficial",
        "uso_comercial_permitido": "Verificar repositorio oficial",
        "prioridade": 80,
        "habilitado": False,
        "observacoes": "Experimental e desabilitado por padrao em PC sem GPU dedicada.",
    },
]

# ---------------------------------------------------------------------------
# Fase 7 - Pre-processamento de texto pt-BR e divisao por frases
# ---------------------------------------------------------------------------

PT_MONTHS = [
    "", "janeiro", "fevereiro", "marco", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
]


def normalize_text_ptbr(raw: str) -> str:
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", str(raw or ""))
    # Remove code fences
    s = re.sub(r"```[\s\S]*?```", " ", s)
    s = re.sub(r"`([^`]*)`", r"\1", s)
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
    # E-mails
    def _email(m: re.Match[str]) -> str:
        u = m.group(1).replace(".", " ponto ").replace("_", " underline ").replace("-", " hifen ")
        d = m.group(2).replace(".", " ponto ").replace("-", " hifen ")
        return f"{u} arroba {d}"
    s = re.sub(r"\b([a-zA-Z0-9._%+-]{1,64})@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b", _email, s)
    # URLs
    s = re.sub(r"https?://\S+", " ", s, flags=re.IGNORECASE)
    # Moedas
    def _brl(m: re.Match[str]) -> str:
        n = m.group(1).replace(".", "")
        dec = (m.group(2) or "").ljust(2, "0") if m.group(2) else ""
        unit = "real" if n == "1" else "reais"
        if dec and dec != "00":
            c = str(int(dec))
            return f"{n} {unit} e {c} {'centavo' if c == '1' else 'centavos'}"
        return f"{n} {unit}"
    s = re.sub(r"\bR\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?", _brl, s)

    def _usd(m: re.Match[str]) -> str:
        n = m.group(1).replace(".", "")
        dec = (m.group(2) or "").ljust(2, "0") if m.group(2) else ""
        unit = "dolar" if n == "1" else "dolares"
        if dec and dec != "00":
            c = str(int(dec))
            return f"{n} {unit} e {c} {'centavo' if c == '1' else 'centavos'}"
        return f"{n} {unit}"
    s = re.sub(r"\bUS\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:[.,](\d{1,2}))?", _usd, s)

    # Datas DD/MM/AAAA
    def _date(m: re.Match[str]) -> str:
        day, mon, yr = int(m.group(1)), int(m.group(2)), m.group(3)
        if 1 <= day <= 31 and 1 <= mon <= 12:
            return f"{day} de {PT_MONTHS[mon]} de {yr}"
        return m.group(0)
    s = re.sub(r"\b([0-3]?\d)/([0-1]?\d)/(\d{4})\b", _date, s)

    # Horas HH:MM
    def _time(m: re.Match[str]) -> str:
        hh, mm = int(m.group(1)), int(m.group(2))
        if hh > 23:
            return m.group(0)
        ht = f"{hh} {'hora' if hh == 1 else 'horas'}"
        if mm == 0:
            return ht
        return f"{ht} e {mm} {'minuto' if mm == 1 else 'minutos'}"
    s = re.sub(r"\b([0-2]?\d):([0-5]\d)(?:\s*h(?:rs?)?)?\b", _time, s, flags=re.IGNORECASE)

    # Porcentagens e unidades
    s = re.sub(r"(\d+),(\d+)\s*%", r"\1 virgula \2 por cento", s)
    s = re.sub(r"(\d+)\s*%", r"\1 por cento", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*°\s*C\b", r"\1 graus Celsius", s, flags=re.IGNORECASE)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*km/h\b", r"\1 quilometros por hora", s, flags=re.IGNORECASE)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*kWh\b", r"\1 quilowatts hora", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*GHz\b", r"\1 giga hertz", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*MHz\b", r"\1 mega hertz", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*GB\b", r"\1 gigabytes", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*MB\b", r"\1 megabytes", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*KB\b", r"\1 quilobytes", s)
    s = re.sub(r"(\d+(?:[.,]\d+)?)\s*ms\b", r"\1 milissegundos", s)
    s = re.sub(r"\bn[º°]\s*", "numero ", s, flags=re.IGNORECASE)
    s = re.sub(r"\betc\.(?!\w)", "etcetera", s, flags=re.IGNORECASE)
    s = re.sub(r"\bex\.:\s*", "por exemplo, ", s, flags=re.IGNORECASE)
    s = re.sub(r"\bESP32-S3\b", "ESP 32 S 3", s, flags=re.IGNORECASE)
    s = re.sub(r"\bESP32\b", "ESP 32", s, flags=re.IGNORECASE)
    s = re.sub(r"[*_~#>|]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def split_blocks(text: str, max_len: int = 320) -> list[dict[str, Any]]:
    clean = normalize_text_ptbr(text)
    if not clean:
        return []
    sentences = re.split(r"(?<=[.!?;:])\s+", clean)
    blocks: list[str] = []
    cur = ""
    for sent in sentences:
        if not sent:
            continue
        if not cur:
            if len(sent) <= max_len:
                cur = sent
            else:
                part = ""
                for w in sent.split():
                    if not part:
                        part = w
                    elif len(part) + 1 + len(w) <= max_len:
                        part += " " + w
                    else:
                        blocks.append(part)
                        part = w
                if part:
                    cur = part
        elif len(cur) + 1 + len(sent) <= max_len:
            cur += " " + sent
        else:
            blocks.append(cur)
            cur = sent
    if cur:
        blocks.append(cur)
    return [{"index": i, "text": b} for i, b in enumerate(blocks)]


# ---------------------------------------------------------------------------
# Fase 6 - Pos-processamento PCM/WAV (pausas, fade, ganho, normalizacao segura)
# ---------------------------------------------------------------------------

def wav_bytes_to_pcm(data: bytes) -> tuple[bytes, int]:
    with wave.open(io.BytesIO(data), "rb") as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        rate = wf.getframerate()
        frames = wf.readframes(wf.getnframes())
    if sw != 2:
        raise ValueError(f"WAV precisa ser 16-bit PCM (recebido {sw*8}-bit)")
    if ch == 1:
        return frames, rate
    # Downmix simples para mono
    n = len(frames) // (2 * ch)
    out = bytearray(n * 2)
    for i in range(n):
        acc = 0
        for c in range(ch):
            acc += struct.unpack_from("<h", frames, (i * ch + c) * 2)[0]
        struct.pack_into("<h", out, i * 2, max(-32768, min(32767, acc // ch)))
    return bytes(out), rate


def pcm_to_wav_bytes(pcm: bytes, rate: int = 24000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(pcm)
    return buf.getvalue()


def resample_pcm16_mono(pcm: bytes, from_rate: int, to_rate: int) -> bytes:
    if from_rate == to_rate or from_rate <= 0 or to_rate <= 0:
        return pcm
    in_n = len(pcm) // 2
    if in_n <= 1:
        return pcm
    out_n = max(1, round(in_n * to_rate / from_rate))
    src = struct.unpack(f"<{in_n}h", pcm[: in_n * 2])
    ratio = (in_n - 1) / max(1, out_n - 1)
    dst = [0] * out_n
    for i in range(out_n):
        pos = i * ratio
        i0 = int(pos)
        i1 = min(in_n - 1, i0 + 1)
        frac = pos - i0
        dst[i] = max(-32768, min(32767, round(src[i0] * (1.0 - frac) + src[i1] * frac)))
    return struct.pack(f"<{out_n}h", *dst)


def postprocess_pcm(
    parts: list[tuple[bytes, int]],
    pause_ms: int = 180,
    volume_db: float = 0.0,
    whisper_approx: bool = False,
    target_rate: int = 24000,
) -> tuple[bytes, int, int]:
    """Concatena segmentos com fade-in/out, pausas, filtro opcional e normalizacao segura."""
    if not parts:
        return b"", target_rate, 0
    chunks: list[bytes] = []
    silence = b"\x00\x00" * max(0, int(target_rate * max(0, min(3000, pause_ms)) / 1000))
    fade_n = max(1, int(target_rate * 0.012))

    for idx, (raw_pcm, rate) in enumerate(parts):
        pcm = resample_pcm16_mono(raw_pcm, rate, target_rate)
        n = len(pcm) // 2
        if n <= 0:
            continue
        samples = list(struct.unpack(f"<{n}h", pcm[: n * 2]))
        fn = min(n // 2, fade_n)
        for i in range(fn):
            g = i / fn
            samples[i] = round(samples[i] * g)
            samples[n - 1 - i] = round(samples[n - 1 - i] * g)
        chunks.append(struct.pack(f"<{n}h", *samples))
        if idx < len(parts) - 1 and silence:
            chunks.append(silence)

    merged = b"".join(chunks)
    total_n = len(merged) // 2
    if total_n <= 0:
        return b"", target_rate, 0
    samples = list(struct.unpack(f"<{total_n}h", merged[: total_n * 2]))

    # High-pass suave para aproximacao de sussurro (marcado como aproximacao)
    if whisper_approx:
        rc = 1.0 / (2.0 * math.pi * 180.0)
        dt = 1.0 / target_rate
        alpha = rc / (rc + dt)
        px = py = 0.0
        for i, x in enumerate(samples):
            y = alpha * (py + x - px)
            px, py = float(x), y
            samples[i] = max(-32768, min(32767, round(y * 0.65)))

    # Ganho de perfil + normalizacao segura com soft-limiter
    gain_mul = 10.0 ** (max(-12.0, min(6.0, volume_db)) / 20.0)
    peak = max((abs(s) for s in samples), default=0)
    norm_mul = 1.0
    if peak >= 64:
        desired = 0.88 * 32767.0
        norm_mul = min(10.0 ** (9.0 / 20.0), desired / peak)
    mul = gain_mul * norm_mul
    if abs(mul - 1.0) >= 0.04:
        for i, s in enumerate(samples):
            v = (s * mul) / 32767.0
            if v > 0.92:
                v = 0.92 + 0.08 * math.tanh((v - 0.92) / 0.08)
            elif v < -0.92:
                v = -0.92 + 0.08 * math.tanh((v + 0.92) / 0.08)
            samples[i] = max(-32768, min(32767, round(v * 32767.0)))

    final_pcm = struct.pack(f"<{total_n}h", *samples)
    duration_ms = round((total_n / target_rate) * 1000)
    return final_pcm, target_rate, duration_ms


def convert_wav_with_ffmpeg(wav_bytes: bytes, fmt: str) -> tuple[bytes, str]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return wav_bytes, "audio/wav"
    codec_args = ["-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3"] if fmt == "mp3" else ["-c:a", "libopus", "-b:a", "24k", "-f", "ogg"]
    mime = "audio/mpeg" if fmt == "mp3" else "audio/ogg"
    proc = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "wav", "-i", "pipe:0", *codec_args, "pipe:1"],
        input=wav_bytes,
        capture_output=True,
        timeout=30,
    )
    if proc.returncode == 0 and proc.stdout:
        return proc.stdout, mime
    return wav_bytes, "audio/wav"


# ---------------------------------------------------------------------------
# Fase 2 - Interface unica de backend TTS
# ---------------------------------------------------------------------------

class TtsBackend(ABC):
    id: str = ""

    @abstractmethod
    def initialize(self, config: dict[str, Any]) -> None: ...

    @abstractmethod
    def health_check(self) -> dict[str, Any]: ...

    @abstractmethod
    def list_voices(self, language: str = "pt-BR") -> list[str]: ...

    @abstractmethod
    def synthesize(self, text: str, voice: str, language: str, emotion: dict[str, Any], options: dict[str, Any]) -> tuple[bytes, int]: ...

    @abstractmethod
    def unload(self) -> None: ...

    @abstractmethod
    def get_capabilities(self) -> dict[str, Any]: ...

    @abstractmethod
    def get_license_info(self) -> dict[str, Any]: ...


class KokoroOnnxBackend(TtsBackend):
    id = "kokoro"

    def __init__(self, models_dir: Path):
        self.models_dir = models_dir / "kokoro"
        self._engine: Any = None
        self._meta = next(m for m in MODEL_REGISTRY if m["id"] == "kokoro")

    def _find_files(self) -> tuple[Path | None, Path | None]:
        model = next(self.models_dir.glob("*.onnx"), None) if self.models_dir.exists() else None
        voices = next(self.models_dir.glob("voices*.bin"), None) if self.models_dir.exists() else None
        return model, voices

    def initialize(self, config: dict[str, Any]) -> None:
        if self._engine is not None:
            return
        from kokoro_onnx import Kokoro  # type: ignore
        model, voices = self._find_files()
        if not model or not voices:
            raise RuntimeError(
                f"Arquivos do Kokoro nao encontrados em {self.models_dir}. "
                "Baixe kokoro-v1.0.onnx e voices-v1.0.bin conforme docs/TTS_LOCAL.md."
            )
        self._engine = Kokoro(str(model), str(voices))

    def health_check(self) -> dict[str, Any]:
        model, voices = self._find_files()
        pkg_ok = False
        try:
            import kokoro_onnx  # type: ignore  # noqa: F401
            pkg_ok = True
        except Exception:
            pkg_ok = False
        ready = pkg_ok and bool(model and voices)
        return {
            "id": self.id,
            "installed": ready,
            "loaded": self._engine is not None,
            "package_installed": pkg_ok,
            "model_files_present": bool(model and voices),
            "status": "ready" if ready else "not_installed",
        }

    def list_voices(self, language: str = "pt-BR") -> list[str]:
        return list(self._meta["vozes_disponiveis"])

    def synthesize(self, text: str, voice: str, language: str, emotion: dict[str, Any], options: dict[str, Any]) -> tuple[bytes, int]:
        self.initialize(options)
        v = voice if voice in self.list_voices(language) else "pf_dora"
        speed = float(emotion.get("speed", 1.0))
        lang = "pt-br" if language.lower().startswith("pt") else "en-us"
        samples, sr = self._engine.create(text, voice=v, speed=max(0.6, min(1.5, speed)), lang=lang)
        pcm = struct.pack(f"<{len(samples)}h", *[max(-32768, min(32767, int(x * 32767))) for x in samples])
        return pcm, int(sr)

    def unload(self) -> None:
        self._engine = None

    def get_capabilities(self) -> dict[str, Any]:
        return {"streaming": True, "emotions": False, "speed": True, "cloning": False, "cpu": True}

    def get_license_info(self) -> dict[str, Any]:
        return {"model": self._meta["licenca_modelo"], "voice": self._meta["licenca_voz"], "url": self._meta["repositorio_url"]}


class PiperBackend(TtsBackend):
    id = "piper"

    def __init__(self, models_dir: Path):
        self.models_dir = models_dir / "piper"
        self._meta = next(m for m in MODEL_REGISTRY if m["id"] == "piper")

    def _find_model(self, voice: str = "") -> Path | None:
        if not self.models_dir.exists():
            return None
        if voice:
            cand = self.models_dir / f"{voice}.onnx"
            if cand.exists():
                return cand
        return next(self.models_dir.glob("*.onnx"), None)

    def initialize(self, config: dict[str, Any]) -> None:
        if not shutil.which("piper"):
            raise RuntimeError("Executavel 'piper' nao encontrado no PATH.")
        if not self._find_model():
            raise RuntimeError(f"Nenhum modelo .onnx pt_BR encontrado em {self.models_dir}.")

    def health_check(self) -> dict[str, Any]:
        exe = bool(shutil.which("piper"))
        mod = self._find_model() is not None
        return {
            "id": self.id,
            "installed": exe and mod,
            "loaded": False,
            "cli_present": exe,
            "model_files_present": mod,
            "status": "ready" if (exe and mod) else "not_installed",
        }

    def list_voices(self, language: str = "pt-BR") -> list[str]:
        if self.models_dir.exists():
            found = [p.stem for p in self.models_dir.glob("*.onnx")]
            if found:
                return found
        return list(self._meta["vozes_disponiveis"])

    def synthesize(self, text: str, voice: str, language: str, emotion: dict[str, Any], options: dict[str, Any]) -> tuple[bytes, int]:
        self.initialize(options)
        model = self._find_model(voice)
        assert model is not None
        speed = max(0.6, min(1.5, float(emotion.get("speed", 1.0))))
        length_scale = str(round(1.0 / speed, 3))
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            wav_path = tf.name
        try:
            proc = subprocess.run(
                ["piper", "--model", str(model), "--length_scale", length_scale, "--output_file", wav_path],
                input=text.encode("utf-8"),
                capture_output=True,
                timeout=int(options.get("timeout_sec", 25)),
            )
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.decode("utf-8", "ignore")[:200] or "piper falhou")
            return wav_bytes_to_pcm(Path(wav_path).read_bytes())
        finally:
            try:
                os.remove(wav_path)
            except OSError:
                pass

    def unload(self) -> None:
        pass

    def get_capabilities(self) -> dict[str, Any]:
        return {"streaming": False, "emotions": False, "speed": True, "cloning": False, "cpu": True}

    def get_license_info(self) -> dict[str, Any]:
        return {"model": self._meta["licenca_modelo"], "voice": self._meta["licenca_voz"], "url": self._meta["repositorio_url"]}


class WindowsSapiBackend(TtsBackend):
    """Fallback nativo offline do Windows (System.Speech) sem download externo."""
    id = "windows_sapi"

    def __init__(self) -> None:
        self._meta = next(m for m in MODEL_REGISTRY if m["id"] == "windows_sapi")
        self._voices_cache: list[str] | None = None

    def initialize(self, config: dict[str, Any]) -> None:
        if platform.system().lower() != "windows":
            raise RuntimeError("windows_sapi disponivel apenas no Windows")

    def health_check(self) -> dict[str, Any]:
        ok = platform.system().lower() == "windows" and bool(shutil.which("powershell"))
        return {"id": self.id, "installed": ok, "loaded": ok, "status": "ready" if ok else "unavailable"}

    def list_voices(self, language: str = "pt-BR") -> list[str]:
        if self._voices_cache is not None:
            return self._voices_cache
        if platform.system().lower() != "windows":
            return []
        cmd = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }"
        )
        try:
            p = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], capture_output=True, text=True, timeout=10)
            lines = [ln.strip() for ln in (p.stdout or "").splitlines() if "|" in ln]
            self._voices_cache = lines or ["default"]
        except Exception:
            self._voices_cache = ["default"]
        return self._voices_cache

    def synthesize(self, text: str, voice: str, language: str, emotion: dict[str, Any], options: dict[str, Any]) -> tuple[bytes, int]:
        self.initialize(options)
        speed = float(emotion.get("speed", 1.0))
        rate = max(-6, min(6, round((speed - 1.0) * 10)))
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            wav_path = tf.name
        with tempfile.NamedTemporaryFile(mode="w", suffix=".txt", encoding="utf-8", delete=False) as txtf:
            txtf.write(text)
            txt_path = txtf.name
        ps_script = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            f"$s.Rate = {rate}; "
            "$pt = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'pt*' } | Select-Object -First 1; "
            "if ($pt) { $s.SelectVoice($pt.VoiceInfo.Name) }; "
            f"$s.SetOutputToWaveFile('{wav_path}'); "
            f"$t = Get-Content -Raw -Encoding UTF8 '{txt_path}'; "
            "$s.Speak($t); $s.Dispose();"
        )
        try:
            p = subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps_script],
                capture_output=True,
                text=True,
                timeout=int(options.get("timeout_sec", 25)),
            )
            if p.returncode != 0:
                raise RuntimeError((p.stderr or "System.Speech falhou").strip()[:200])
            return wav_bytes_to_pcm(Path(wav_path).read_bytes())
        finally:
            for fp in (wav_path, txt_path):
                try:
                    os.remove(fp)
                except OSError:
                    pass

    def unload(self) -> None:
        pass

    def get_capabilities(self) -> dict[str, Any]:
        return {"streaming": False, "emotions": False, "speed": True, "cloning": False, "cpu": True}

    def get_license_info(self) -> dict[str, Any]:
        return {"model": self._meta["licenca_modelo"], "voice": self._meta["licenca_voz"], "url": ""}


# ---------------------------------------------------------------------------
# Fase 8 - Orquestrador com fila (concorrencia 1), fallback e metricas
# ---------------------------------------------------------------------------

class LocalTtsOrchestrator:
    def __init__(self, models_dir: Path, max_concurrency: int = 1):
        self.models_dir = models_dir
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.sem = threading.Semaphore(max(1, max_concurrency))
        self.backends: dict[str, TtsBackend] = {
            "kokoro": KokoroOnnxBackend(models_dir),
            "piper": PiperBackend(models_dir),
            "windows_sapi": WindowsSapiBackend(),
        }
        self._lock = threading.Lock()
        self._inflight: dict[str, threading.Event] = {}

    def environment_info(self) -> dict[str, Any]:
        disk = shutil.disk_usage(self.models_dir)
        ram_gb = None
        try:
            import psutil  # type: ignore
            ram_gb = round(psutil.virtual_memory().total / (1024 ** 3), 2)
        except Exception:
            pass
        return {
            "version": VERSION,
            "os": f"{platform.system()} {platform.release()}",
            "python": platform.python_version(),
            "cpu_count": os.cpu_count() or 1,
            "ram_gb": ram_gb,
            "disk_free_gb": round(disk.free / (1024 ** 3), 2),
            "ffmpeg_available": bool(shutil.which("ffmpeg")),
            "models_dir_writable": os.access(self.models_dir, os.W_OK),
            "backends": {bid: b.health_check() for bid, b in self.backends.items()},
        }

    def list_models(self) -> list[dict[str, Any]]:
        out = []
        for m in MODEL_REGISTRY:
            item = dict(m)
            b = self.backends.get(m["id"])
            hc = b.health_check() if b else {"installed": False, "loaded": False, "status": "not_implemented_locally"}
            item["status_instalacao"] = "installed" if hc.get("installed") else "not_installed"
            item["status_saude"] = hc.get("status", "not_installed")
            out.append(item)
        return out

    def pick_chain(self, preferred: str = "") -> list[TtsBackend]:
        order = ["kokoro", "piper", "windows_sapi"]
        if preferred and preferred in self.backends:
            order = [preferred] + [x for x in order if x != preferred]
        return [self.backends[bid] for bid in order if self.backends[bid].health_check().get("installed")]

    def synthesize(
        self,
        text: str,
        *,
        model: str = "",
        voice: str = "",
        language: str = "pt-BR",
        emotion: str | dict[str, Any] = "neutro",
        fmt: str = "wav",
        speed: float | None = None,
    ) -> dict[str, Any]:
        raw = str(text or "").strip()
        if not raw:
            return {"ok": False, "error": "text e obrigatorio"}
        if len(raw) > MAX_TEXT_CHARS:
            return {"ok": False, "error": f"texto excede o limite de {MAX_TEXT_CHARS} caracteres"}

        emo_name = emotion.get("emotion", "neutro") if isinstance(emotion, dict) else str(emotion or "neutro").lower()
        prof = dict(EMOTION_PROFILES.get(emo_name, EMOTION_PROFILES["neutro"]))
        if isinstance(emotion, dict):
            if "speed" in emotion:
                prof["speed"] = float(emotion["speed"])
            if "pause_ms" in emotion:
                prof["pause_ms"] = int(emotion["pause_ms"])
        if speed is not None:
            prof["speed"] = float(speed)

        blocks = split_blocks(raw, max_len=320)
        if not blocks:
            return {"ok": False, "error": "texto vazio apos normalizacao"}

        chain = self.pick_chain(model)
        if not chain:
            return {"ok": False, "error": "nenhum backend TTS local pronto (instale Kokoro ou Piper; veja docs/TTS_LOCAL.md)"}

        t0 = time.perf_counter()
        task_id = uuid.uuid4().hex[:12]
        errors: list[str] = []

        with self.sem:
            for backend in chain:
                try:
                    parts: list[tuple[bytes, int]] = []
                    for blk in blocks:
                        pcm, rate = backend.synthesize(blk["text"], voice, language, prof, {"timeout_sec": 30})
                        if pcm:
                            parts.append((pcm, rate))
                    if not parts:
                        raise RuntimeError("backend retornou audio vazio")
                    final_pcm, rate, dur_ms = postprocess_pcm(
                        parts,
                        pause_ms=int(prof.get("pause_ms", 180)),
                        volume_db=float(prof.get("volume_db", 0.0)),
                        whisper_approx=bool(prof.get("whisper_approx", False)),
                    )
                    wav_bytes = pcm_to_wav_bytes(final_pcm, rate)
                    out_fmt = fmt.lower().strip()
                    if out_fmt in ("mp3", "ogg"):
                        audio_bytes, mime = convert_wav_with_ffmpeg(wav_bytes, out_fmt)
                    else:
                        audio_bytes, mime = wav_bytes, "audio/wav"
                    elapsed_ms = round((time.perf_counter() - t0) * 1000)
                    rtf = round(elapsed_ms / max(1, dur_ms), 3)
                    return {
                        "ok": True,
                        "task_id": task_id,
                        "backend": backend.id,
                        "mime": mime,
                        "bytes": audio_bytes,
                        "size_bytes": len(audio_bytes),
                        "duration_ms": dur_ms,
                        "synth_ms": elapsed_ms,
                        "rtf": rtf,
                        "chars": len(raw),
                        "blocks": len(blocks),
                        "approximate": bool(prof.get("whisper_approx", False)),
                    }
                except Exception as e:
                    errors.append(f"{backend.id}: {str(e)[:180]}")

        return {"ok": False, "task_id": task_id, "error": "; ".join(errors)[:320]}


# ---------------------------------------------------------------------------
# Fase 9 - API Local Autenticada (127.0.0.1)
# ---------------------------------------------------------------------------

def make_handler(orch: LocalTtsOrchestrator, token: str):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt: str, *args: Any) -> None:
            # Logs sem texto de conversa ou credenciais (Fase 14)
            sys.stderr.write(f"[tts-local] {self.command} {self.path.split('?')[0]}\n")

        def _cors_headers(self) -> None:
            origin = self.headers.get("Origin", "")
            if any(origin.startswith(a) for a in ALLOWED_CORS_ORIGINS):
                self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type, X-TTS-Token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Expose-Headers", "X-TTS-Provider, X-TTS-Duration-Ms, X-TTS-RTF, X-TTS-Task-Id")

        def _check_auth(self) -> bool:
            if not token:
                return True
            hdr = self.headers.get("Authorization", "")
            xt = self.headers.get("X-TTS-Token", "")
            given = hdr[7:].strip() if hdr.lower().startswith("bearer ") else xt.strip()
            return bool(given) and hashlib.sha256(given.encode()).hexdigest() == hashlib.sha256(token.encode()).hexdigest()

        def _send_json(self, obj: dict[str, Any], status: int = 200) -> None:
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self._cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._cors_headers()
            self.end_headers()

        def do_GET(self) -> None:
            if not self._check_auth():
                return self._send_json({"ok": False, "error": "unauthorized"}, 401)
            parsed = urllib.parse.urlparse(self.path)
            if parsed.path == "/tts/health":
                return self._send_json({"ok": True, **orch.environment_info()})
            if parsed.path == "/tts/models":
                return self._send_json({"ok": True, "models": orch.list_models()})
            if parsed.path == "/tts/voices":
                qs = urllib.parse.parse_qs(parsed.query)
                lang = (qs.get("language") or ["pt-BR"])[0]
                voices = {bid: b.list_voices(lang) for bid, b in orch.backends.items() if b.health_check().get("installed")}
                return self._send_json({"ok": True, "language": lang, "voices": voices})
            return self._send_json({"ok": False, "error": "not found"}, 404)

        def do_POST(self) -> None:
            if not self._check_auth():
                return self._send_json({"ok": False, "error": "unauthorized"}, 401)
            parsed = urllib.parse.urlparse(self.path)
            ln = int(self.headers.get("Content-Length", "0") or "0")
            if ln > 65536:
                return self._send_json({"ok": False, "error": "payload muito grande"}, 413)
            raw_body = self.rfile.read(ln) if ln > 0 else b"{}"
            try:
                body = json.loads(raw_body.decode("utf-8") or "{}")
            except Exception:
                return self._send_json({"ok": False, "error": "JSON invalido"}, 400)

            m_load = re.match(r"^/tts/models/([a-z0-9_-]+)/(load|unload)$", parsed.path)
            if m_load:
                bid, action = m_load.group(1), m_load.group(2)
                b = orch.backends.get(bid)
                if not b:
                    return self._send_json({"ok": False, "error": "modelo desconhecido"}, 404)
                try:
                    if action == "load":
                        b.initialize({})
                    else:
                        b.unload()
                    return self._send_json({"ok": True, "model": bid, "action": action})
                except Exception as e:
                    return self._send_json({"ok": False, "error": str(e)[:200]}, 400)

            if parsed.path in ("/tts/synthesize", "/v1/audio/speech"):
                text = body.get("text") if parsed.path == "/tts/synthesize" else body.get("input", body.get("text", ""))
                model = str(body.get("model") or "").strip().lower()
                if model in ("kokoro-onnx", "kokoro-82m"):
                    model = "kokoro"
                voice = str(body.get("voice") or "").strip()
                lang = str(body.get("language") or "pt-BR").strip()
                fmt = str(body.get("format") or body.get("response_format") or "wav").strip().lower()
                emo = body.get("emotion", "neutro")
                spd = body.get("speed")
                res = orch.synthesize(text, model=model, voice=voice, language=lang, emotion=emo, fmt=fmt, speed=spd)
                if not res.get("ok"):
                    return self._send_json({"ok": False, "error": res.get("error", "falha")}, 502)
                audio_bytes = res["bytes"]
                self.send_response(200)
                self._cors_headers()
                self.send_header("Content-Type", res["mime"])
                self.send_header("Content-Length", str(len(audio_bytes)))
                self.send_header("X-TTS-Provider", str(res["backend"]))
                self.send_header("X-TTS-Duration-Ms", str(res["duration_ms"]))
                self.send_header("X-TTS-RTF", str(res["rtf"]))
                self.send_header("X-TTS-Task-Id", str(res["task_id"]))
                self.end_headers()
                self.wfile.write(audio_bytes)
                return

            return self._send_json({"ok": False, "error": "not found"}, 404)

    return Handler


# ---------------------------------------------------------------------------
# Fase 13 - Suite obrigatoria de testes pt-BR (12 casos)
# ---------------------------------------------------------------------------

SELF_TEST_CASES: list[tuple[str, str, str]] = [
    ("curta", "neutro", "Ola, Rodrigo! Tudo pronto para comecar."),
    ("longa", "narracao", "Entre o Natal e o Ano Novo, o mercado cripto costuma dar uma acalmada, mas sempre rola aquela surpresa. Os destaques desse periodo geralmente vem de projetos novos que recompensam a comunidade."),
    ("numeros_datas_moedas", "neutro", "Em 25/12/2026 as 14:30, o saldo subiu R$ 150,50 (alta de 12,5%) e US$ 10,25 extras."),
    ("siglas_nomes", "neutro", "O modulo ESP32-S3 envia dados pela API ao CanalQb, n° 42, etc."),
    ("termos_tecnicos", "calmo", "Memoria de 16 GB, latencia de 45 ms, CPU a 2.4 GHz e temperatura de 62 °C."),
    ("pontuacao_expressiva", "alegre", "Incrivel! Voce conseguiu mesmo? Parabens, ficou excelente!"),
    ("dialogo", "personagem", "Joao perguntou: vamos testar agora? Maria respondeu: claro, vamos la!"),
    ("suspense", "suspense", "A porta se abriu devagar... mas nao havia ninguem na sala."),
    ("calma", "calmo", "Respire fundo e acompanhe cada etapa com tranquilidade."),
    ("alegre", "alegre", "Otimo trabalho! Todos os testes passaram sem nenhum erro."),
    ("sussurro", "sussurro", "Fale baixinho, isso e um segredo entre nos dois."),
    ("url_email", "neutro", "Envie os detalhes para contato@canalqb.com.br ou acesse https://esp32.canalqb.com.br agora."),
]


def run_self_test(orch: LocalTtsOrchestrator, model: str = "") -> int:
    print(f"=== Self-test TTS Local CanalQb v{VERSION} (12 casos pt-BR) ===")
    ok = 0
    for name, emo, text in SELF_TEST_CASES:
        res = orch.synthesize(text, model=model, emotion=emo, fmt="wav")
        if res.get("ok") and res.get("size_bytes", 0) > 44:
            ok += 1
            print(
                f"  [OK] {name:<22} backend={res['backend']:<12} synth={res['synth_ms']:>4}ms "
                f"dur={res['duration_ms']:>4}ms rtf={res['rtf']:<5} bytes={res['size_bytes']}"
            )
        else:
            print(f"  [FAIL] {name:<20} err={res.get('error')}")
    print(f"Resultado: {ok}/{len(SELF_TEST_CASES)} OK")
    return 0 if ok == len(SELF_TEST_CASES) else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="Motor TTS local e gratuito do CanalQb")
    ap.add_argument("--diagnose", action="store_true", help="Exibe diagnostico de hardware e backends")
    ap.add_argument("--self-test", action="store_true", help="Executa os 12 testes obrigatorios pt-BR")
    ap.add_argument("--serve", action="store_true", help="Inicia a API HTTP local em 127.0.0.1")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Porta local (padrao {DEFAULT_PORT})")
    ap.add_argument("--model", type=str, default="", help="Modelo preferencial (kokoro, piper, windows_sapi)")
    ap.add_argument("--models-dir", type=str, default=str(DEFAULT_MODELS_DIR), help="Pasta local dos modelos")
    ap.add_argument("--concurrency", type=int, default=1, help="Maximo de sinteses simultaneas (padrao 1)")
    args = ap.parse_args()

    orch = LocalTtsOrchestrator(Path(args.models_dir), max_concurrency=args.concurrency)
    if args.diagnose:
        print(json.dumps(orch.environment_info(), indent=2, ensure_ascii=False))
        return 0
    if args.self_test:
        return run_self_test(orch, model=args.model)
    if args.serve:
        token = os.environ.get("TTS_LOCAL_TOKEN", "").strip()
        srv = ThreadingHTTPServer((DEFAULT_HOST, args.port), make_handler(orch, token))
        print(f"CanalQb TTS Local v{VERSION} ouvindo em http://{DEFAULT_HOST}:{args.port} (auth={'token' if token else 'local-open'})")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            srv.server_close()
        return 0

    ap.print_help()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
