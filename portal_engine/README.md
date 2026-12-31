# Portal Engine (CanalQb)

Motor local de aprendizado e automacao de portais web. Documentacao completa em
[`docs/PORTAL_ENGINE.md`](../docs/PORTAL_ENGINE.md).

## Inicio rapido (automatico)

Execute uma vez no PC:

```powershell
portal_engine\iniciar-portal-engine.bat
```

O script instala as dependencias se faltarem, registra o autostart do Windows
(`CanalQbPortalEngine.vbs`) e inicia o servico local. A partir dai o servico:

- importa automaticamente os portais cadastrados no CanalQb (Supabase) e o
  refresh token do Google Drive para o cofre local criptografado;
- aprende/atualiza os portais ativos com Playwright + modelo instalado;
- sincroniza o conhecimento com o Google Drive (`CanalQb_PortalEngine/`);
- sobe a API HTTP local em `http://127.0.0.1:8790` e o MCP Streamable HTTP em
  `http://127.0.0.1:8788/mcp`.

Outros scripts:

```powershell
portal_engine\status-portal-engine.bat            # status do servico/API
portal_engine\parar-portal-engine.bat             # para o servico
portal_engine\instalar-autostart-portal-engine.bat # so instala o autostart
```

## Uso manual / CLI

```powershell
python -m pip install -r portal_engine/requirements.txt
$env:PORTAL_ENGINE_MODEL = "heuristic"   # opcional: forca analise offline
python -m portal_engine service --once --discover   # sync + aprender pendentes + Drive e sai
python -m portal_engine service --host 127.0.0.1 --port 8790
python -m portal_engine register --name "Meu Portal" --url https://exemplo.com --username usuario --ask-password
python -m portal_engine discover portal_001
python -m portal_engine request portal_001 "ler o conteudo do portal"
```

Servidor MCP (stdio):

```powershell
python -m portal_engine mcp --transport stdio
```

API HTTP local (modo simples, sem worker automatico):

```powershell
python -m portal_engine serve --port 8790
```

## Uso pelo chat do CanalQb

Com o servico rodando, a tela **Configuracoes > Portais** mostra o cartao
**Motor de Portais** e o chat aceita:

- `/motor` — status do motor;
- `/motor sincronizar` — importa portais/Drive do CanalQb;
- `/motor drive` — sincroniza o conhecimento com o Google Drive;
- `/motor aprender <portal>` — aprende/atualiza um portal;
- `/motor <portal> <pedido>` — executa um pedido no portal;
- frases naturais como `aprender portal support_portal`, `sincronizar motor`,
  `sincronizar drive` e `motor do portal support_portal: ler o conteudo`.

## Testes

```powershell
$env:PORTAL_ENGINE_MODEL = "heuristic"
python -m unittest portal_engine.tests.test_portal_engine -v
python -m unittest portal_engine.tests.test_auto_service -v
```

Dados locais (`portal_engine/data/`) e cofre (`portal_engine/vault/`) sao ignorados pelo Git.
Nunca versione credenciais, `vault.key`, `vault.json`, `leitura/portal_engine_sync_token.txt` ou
arquivos de `data/`.
