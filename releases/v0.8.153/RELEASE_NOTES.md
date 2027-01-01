# Release v0.8.153 — WhatsApp: Apagar Mensagens vs. Apagar Contato + Bloqueio de Números Repetidos

## Alterações
- **Apagar todas as mensagens != Apagar contato:**
  - **Apagar mensagens (`clear_chat_messages`, ícone `fa-broom`):** remove somente o histórico de mensagens e sessões do contato, mantendo o contato ativo e visível na lista, na barra lateral e no Google Drive.
  - **Apagar contato (`delete_contact`, ícone `fa-user-xmark`):** remove o contato da lista autorizada (`esp32.whatsapp_allowed_numbers`) e sincroniza a remoção no Google Drive (`config_whatsapp.json`).
- **Proibição de números repetidos (frontend + backend):**
  - Normalização canônica e verificação completa de variantes (`+55`/sem `55`, com/sem 9º dígito para todos os prefixos `91–99`) bloqueando duplicatas instantaneamente na interface e com `HTTP 409` (`duplicate: true`) em `add_number` e `update_number`.
- **Escala para listas grandes em datas comemorativas (`holiday_audio.ts`):**
  - Lotes paralelos de 6 contatos com encadeamento automático imediato quando houver mais de 15 contatos pendentes.

## Validação ao vivo
- `whatsapp-config` e `whatsapp-webhook` publicados em produção; firmware **`0.8.153`** gravado na placa ESP32-S3 (`COM3`).
- Bloqueio validado ao vivo para número idêntico, sem DDI `55` e sem o 9º dígito (`ok: false, duplicate: true`).
- `clear_chat_messages` validado mantendo o contato na lista; `delete_contact` validado removendo o contato.
