# Integracao Google Maps (conhecimento compartilhado do ESP32)

Esta pasta contem o modulo Python de referencia da integracao Google Maps do agente
CanalQb/ESP32. A implementacao de producao roda no servidor (Supabase Edge Functions:
`supabase/functions/_shared/maps.ts` e `supabase/functions/maps/index.ts`), usando a
mesma logica de roteamento, formatacao e visualizacao.

## Objetivo

Permitir que qualquer usuario autenticado consulte o Google Maps pelo agente sem
cadastrar chave propria:

- pesquisar estabelecimentos, enderecos e pontos de interesse;
- encontrar locais proximos (do usuario ou de um endereco de referencia);
- converter endereco em coordenadas e coordenadas em endereco;
- calcular rotas (carro, a pe, bicicleta, transporte publico) e distancias;
- autocompletar enderecos e consultar detalhes (telefone, site, horarios, avaliacoes);
- exibir mapa interativo no chat e links de navegacao para o Google Maps.

## Arquitetura

```
ESP32 / navegador
   -> /api/maps (proxy no firmware) ou /ai-router (chat)
      -> Supabase Edge Function maps / _shared/maps.ts
         -> Places API (New) / Routes API (Google Maps Platform)
            -> credencial GOOGLE_MAPS_API_KEY (secret do servidor)
```

- O ESP32 e o navegador nunca recebem a chave.
- O mapa exibido na conversa e desenhado com Leaflet + tiles publicos do
  OpenStreetMap (com fallback SVG inline). Nenhuma chamada do frontend usa a chave.
- A chave fica somente em `GOOGLE_MAPS_API_KEY` nos secrets das Edge Functions.

## APIs usadas

| API | Status | Uso |
| --- | --- | --- |
| Places API (New) `places:searchText` | primaria | busca por texto, geocodificacao, busca proxima por palavra-chave |
| Places API (New) `places:searchNearby` | primaria | locais proximos por tipo, geocodificacao reversa |
| Places API (New) `places:autocomplete` | primaria | sugestoes de enderecos e locais |
| Places API (New) `places/{id}` | primaria | detalhes (telefone, site, horarios, avaliacoes) |
| Routes API `directions/v2:computeRoutes` | primaria | rotas, passos, polyline, distancia e duracao |
| Geocoding API | fallback opcional | usado apenas se ativado no projeto Google Cloud |
| Maps Static API | opcional | imagem estatica; retorna erro amigavel se nao ativada |

Observacao: no projeto Google Cloud atual, apenas Places API (New) e Routes API
estao ativadas. As APIs legadas (Places legacy, Directions legacy, Distance Matrix
legacy, Geocoding e Static Maps) retornam `REQUEST_DENIED`/403 e por isso nao sao
usadas como caminho principal.

## Configuracao

1. Ative no Google Cloud as APIs **Places API (New)** e **Routes API**.
2. Restrinja a chave por API (somente essas APIs) e, se possivel, por IP/backend.
3. Configure o secret no Supabase (nunca no repositorio):
   `GOOGLE_MAPS_API_KEY=<chave>`
4. Aplique a migration `supabase/migrations/0026_maps_usage.sql`.
5. Publique as Edge Functions `maps` e `ai-router`.

Variaveis opcionais (secrets das Edge Functions):

- `MAPS_DAILY_LIMIT_PER_DEVICE` (padrao 300)
- `MAPS_HOURLY_LIMIT_PER_DEVICE` (padrao 60)
- `MAPS_CACHE_TTL_SECONDS` (opcional, sobrescreve o TTL padrao)

## Seguranca

- A chave e lida apenas de `GOOGLE_MAPS_API_KEY` no servidor.
- Todas as mensagens de erro passam por `redact()` para remover `AIza...`.
- O gateway so chama hosts oficiais por HTTPS (`places.googleapis.com`,
  `routes.googleapis.com`, `maps.googleapis.com`).
- Entradas sao validadas: tamanho de texto, coordenadas (-90..90, -180..180, sem 0,0),
  raio (50..50000 m), quantidade de resultados (1..10), `place_id`, modo de viagem.
- As respostas e logs nunca incluem a chave, URLs com chave ou cabecalhos.
- Recomendacao: como a chave foi compartilhada em conversa, rotacione-a no Google
  Cloud antes de producao e atualize o secret `GOOGLE_MAPS_API_KEY`.

## Limites e custos

- Limite padrao por dispositivo: 60 consultas/hora e 300 consultas/dia.
- Cache em memoria no servidor: busca/proximos 10 min, rotas/distancias 5 min,
  geocodificacao 24 h, autocomplete/detalhes 1 h.
- Cada acao pode gerar uma ou mais chamadas faturáveis ao Google Maps Platform
  (ex.: `nearby` com endereco de referencia faz geocodificacao + busca proxima;
  `distance_matrix` faz uma chamada de rota por par, maximo 8 pares).
- Consulte os precos oficiais do Google Maps Platform para o seu volume.

## Uso (acoes do gateway)

`POST /maps` com `Authorization: Bearer <token do dispositivo>` e JSON:

```json
{ "action": "query", "query": "restaurantes em Sao Paulo", "client_id": "pc-..." }
```

Acoes diretas: `status`, `search_places`, `nearby`, `geocode`, `reverse_geocode`,
`directions`, `distance_matrix`, `autocomplete`, `place_details`, `static_map`.

Exemplos de perguntas reconhecidas:

- "Restaurantes em Sao Paulo"
- "Farmacias abertas agora perto de mim"
- "Hospitais perto da Avenida Paulista"
- "Qual o endereco da Avenida Paulista, 1578?"
- "Onde fica -23.5614, -46.6559?"
- "Como chegar de Avenida Paulista, 1578 ao Aeroporto de Congonhas"
- "Distancia entre Curitiba e Florianopolis"
- "Telefone do hospital Santa Casa"
- "/maps restaurantes em Curitiba"

## Arquivos

- `maps_knowledge.json` — regras, intencoes, exemplos, limites e configuracao.
- `maps_capabilities.json` — capacidades e configuracao global `maps_integration`.
- `maps_security.py` — leitura da chave, redacao, validacoes e hosts permitidos.
- `maps_usage.py` — controle de limite horario/diario por dispositivo.
- `maps_gateway.py` — cliente das APIs Google Maps e normalizacao dos dados.
- `maps_router.py` — deteccao de intencao PT-BR, extracao de parametros e ferramentas.
- `maps_formatter.py` — respostas humanas, contexto para o LLM e bloco `map`.
- `maps_visualizer.py` — configuracao do mapa, polyline, SVG fallback e HTML Leaflet.
- `examples/` — exemplos de requisicao/resposta.
- `tests/test_maps.py` — testes unitarios com transporte simulado (sem rede).

## Testes

```powershell
python -m unittest discover -s knowledge/integrations/google_maps/tests -v
```

Os testes nao usam rede nem a chave real. Para um teste ao vivo pontual, defina
`GOOGLE_MAPS_API_KEY` apenas no ambiente local e execute o gateway em um script
temporario fora do Git.

## Manutencao

- Se o Google alterar campos das APIs New, ajuste os field masks em
  `maps_gateway.py` e em `supabase/functions/_shared/maps.ts`.
- Para adicionar categorias, edite `CATEGORIES` em `maps_router.py` e o mapa
  equivalente em `maps.ts`.
- Para trocar o provedor de mapas no futuro, mantenha o contrato do bloco
  ` ```map ` e o formato de resposta do gateway.
- Nunca versione chaves, tokens ou arquivos de `leitura/`.
