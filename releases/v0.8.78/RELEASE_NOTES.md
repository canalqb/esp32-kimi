# Firmware 0.8.78

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release adiciona o menu de comandos `/` no campo de mensagem do painel: `/biblioteca` fica sempre no topo e, na sequencia, aparecem os comandos dos servidores MCP instalados (`/base44 - list_user_apps`, `/base44 - read_file`, `/base44 - Ajuda de comandos.`). Clicar em um comando insere apenas o nome da ferramenta no prompt; quando ha nomes duplicados entre MCPs, insere `comando - servidor` (ex.: `list_user_apps - base44`). A entrada de Ajuda abre um modal com todos os comandos MCP e permite inserir o comando na posicao do cursor no prompt.

## Mudancas

- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Novo menu `/` (`#slashMenu`) com `/biblioteca` sempre no topo.
  - Lista comandos das ferramentas MCP habilitadas e automaticas (`habilitada` e `exigeAprovacao: false`) dos servidores ativos e conectados, no formato `/servidor - comando`.
  - Entrada `/servidor - Ajuda de comandos.` por servidor; nunca insere esse texto no prompt, apenas abre o modal.
  - Clique em comando insere apenas o nome da ferramenta (com espaco final) substituindo o trecho `/...` digitado ate o cursor e preservando o restante do prompt.
  - Desambiguacao automatica: se 2 ou mais MCPs tiverem o mesmo nome de comando, insere `comando - servidor` (ex.: `list_user_apps - base44`).
  - Modal **Ajuda de comandos MCP** (`#pMcpHelp`): lista todos os comandos agrupados por servidor com descricao; comandos desabilitados ou que exigem aprovacao aparecem em cinza e nao sao clicaveis; clicar em um comando disponivel insere no prompt na posicao em que o cursor estava ao abrir o modal.
  - Carregamento automatico da configuracao MCP do Drive (cache em memoria de 60 s) com atualizacao do menu e do modal ao terminar; filtro por servidor/comando; fechamento ao digitar espaco apos comando completo.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.78; HTML embutido reconstruido (`agent_html.h`).
- **Documentacao:** `docs/MCP.md` (secao de comandos MCP no prompt e Ajuda de comandos).

## Verificacao

- Teste unitario Node da logica extraida do painel (`scratch/test_slash_menu_0_8_78.mjs`): 35 verificacoes OK (biblioteca no topo, itens `/base44 - list_user_apps` e `/base44 - Ajuda de comandos.`, filtro, insercao apenas do nome, duplicados `list_user_apps - base44`, comando unico, ajuda sem inserir texto, modal inserindo na posicao do cursor, carregamento assincrono do MCP).
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido; `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.78` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- O menu `/` exibe apenas ferramentas MCP executaveis automaticamente pelo agente (`habilitada` e sem aprovacao); ferramentas desabilitadas ou com aprovacao aparecem somente no modal de ajuda, em cinza, e nao podem ser inseridas.
- A insercao do nome do comando no prompt depende do modelo interpretar e chamar a ferramenta MCP correspondente; nao ha execucao direta da ferramenta pelo clique.
- O carregamento da lista MCP usa o proxy `/api/mcp` do ESP32 e pode levar alguns segundos na primeira abertura do menu.
