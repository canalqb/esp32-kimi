# Motor TTS Local e Gratuito — CanalQb (`ferramentas/tts-local-agent.py`)

Motor modular de síntese de voz (TTS) para rodar localmente em **CPU** (Windows 10/11 ou Linux) sem mensalidade, sem compra de créditos e sem cobrança por caractere.

> **Nota honesta sobre capacidade:** modelos open source locais não têm cota comercial de API, mas não são fisicamente ilimitados — a velocidade e o volume dependem de CPU, RAM, disco e disponibilidade da máquina. Nenhum peso de modelo é baixado automaticamente sem consentimento do usuário.

## 1. Arquitetura

- **Interface única (`TtsBackend`):** `initialize`, `health_check`, `list_voices`, `synthesize`, `unload`, `get_capabilities`, `get_license_info`.
- **Pré-processamento pt-BR:** expansão de moedas (`R$`, `US$`), datas (`DD/MM/AAAA`), horas (`HH:MM`), porcentagens, unidades (`°C`, `km/h`, `GB`, `MB`, `ms`, `GHz`, `kWh`), e-mails, URLs e siglas (`ESP32-S3`, `nº`, `etc.`), com divisão por frases sem cortar palavras.
- **Pós-processamento PCM/WAV:** concatenação de blocos com fade-in/out de 12 ms, pausas configuráveis por perfil emocional, ganho seguro e normalização de pico com soft-limiter; conversão opcional para MP3/OGG quando `ffmpeg` está instalado.
- **Fila e recursos:** concorrência padrão de **1 síntese por vez** (`--concurrency 1`) para não travar o agente em CPU; logs sem texto integral da conversa nem credenciais.
- **API local autenticada (`127.0.0.1:8782`):**
  - `GET /tts/health` — diagnóstico de ambiente (SO, Python, CPUs, RAM, disco, backends)
  - `GET /tts/models` — registro completo de modelos, licenças e status real
  - `GET /tts/voices?language=pt-BR` — vozes disponíveis nos backends prontos
  - `POST /tts/synthesize` — síntese com perfil emocional (`neutro`, `alegre`, `triste`, `empolgado`, `calmo`, `serio`, `suspense`, `medo`, `surpresa`, `ironia`, `empatico`, `urgente`, `narracao`, `sussurro`, `personagem`)
  - `POST /v1/audio/speech` — endpoint **compatível com OpenAI/CanalQb** (aceita `{model, input, voice, response_format, speed}`)
  - `POST /tts/models/{id}/load` e `POST /tts/models/{id}/unload`
  - Autenticação opcional via variável de ambiente `TTS_LOCAL_TOKEN` (`Authorization: Bearer <token>` ou `X-TTS-Token`).

## 2. Modelos — PC Local vs Nuvem

### A) Modelos executados no PC local (`ferramentas/tts-local-agent.py`)

| ID | Modelo | CPU | GPU | Memória est. | Licença / Links | Status |
|---|---|---|---|---|---|---|
| `kokoro` | Kokoro-82M (ONNX) | Sim (principal) | Opcional | ~1,5 GB RAM | Apache-2.0 (conferir licenças das vozes) · [hexgrad/kokoro](https://github.com/hexgrad/kokoro) · [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) · [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Sob demanda |
| `piper` | Piper TTS | Sim (reserva leve) | Não | ~512 MB RAM | GPL-3.0 (conferir MODEL_CARD de cada voz) · [piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) · [VOICES.md](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md) | Sob demanda |
| `windows_sapi` | Windows SAPI5/OneCore | Sim (offline) | Não | ~100 MB RAM | Componente local do Windows | Pronto no Windows |
| `qwen3_tts` | Qwen3-TTS (0.6B/1.7B) | Pesado | Recomendada | 4–8 GB RAM | Apache-2.0 (confirmar no model card) · [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) · [HF](https://huggingface.co/collections/Qwen/qwen3-tts) | Opcional |
| `chatterbox` | Chatterbox Multilingual pt-BR | Pesado | Recomendada | 6–8 GB RAM | Conferir model card/marca d'água · [chatterbox](https://github.com/resemble-ai/chatterbox) · [pt-BR](https://huggingface.co/ResembleAI/Chatterbox-Multilingual-pt-br) | Opcional |
| `cosyvoice` | CosyVoice | Não recomendado | Sim | 8+ GB RAM | Conferir repositório · [CosyVoice](https://github.com/FunAudioLLM/CosyVoice) | Experimental |

### B) Modelos/provedores executados na nuvem (Supabase `tts`)

| ID | Provedor | Uso |
|---|---|---|
| `gemini` | Google Gemini TTS (`3.8-flash-lite-tts`, `3.8-flash-tts`, `3.1-flash-tts-preview`, `2.5-flash-preview-tts`) | Principal na nuvem (com rotação de chaves do dispositivo) |
| `openai` / `elevenlabs` / `groq` / `google_cloud` | Provedores externos configurados em **Configurações → Inteligência Vocal** | Fallback automático por prioridade quando habilitados |
| `translate` | Google Tradutor TTS (`tw-ob` → `gtx`) | Fallback gratuito automático em cota excedida (não cacheado no `tts_cache`) |

## 3. Instalação e uso

### Diagnóstico e teste imediato (Windows, zero download)

```powershell
python ferramentas/tts-local-agent.py --diagnose
python ferramentas/tts-local-agent.py --self-test
```

### Subir a API local

```powershell
# Opcional: exigir token local
$env:TTS_LOCAL_TOKEN = "seu-token-local"
python ferramentas/tts-local-agent.py --serve --port 8782
```

### Instalar Kokoro-82M (ONNX em ambiente virtual isolado)

```powershell
python -m venv .venv_tts
.\.venv_tts\Scripts\Activate.ps1
pip install kokoro-onnx
```

Baixe manualmente dos links oficiais (`kokoro-v1.0.onnx` e `voices-v1.0.bin`) para `%USERPROFILE%\.canalqb_tts\models\kokoro\`.

### Instalar Piper TTS (reserva leve)

Baixe o executável `piper` oficial e uma voz `pt_BR` (ex.: `pt_BR-faber-medium.onnx` + `.onnx.json`, verificando o `MODEL_CARD`) para `%USERPROFILE%\.canalqb_tts\models\piper\`.

## 4. Testes reais registrados

- **Data:** 2026-12-27
- **Hardware:** Windows 11, 12 threads CPU, 15,7 GB RAM, 113,65 GB livres, Python 3.15.2
- **Backend testado:** `windows_sapi` (nativo offline)
- **Resultado (`--self-test`, 12/12 casos pt-BR):** **12/12 OK** — RTF entre `0,18` (texto longo) e `0,722` (fala calma), áudios WAV de 260 KB a 952 KB, sem travamento.
- **Kokoro / Piper / Qwen3 / Chatterbox / CosyVoice:** ainda não baixados/testados nesta máquina (marcados como `not_installed`).
