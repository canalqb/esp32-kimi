# Release v0.8.149 — Mobilidade Multi-Wi-Fi (até 16 localidades na NVS) + Revelar Senha com Ícone do Olho (`fas fa-eye`)

**Data:** 2026-12-31
**Firmware ESP32-S3:** `0.8.149` (`firmware.bin`: 1.939.280 bytes, SHA-256 `ba40583c69aff06d41a803d855a1a12c02d2da5ef1f370d209fa64467799bbda`)

## Novidades

### 1. Mobilidade entre localidades — até 16 redes Wi-Fi salvas na NVS
- **`firmware/src/wifi_store.h`:** capacidade ampliada para **16 perfis Wi-Fi salvos localmente na NVS** (1 principal + até 15 redes adicionais), permitindo levar o ESP32 entre casa, escritório, filiais e clientes sem precisar reconfigurar.
- **`firmware/src/main.cpp`:**
  - Scan prévio no boot seleciona primeiro apenas as redes salvas visíveis naquela localidade (da mais forte para a mais fraca), evitando perder tempo tentando redes de outros locais.
  - `GET /api/wifi/profiles` agora suporta `&scan=1` (lista redes 2.4 GHz próximas clicáveis ordenadas por sinal) e `&reveal=1` (restrito ao administrador validado, para revelar senhas salvas sob demanda; omitido por padrão).

### 2. Botão de Revelar Senha com Ícone do Olho (`fas fa-eye` / `fa-eye-slash`) + CSS dedicado
- **`firmware/web/agent.html`:**
  - CSS dedicado para `.sec-wrap`, `.sec-eye`, `.sec-eye i.fas`, `.sec-eye.on`, `.wp-pass-pill`, `.wp-pass-eye` e `.wp-chip`.
  - Na lista **Redes Wi-Fi salvas no ESP32 (`0/16`)**, cada rede salva exibe senha mascarada com botão **olho (`fas fa-eye` / `fas fa-eye-slash`)** para revelar/ocultar + botão **Buscar próximas** (`fas fa-tower-broadcast`) com chips clicáveis para preencher SSID e senha.
- **`firmware/src/portal_html.h`:**
  - Adicionado botão de revelar/ocultar senha com ícone do olho em todos os campos `.secret` do portal AP offline (`192.168.4.1`).
