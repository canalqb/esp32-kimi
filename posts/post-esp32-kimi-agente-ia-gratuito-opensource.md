# ESP32-Kimi: transforme seu ESP32 em um agente de Inteligência Artificial gratuito, com WhatsApp, automações, rede, Bluetooth e muito mais!

**Já imaginou ter um agente de Inteligência Artificial completo, gratuito e de código aberto capaz de conversar com você pelo Chat Web e pelo WhatsApp, executar tarefas, auditar sua rede, comunicar-se via Bluetooth e SNMP, abrir chamados, editar projetos e se conectar a milhares de ferramentas MCP — tudo integrado a um ESP32-S3?**

Essa é a proposta do **ESP32-Kimi**, desenvolvido e liberado gratuitamente pelo **@CanalQb** para toda a comunidade.

🔗 **Projeto oficial (único link do repositório):** [https://github.com/canalqb/esp32-kimi](https://github.com/canalqb/esp32-kimi)

---

## O que é o ESP32-Kimi?

O **ESP32-Kimi** é uma plataforma de agente de Inteligência Artificial multiusuário que reúne hardware de baixo custo (**ESP32-S3**), armazenamento privado no **Google Drive** pessoal de cada usuário (`CanalQb_AI/`) e funções serverless em nuvem.

Em vez de exigir comandos rígidos entre chaves, o sistema utiliza o **Universal Intent Understanding Engine (UIUE)** — compartilhado entre o **Chat Web** e o **WhatsApp** — para compreender linguagem natural, sinônimos, linguagem informal, erros de digitação, contexto das mensagens anteriores e tarefas compostas.

Exemplos de solicitações naturais:
- *"Crie um post sobre tecnologia."*
- *"Pesquise na internet e monte um resumo."*
- *"Descubra quais equipamentos estão na rede."*
- *"Abra um chamado relatando um problema e anexe a foto."*
- *"Envie essa resposta em áudio pelo WhatsApp."*
- *"Verifique meus chamados e gere um relatório completo."*

---

## Quem é o Administrador e como funciona o controle de acesso?

| Perfil | Como é definido | O que acessa |
| --- | --- | --- |
| **Visitante (sem login)** | Acesso sem autenticar no Google OAuth. | **Somente o Chat público** (não acessa Chamados, Sessões, MCP, Projetos, Rede, Bluetooth, Biblioteca, WhatsApp nem Configurações). |
| **Usuário Logado** | Qualquer usuário autenticado com sua própria conta Google OAuth. | Chat, suas Sessões, Projetos, Biblioteca, MCPs, Chamados, WhatsApp próprio, Rede do dispositivo atual (via agente local) e suas Configurações — tudo isolado no próprio Google Drive. |
| **Administrador** | **O primeiro usuário que realiza o login via Google OAuth no ESP32** após a instalação ou reset de fábrica. | Todos os recursos + controles administrativos, rede doméstica do ESP32 e seção **Cloudflare / Acesso Externo**. |

No rodapé da barra lateral, o usuário logado vê sua **foto e login OAuth**; ao clicar, o menu sobe com **Configurações** e **Sair (Google)** (com confirmação modal antes de encerrar a sessão). Todos os modais possuem título, botão **X** e fechamento com **ESC**.

---

## Principais funcionalidades (validadas no repositório)

### 1. Conversação inteligente por Chat Web (UIUE)
- Nova sessão imediata ao clicar em **Chat**, preservando o histórico no Drive.
- Menu de atalhos `/` (`/biblioteca`, `/player`, `/maps` e ferramentas MCP conectadas).
- Seletor de modelos multi-provedor priorizando modelos gratuitos com fallback automático.
- Geração de documentos em background (HTML, Markdown, PDF, DOCX, TXT, JSON) salvos na **Biblioteca** pessoal.
- **Busca Web gratuita sem chave de API** (SearXNG opcional + DuckDuckGo HTML com proteção SSRF) e integração **Google Maps** (`/maps`).

### 2. WhatsApp Business Cloud API (Oficial e Multiusuário)
- **Quem tem acesso:** nas conversas diretas, **somente números autorizados** na allowlist da conta recebem resposta. Números desconhecidos são registrados como *não autorizados* sem resposta automática até serem aprovados no painel. Em grupos (adicionados por link de convite), o agente responde apenas quando mencionado com `@`.
- Vínculo individual de conta Google OAuth e perfil por número de telefone.
- Áudio bidirecional (transcrição STT + resposta em voz OGG/Opus), leitura de imagens com **QR Code e códigos de barras**, leitura de anexos (CSV, PDF, DOCX, TXT), **listas interativas paginadas** e botões de ação.
- Moderação completa: edição de contato, bloqueio, banimento, exclusão de conversas/grupos, lembrete positivo por DDD/horário, foto de perfil editável e **punição anti-spam automática de 15 minutos** para 10+ mensagens em 1 minuto.

### 3. Abertura, acompanhamento e relatórios de chamados
- Funciona no **Chat Web** e no **WhatsApp** integrado aos portais corporativos cadastrados pelo próprio usuário (com credenciais cifradas e sessão persistente).
- Validação automática de séries de impressoras corporativas, cadastro de localidades por código/CEP (com endereço, complemento, CNPJ e segundo contato), script revisável com anexo de imagens e monitoramento diário.
- Relatórios analíticos automáticos para consultas quantitativas (visão geral, evolução mensal, distribuição geográfica, tempo médio/mínimo/máximo de solução e recorrências), sem inventar dados.

### 4. MCPs (35.000+ servidores) e Skills modulares
- Suporte nativo a servidores MCP remotos via **HTTPS (Streamable HTTP / SSE)** com proteção SSRF, OAuth 2.0/Bearer/API Key, ferramentas novas entrando desabilitadas e exigindo aprovação, catálogo integrado em português com mais de 35.000 servidores deduplicados e integração com **NotebookLM** via OAuth Google.
- **Skills** e regras modulares carregadas sob demanda conforme a tarefa.

### 5. Projetos (IDE Split-View) e Biblioteca
- Árvore recursiva sincronizada com pastas e subpastas no Google Drive.
- Tela dividida ao abrir qualquer arquivo: **Assistente de IA contextualizado** à esquerda e **Editor** à direita (abas, 20 níveis de desfazer/refazer, diff, testes, download, manter original e envio ao MCP de origem).

### 6. Rede, Wi-Fi, Bluetooth (BLE/SPP), SNMP/MIB e Central de Equipamentos
- Scanner de rede paralelo (SSDP/DLNA/UPnP + agente local + sub-rede) e **Auditoria Wi-Fi com IA**.
- **Módulo Bluetooth universal** (BLE GATT + Classic SPP, 5 níveis de permissão, configuração segura em 11 etapas com confirmação e rollback, gateway REST/MQTT/SNMP).
- **SNMP v1/v2c/v3** com parser de MIBs/OIDs, coletor assíncrono (`pysnmp 7` + fallback nativo) e serviços `systemd`.
- Na barra lateral de **Rede**, **Bluetooth** e **WhatsApp**: **1 clique** expande/colapsa e **2 cliques** carrega o relatório.

### 7. Inteligência Vocal, Imagens, Agendamentos e Player no Edge
- **Inteligência Vocal** com modo **Adaptação Inteligente** e **18 personalidades vocais**, além de suporte a TTS local gratuito.
- Motor de geração e pesquisa de imagens, **Player multimídia no edge** com legendas e monitoramento/agendamento periódico de tarefas e chamados.

### 8. Todas as 20 seções de Configurações
1. Google Drive · 2. Geral · 3. Aparência (claro/escuro) · 4. Notificações · 5. Voz · 6. Inteligência Vocal · 7. Personalização · 8. Chamados (padrões e localidades) · 9. Teclado · 10. Chats / Sessões · 11. Controlar dados · 12. Tokens e APIs (com botão visualizar senha) · 13. Imagens e Geração · 14. Portais / Credenciais (cofre cifrado, cache de sessão, OTP/captcha no edge e log de erros) · 15. WhatsApp · 16. Cloudflare / Externo (somente admin) · 17. Modelos / Extensões · 18. MCP · 19. Interpretação / UIUE (simulador, limites de confiança e aprendizado) · 20. Rede e Sobre.

---

## Transparência e como começar

> **Atenção:** o código-fonte do **ESP32-Kimi** é 100% gratuito e open-source, mas serviços externos (provedores de IA, APIs de mensageria e hospedagem serverless) possuem limites, cotas gratuitas e políticas próprias.

```bash
git clone https://github.com/canalqb/esp32-kimi.git
cd esp32-kimi
```

🔗 **Acesse gratuitamente:** [https://github.com/canalqb/esp32-kimi](https://github.com/canalqb/esp32-kimi)

*Desenvolvido e compartilhado gratuitamente por **@CanalQb** (`https://canalqb.com.br`) — Feito com Master Rules v9.6.*
