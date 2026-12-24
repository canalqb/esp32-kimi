# Portal Engine (CanalQb)

Motor local de aprendizado e automacao de portais web. Documentacao completa em
[`docs/PORTAL_ENGINE.md`](../docs/PORTAL_ENGINE.md).

## Inicio rapido

```powershell
python -m pip install -r portal_engine/requirements.txt
$env:PORTAL_ENGINE_MODEL = "heuristic"   # opcional: forca analise offline
python -m portal_engine init
python -m portal_engine register --name "Meu Portal" --url https://exemplo.com --username usuario --ask-password
python -m portal_engine discover portal_001
python -m portal_engine request portal_001 "ler o conteudo do portal"
```

Servidor MCP (stdio):

```powershell
python -m portal_engine mcp --transport stdio
```

API HTTP local:

```powershell
python -m portal_engine serve --port 8787
```

Testes:

```powershell
$env:PORTAL_ENGINE_MODEL = "heuristic"
python -m unittest portal_engine.tests.test_portal_engine -v
```

Dados locais (`portal_engine/data/`) e cofre (`portal_engine/vault/`) sao ignorados pelo Git.
Nunca versione credenciais, `vault.key`, `vault.json` ou arquivos de `data/`.
