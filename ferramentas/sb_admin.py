"""Cliente simples da API de gerenciamento do Supabase para rodar SQL no projeto.

Uso:
    python ferramentas/sb_admin.py "select * from esp32.devices;"
    python ferramentas/sb_admin.py --file supabase/migrations/0002_xxx.sql
Le os valores de leitura/dados_faltantes.txt (supabase_access_token e supabase_project_ref).
"""
import json
import os
import sys
import urllib.error
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def carregar_cfg():
    cfg = {}
    with open(os.path.join(RAIZ, "leitura", "dados_faltantes.txt"), encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if not linha or linha.startswith("#") or "=" not in linha:
                continue
            k, v = linha.split("=", 1)
            cfg[k.strip()] = v.split("#", 1)[0].strip()
    return cfg


def query(sql, cfg=None):
    cfg = cfg or carregar_cfg()
    ref = cfg["supabase_project_ref"]
    pat = cfg["supabase_access_token"]
    req = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{ref}/database/query",
        data=json.dumps({"query": sql}).encode("utf-8"),
        headers={"Authorization": f"Bearer {pat}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "[]")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--file":
        sql = open(sys.argv[2], encoding="utf-8").read()
    else:
        sql = sys.argv[1]
    code, res = query(sql)
    print(code)
    print(json.dumps(res, indent=2, ensure_ascii=False) if not isinstance(res, str) else res)
