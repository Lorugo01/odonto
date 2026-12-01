"""Dados de demonstração das cenas novas (v2), só no banco local do seed:
- modelo de receita "Pós-extração" na Clínica Sorriso;
- segunda clínica do Dr. Carlos ("Odonto Centro"), criada com a mesma conta;
- Helena atendida também na Odonto Centro (ficha separada).
Pode rodar mais de uma vez. Uso: python -I preparar-v2.py
"""
import json
import urllib.error
import urllib.request

API = "http://localhost:3000"


def call(method, path, token=None, body=None, clinic=None):
    h = {"Content-Type": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    if clinic:
        h["x-clinic-id"] = clinic
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body else None, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path}: {e.code} {e.read().decode()[:300]}")


def login(email):
    return call("POST", "/auth/login", body={"email": email, "senha": "senha123"})


carlos = login("dentista@sorriso.com")
tok = carlos["token"]
sorriso = carlos["user"]["clinicId"]

templates = call("GET", "/documents/prescription-templates", tok, clinic=sorriso)
if not any(t["name"] == "Pós-extração" for t in templates):
    call("POST", "/documents/prescription-templates", tok, {
        "name": "Pós-extração",
        "medications": [
            {"name": "Ibuprofeno 600 mg", "quantity": "10 comprimidos", "instructions": "Tomar 1 comprimido de 8 em 8 horas por 3 dias, após as refeições.", "route": "INTERNO"},
            {"name": "Dipirona 500 mg", "quantity": "10 comprimidos", "instructions": "Tomar 1 comprimido de 6 em 6 horas se tiver dor.", "route": "INTERNO"},
        ],
        "notes": "Compressa fria nas primeiras 24 horas. Evitar bochechos.",
    }, clinic=sorriso)
    print("modelo de receita criado")

memberships = carlos["user"].get("memberships") or []
centro = next((m for m in memberships if "Odonto Centro" in (m.get("clinicName") or m.get("name") or "")), None)
if not centro:
    s = call("POST", "/public/signup", body={
        "clinicName": "Odonto Centro", "name": "Dr. Carlos Mendes", "email": "dentista@sorriso.com",
        "senha": "senha123", "isDentist": True, "cro": "SP-45678", "acceptTerms": True,
    })
    print("clínica Odonto Centro criada")
    carlos = login("dentista@sorriso.com")
    memberships = carlos["user"].get("memberships") or []
    centro = next(m for m in memberships if "Odonto Centro" in (m.get("clinicName") or m.get("name") or ""))
centro_id = centro.get("clinicId") or centro.get("id")

pats = call("GET", "/patients?status=ACTIVE", carlos["token"], clinic=centro_id)
if not any(p["name"].startswith("Helena") for p in pats):
    call("POST", "/patients", carlos["token"], {
        "name": "Helena Costa", "email": "helena.costa@email.com", "phone": "(11) 98765-4321",
    }, clinic=centro_id)
    print("Helena vinculada à Odonto Centro")
# A Clínica Sorriso é cortesia (espaço ilimitado): para a cena mostrar a barra de
# uso, o gestor da plataforma fixa 20 GB, o mesmo do plano Clínica.
admin = login("plataforma@odonto.app")
call("PATCH", f"/platform/clinics/{sorriso}", admin["token"], {"storageLimitMb": 20480})
print("espaço da Clínica Sorriso: 20 GB")
print("ok", json.dumps(memberships, ensure_ascii=False)[:300])
