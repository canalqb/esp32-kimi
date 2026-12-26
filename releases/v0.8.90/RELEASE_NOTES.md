## Destaques da v0.8.90

- **Menu lateral (`#side`) sempre carregado com itens e subitens**:
  - Todos os itens do menu (Chamados, Sessões, MCP, Projetos, Rede, Bluetooth, Biblioteca e WhatsApp) permanecem visíveis e navegáveis desde o boot, sem ocultação quando o Google Drive ainda está verificando ou desconectado.
  - Novo pré-carregamento completo (`sideLoadAll` + `renderSideAll`) ao conectar o Drive, atualizando Sessões, Projetos, MCP, Chamados, WhatsApp e Rede automaticamente.
  - Cache local `qb_tree` ampliado para incluir servidores MCP e contatos/sessões do WhatsApp, exibindo todos os itens e subitens em 0 ms ao recarregar.
  - Estado dos ramos abertos persistido em `localStorage` (`qb_side_branches`).
  - Quando o Drive está desconectado, cada ramo exibe ação rápida para conectar o Google Drive diretamente.
- **Acesso rápido e lógico às configurações do Google Drive**:
  - Nova aba dedicada **Google Drive** (`#cs-drive`) em Configurações, abrindo instantaneamente (sem esperar `checkGate()`).
  - Botão dedicado **Google Drive** no rodapé do menu lateral (`#openDriveCfgBtn`) com indicador ao vivo (`conectado`, `definir pasta`, `verificando...`, `desconectado`).
  - Tag de conta no cabeçalho de Configurações clicável para ir direto à aba Google Drive; `openCfg()` abre `Google Drive` automaticamente quando desconectado (e `Geral` quando conectado).
  - Redirecionamento inteligente: tentar abrir abas que dependem do Drive estando desconectado leva direto para a aba **Google Drive**.
  - Ações centralizadas na aba Drive: conectar/trocar conta, sair, verificar agora, alterar/salvar pasta raiz `CanalQb_AI/` inline, abrir pasta no Drive e recarregar o menu lateral.
