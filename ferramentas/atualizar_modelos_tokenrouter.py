"""Sincroniza o catalogo de modelos do TokenRouter com o banco esp32.ai_models.

Uso:
    python ferramentas/sincronizar_modelos.py

Le a chave tokenrouter_api_key de leitura/dados_faltantes.txt e o PAT do Supabase.
Modelos com "-free" no id ficam ativos; os demais entram como beta (cota
insuficiente na conta atual) para nao serem escolhidos por padrao.
"""
import json
import os
import sys
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sb_admin import carregar_cfg, query  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    cfg = carregar_cfg()
    key = cfg.get("tokenrouter_api_key", "")
    if not key:
        raise SystemExit("tokenrouter_api_key vazio em leitura/dados_faltantes.txt")

    req = urllib.request.Request(
        "https://api.tokenrouter.com/v1/models",
        headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.loads(r.read().decode("utf-8"))

    modelos = data.get("data", [])
    if not modelos:
        raise SystemExit("TokenRouter nao retornou modelos")

    rows = []
    for m in model_id_list(modelos):
        mid, tags, eps = m
        free = "free" in mid.lower()
        caps = ["tool_use"]
        if "vision" in mid.lower():
            caps.append("image_in")
        name = mid.split("/")[-1].replace("-", " ").title() + " (TokenRouter)"
        rows.append((mid, name, json.dumps(caps), free, "active" if free else "beta"))

    vals = ",".join(
        "('%s','%s','%s'::jsonb,%s,'%s')" % (mid, name, caps, "true" if free else "false", status)
        for mid, name, caps, free, status in rows
    )
    sql = f"""
    insert into esp32.ai_models (provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status)
    select p.id, v.model_id, v.name, 131072, 8192, v.cap, 'manual', v.free, v.status
    from esp32.ai_providers p cross join (values {vals}) as v(model_id,name,cap,free,status)
    where p.slug='tokenrouter'
    on conflict (provider_id, model_id) do update set
      name=excluded.name, capabilities=excluded.capabilities, is_free=excluded.is_free,
      status=excluded.status, last_seen_at=now(), updated_at=now();
    """
    code, res = query(sql)
    print("INSERT", code, res if code != 201 else "ok")
    code, res = query("select model_id, is_free, status from esp32.ai_models where provider_id=(select id from esp32.ai_providers where slug='tokenrouter') order by model_id;")
    print("TOTAL", len(res) if isinstance(res, list) else res)
    for r in res if isinstance(res, list) else []:
        print(" ", r["model_id"], "free" if r["is_free"] else "pago", r["status"])


def model_id_list(data):
    return [(m["id"], m.get("tags", ""), m.get("supported_endpoint_types", [])) for m in data]


if __name__ == "__main__":
    main()
