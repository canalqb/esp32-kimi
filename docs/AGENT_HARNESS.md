# Agent Harness — Regras de Engenharia, Verificacao e Seguranca (Absorcao ECC / #120)

Padroes absorvidos do `everything-claude-code` (ECC) adaptados ao ecossistema **Inteligencia CanalQb** (ESP32-S3 + Supabase Edge Functions + Central Universal de Equipamentos + Modulo Bluetooth).

## 1. Ciclo Obrigatorio de Engenharia

```text
Plan -> Test -> Implement -> Verify -> Security Check -> Commit/Push -> Release (tag v*)
```

1. **Plan**: ler arquivos alvo e checar `git status` antes de editar (especialmente `firmware/web/agent.html`).
2. **Test**: executar testes unitarios existentes antes/depois (`central_equipamentos/tests`, `bluetooth/tests`, `tools/snmp_wifi_ble`, `knowledge/integrations/google_maps/tests`).
3. **Verify**:
   - Sempre que alterar `firmware/web/agent.html` ou `setup.html`, rodar `python firmware/scripts/build_web.py` e validar `JS validado` + tamanho gzip.
   - Nunca assumir que codigo commitado esta em producao sem confirmar `supabase db push`, `supabase functions deploy` e gravacao do firmware.
4. **Security Check (estilo AgentShield)**:
   - Rodar `python ferramentas/security-check.py` para garantir `0 criticos`.
   - Nunca expor ou commitar tokens (`sbp_`, `AIza`, `github_pat_`, senhas, WIFs, bancos `.db`).
   - Todo servidor MCP remoto exige HTTPS + protecao SSRF + ferramentas novas desabilitadas por padrao.
5. **Release obrigatorio a cada entrega nova (regra `master_rules` / #121 / P27)**:
   - **SEMPRE** que implementar algo novo (firmware, UI, backend, modulo ou documento relevante), atualizar `CHANGELOG.md`, criar/atualizar `releases/vX.Y.Z/` (`RELEASE_NOTES.md`, `manifest.json`, `SHA256SUMS.txt`), criar a tag `vX.Y.Z` e enviar via `git push ssh vX.Y.Z` para disparar automaticamente `.github/workflows/release.yml` (`ferramentas/publicar-github-release.py`).

## 2. Separacao Modular (Context Optimization)

- **Firmware Web**: `firmware/web/agent.html` -> `firmware/scripts/build_web.py` -> `firmware/src/agent_html.h`.
- **Backend Cloud**: `supabase/functions/_shared/*` (regras compartilhadas entre Chat Web e WhatsApp) + Edge Functions + `supabase/migrations/00XX_*.sql`.
- **Hardware Local (PC)**: `central_equipamentos/`, `bluetooth/`, `tools/snmp_wifi_ble/`, `tools/evandro_voice/`, `ferramentas/*-local-agent.py`.

## 3. Regra de Interrupcoes e Continuidade

- Toda tarefa interrompida por erro de modelo/rede deve ser registrada em `referencias/CONSOLIDADO_PROJETO.md` com origem, data e status real (`CONCLUIDO NO CODIGO`, `BLOQUEADO`, `PENDENTE`).
- Ao retomar, priorizar sempre as pendencias mais antigas e confirmar o deploy/flash pendente.
