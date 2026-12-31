# Release v0.8.146 — Multi-Wi-Fi NVS com Failover Automático & Plugin NotebookLM (Ativar/Desativar + Descrição de Vídeos)

**Data:** 2026-12-31
**Firmware ESP32-S3:** `0.8.146` (`firmware.bin`: 1.934.800 bytes, SHA-256 `a7278cf8408eb550b662b7b807b4efc3fc830c2cefc5ecf6f6118a4b42dd9117`)

## Novidades

### 1. Multi-Wi-Fi na NVS + Compatibilidade 2.4 GHz + Failover Automático
- **`firmware/src/wifi_store.h`:** suporte a até 7 perfis Wi-Fi salvos exclusivamente na NVS do ESP32 (1 principal + até 6 redes de backup), preservando a rede anterior automaticamente ao salvar uma nova.
- **`firmware/src/main.cpp`:**
  - Compatibilidade aprimorada em 2.4 GHz (`WIFI_BW20`, `WIFI_AUTH_WPA_PSK`, `WIFI_ALL_CHANNEL_SCAN`, `WIFI_CONNECT_AP_BY_SIGNAL`, `WIFI_PS_NONE` e `WiFi.disconnect(false, true)` sem desligar o rádio).
  - Scan prévio no boot para escolher automaticamente a rede salva de melhor sinal (RSSI).
  - Diagnóstico de eventos L2/DHCP (`ARDUINO_EVENT_WIFI_STA_CONNECTED`, `ARDUINO_EVENT_WIFI_STA_GOT_IP`, `ARDUINO_EVENT_WIFI_STA_DISCONNECTED` com `reason` code) + reenvio automático de `DHCP DISCOVER` aos 4,5 s quando associado em L2 sem IP.
  - Failover automático entre redes salvas (12 s sem associar L2 ou 16 s sem resposta DHCP).
  - Novo endpoint administrativo `GET/POST /api/wifi/profiles` + painel **Redes Wi-Fi salvas no ESP32 (failover automático)** em **Configurações → Rede, diagnóstico e sobre**.

### 2. Plugin NotebookLM (Ativar / Desativar) + Descrição de Vídeos (Chat Web & WhatsApp)
- **`firmware/web/agent.html` (`Configurações → MCP`):** novo card **Plugins do Agente** com chave **Ativar / Desativar** para **NotebookLM (Google — Descrição de Vídeos & Cadernos)**, criando/conectando automaticamente o servidor MCP oficial (`https://notebook.googleapis.com/mcp`) via OAuth Google Drive ou pausando quando desativado.
- **`supabase/functions/_shared/video_describe.ts`, `ai-router/index.ts` e `whatsapp-webhook/index.ts`:**
  - Detecção unificada no Chat Web e WhatsApp para pedidos de descrição/análise/resumo de vídeos (YouTube e links diretos de vídeo).
  - Respeita o estado **Ativado / Desativado** do plugin NotebookLM.
  - Integra ferramentas do MCP NotebookLM quando conectadas + análise multimodal de vídeo via Gemini (`gemini-2.5-flash` com `fileData`), descrevendo cenas, falas, textos na tela e marcações de tempo (`MM:SS`), com fallback automático de metadados oEmbed.
