# Knowledge Agent (Base de Manuais Tecnicos)

Servico local em Python que le, indexa e pesquisa os manuais tecnicos da pasta
`manuais/` (PDF, DOCX, TXT/MD/CSV, XLSX, PPTX, HTML, imagens e links `.url`/`.webloc`)
usando SQLite + FTS5 e pesquisa hibrida com sinonimos PT/EN, codigos de erro,
part numbers e imagens extraidas.

Arquivo principal: `ferramentas/knowledge-agent.py`
Dados gerados (fora do Git): `technical-knowledge-data/knowledge.db` e
`technical-knowledge-data/extracted_images/`.

## Como iniciar

Opcao 1 (Windows): execute `ferramentas/iniciar-knowledge-agent.bat`.

Opcao 2 (linha de comando, a partir da raiz do projeto):

```powershell
python ferramentas\knowledge-agent.py --serve --host 0.0.0.0 --port 8772
```

O host `0.0.0.0` e necessario para o ESP32 (na mesma rede local) alcancar a API.
Use `--host 127.0.0.1` apenas se for consultar somente do proprio PC.

### Indexacao e CLI

```powershell
python ferramentas\knowledge-agent.py --index
python ferramentas\knowledge-agent.py --reindex
python ferramentas\knowledge-agent.py --status
python ferramentas\knowledge-agent.py --search "Lexmark M3350 atolamento de papel 23.04"
```

Opcoes uteis:

- `--ocr`: habilita OCR via Tesseract nas imagens extraidas (opcional; o Tesseract
  precisa estar instalado, ex.: `C:\Program Files\Tesseract-OCR\tesseract.exe`).
- `--fetch-links`: tenta ler URLs publicas de arquivos `.url`/`.webloc` com
  protecao contra SSRF (bloqueia IPs privados/loopback/link-local).
- `--no-images`: nao extrai imagens durante a indexacao.
- `--manuais <pasta>` / `--data <pasta>`: sobrescreve os diretorios padrao
  (`manuais/` e `technical-knowledge-data/`).
- `--watch-interval <segundos>`: intervalo do watcher que reindexa alteracoes
  (padrao 30 s).

## API HTTP

Base padrao: `http://<IP-DO-PC>:8772`

| Metodo | Rota | Descricao |
| --- | --- | --- |
| GET | `/health` | Verificacao simples de disponibilidade |
| GET | `/status` | Status do indice (documentos, chunks, partes, imagens, OCR) |
| GET | `/statistics` | Estatisticas detalhadas da base |
| GET | `/documents` | Lista de documentos indexados |
| POST | `/search` | Pesquisa hibrida (`{"query":"...","top_k":8}`) |
| POST | `/equipment` | Identifica equipamento/marca/modelo/documentos |
| POST | `/parts` | Busca part numbers e pecas |
| POST | `/procedures` | Busca procedimentos/trechos |
| POST | `/images` | Busca imagens extraidas |
| POST | `/reindex` | Forca reindexacao (`{"force":true}`) |
| POST | `/cache/clear` | Limpa o cache de consultas |
| GET | `/images/<arquivo>` | Serve uma imagem extraida |

A resposta de `/search` inclui `ok`, `query`, `equipment`, `procedures`,
`parts`, `images`, `sources`, `chunks`, `cached`, `generated_at`, `ocr` e
`search_mode` (`hybrid-fts5-synonyms`).

Autenticacao opcional: defina a variavel de ambiente `KNOWLEDGE_TOKEN` para
exigir o cabecalho `x-api-token` nas rotas da API. Observacao: o proxy atual do
ESP32 (`/api/knowledge`) nao envia esse cabecalho; se usar token, o acesso direto
pelo navegador/PC deve envia-lo ou o firmware precisara ser estendido.

## Integracao com o chat (ESP32)

1. Em **Configuracoes > Personalizacao**, preencha **Base de manuais (Knowledge API)**
   com o IP do PC que roda o servico (padrao `http://192.168.0.2:8772`).
2. No chat, o agente reconhece comandos e perguntas como:
   - `/manual atolamento de papel 23.04`
   - `/kb Lexmark M3350`
   - `/diagnostico papel preso`
   - `consultar manual ...`, `qual o procedimento ...`, `part number ...`,
     `imagem do manual ...`
3. Perguntas tecnicas no chat geral recebem contexto resumido dos manuais
   (procedimentos, pecas, imagens e fontes) quando a base esta disponivel.
4. Durante a abertura de chamado, o agente consulta a base apenas para sugerir
   procedimentos, pecas e imagens. Testes recomendados pelo manual **nao** sao
   gravados automaticamente em "Testes Realizados"; o usuario confirma o que foi
   realmente feito.

### Proxy HTTPS do ESP32 (FW 0.8.10+)

A pagina e servida por HTTPS (`https://esp32.canalqb.com.br`), portanto o
navegador nao pode chamar diretamente a API HTTP local (mixed content). O
firmware expoe:

- `POST /api/knowledge` com corpo
  `{"kb_url":"http://192.168.0.2:8772","path":"/search","method":"POST","body":{"query":"...","top_k":3}}`
- `GET /api/knowledge/image?file=<arquivo>&kb_url=<url-codificada>`

O proxy so aceita `http://` para IPv4 privado (RFC1918/loopback) e rotas de
leitura da whitelist da API (`/search`, `/status`, `/health`, `/statistics`,
`/documents`, `/equipment`, `/parts`, `/procedures`, `/images`), bloqueando SSRF,
caminhos arbitrarios e rotas mutaveis (`/reindex` e `/cache/clear` ficam
disponiveis apenas direto na API local/CLI). Em HTTP direto na LAN
(`http://192.168.0.15/`), o frontend tambem pode chamar a API diretamente como
fallback.

## Seguranca e privacidade

- `manuais/` e `technical-knowledge-data/` estao no `.gitignore` e nao sao
  publicados no GitHub sem confirmacao explicita.
- O servico nao envia manuais para servicos externos; a indexacao e local.
- Ao expor `--host 0.0.0.0`, restrinja a porta 8772 ao perfil de rede privada
  no firewall do Windows.
- Nao ha segredos no codigo; chaves ficam em arquivos locais ignorados pelo Git.

## Limitacoes atuais

- A busca e hibrida por FTS5 + sinonimos PT/EN + boosts de equipamento/codigo/
  part number; ainda **nao** usa embeddings nem banco vetorial (ChromaDB).
- OCR e opcional (`--ocr`) e cobre imagens extraidas; PDFs digitalizados sem
  camada de texto podem ter extracao limitada.
- O watcher reindexa automaticamente alteracoes em `manuais/` a cada 30 s.
- O proxy do ESP32 nao encaminha `KNOWLEDGE_TOKEN` (ver observacao acima).
- O nome completo do Google para preencher "Contato no local" depende do
  backend OAuth retornar `name`/`account_name`; quando disponivel, o frontend usa
  `drv.name || drv.account_name || drv.full_name`.

## Solucao de problemas

- Verifique se o servico esta no ar: `GET http://127.0.0.1:8772/status`.
- Teste a busca: `POST http://127.0.0.1:8772/search` com
  `{"query":"atolamento de papel 23.04","top_k":3}`.
- Teste o proxy pelo ESP32:
  `POST https://esp32.canalqb.com.br/api/knowledge` com `kb_url`, `path` e `body`.
- Se o ESP32 nao alcancar o PC, confirme que ambos estao na mesma sub-rede e
  libere a porta TCP 8772 no firewall do Windows para redes privadas.
- Nesta maquina, as portas 8770 e 8771 ja estao ocupadas por servicos locais do
  cloudflared (`auth_server.py` e `supervisor.py`); por isso o padrao do
  Knowledge Agent foi definido como **8772**. Se outra maquina usar outra porta,
  ajuste `--port` no `.bat` e o campo **Base de manuais (Knowledge API)** nas
  configuracoes do agente.
- Se a pagina HTTPS mostrar erro de base indisponivel, confirme o IP configurado
  em Configuracoes > Personalizacao e se o firmware e 0.8.10 ou superior.
