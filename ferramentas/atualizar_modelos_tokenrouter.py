"""Sincroniza o catalogo de modelos do TokenRouter com o banco esp32.ai_models.

Uso:
    python ferramentas/atualizar_modelos_tokenrouter.py

Tenta primeiro a chave tokenrouter_api_key de leitura/dados_faltantes.txt.
Se a Meta/TokenRouter responder 401, usa as chaves ativas cadastradas pelo
admin no painel (esp32.user_model_credentials), descriptografadas em memoria.
Modelos com "free" no id ficam ativos; os demais entram como beta para nao
serem escolhidos por padrao.
"""
import base64
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sb_admin import carregar_cfg, query  # noqa: E402

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREFIX = "enc:v1:"


def decrypt_user_secret(stored, material):
    s = str(stored or "")
    if not s:
        return ""
    if not s.startswith(PREFIX):
        return s
    parts = s[len(PREFIX):].split(":")
    if len(parts) != 2:
        return ""
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        digest = hashlib.sha256(("canalqb:user-model-keys:v1:" + material).encode("utf-8")).digest()
        iv = base64.b64decode(parts[0])
        ct = base64.b64decode(parts[1])
        return AESGCM(digest).decrypt(iv, ct, None).decode("utf-8")
    except Exception:
        return ""


def fetch_models(key):
    req = urllib.request.Request(
        "https://api.tokenrouter.com/v1/models",
        headers={"Authorization": f"Bearer {key}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:
        return 0, str(e)


def resolve_models(cfg):
    candidates = []
    file_key = str(cfg.get("tokenrouter_api_key", "") or "").strip()
    if file_key:
        candidates.append(("arquivo", file_key))
    material = os.environ.get("USER_KEYS_KEY") or str(cfg.get("supabase_service_role_key", "") or "").strip()
    if material:
        code, rows = query(
            "select encrypted_key from esp32.user_model_credentials "
            "where provider_id=(select id from esp32.ai_providers where slug='tokenrouter') "
            "and is_active=true order by created_at asc, id asc;",
            cfg,
        )
        if code in (200, 201) and isinstance(rows, list):
            for row in rows:
                key = decrypt_user_secret(row.get("encrypted_key"), material)
                if key and not any(key == k for _, k in candidates):
                    candidates.append(("painel", key))
    last_err = "TokenRouter nao retornou modelos"
    for origem, key in candidates:
        status, data = fetch_models(key)
        if status == 200 and isinstance(data, dict) and data.get("data"):
            print(f"TokenRouter: usando chave do {origem} ({len(data['data'])} modelo(s))")
            return data.get("data", [])
        last_err = f"TokenRouter HTTP {status} ({origem})"
    raise SystemExit(last_err)


def main():
    cfg = carregar_cfg()
    modelos = resolve_models(cfg)
    if not modelos:
        raise SystemExit("TokenRouter nao retornou modelos")

    rows = []
    for m in model_id_list(modelos):
        mid, tags, eps = m
        free = "free" in mid.lower()
        caps = ["tool_use"]
        low = mid.lower()
        if "vision" in low or "omni" in low or "vl" in low:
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
    code, res = query(sql, cfg)
    print("INSERT", code, res if code != 201 else "ok")
    code, res = query(
        "select model_id, is_free, status from esp32.ai_models "
        "where provider_id=(select id from esp32.ai_providers where slug='tokenrouter') order by model_id;",
        cfg,
    )
    print("TOTAL", len(res) if isinstance(res, list) else res)
    for r in res if isinstance(res, list) else []:
        print(" ", r["model_id"], "free" if r["is_free"] else "pago", r["status"])


def model_id_list(data):
    return [(m["id"], m.get("tags", ""), m.get("supported_endpoint_types", [])) for m in data]


if __name__ == "__main__":
    main()
