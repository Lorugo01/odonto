"""Cancela as consultas criadas pelas gravações da cena da agenda (terça, Dr. Carlos,
paciente Beatriz), para a cena voltar a ter horários vagos. Só o banco local do seed.
Uso: python -I limpar-agenda.py
"""
import datetime, json, urllib.request

API = "http://localhost:3000"


def call(method, path, token=None, body=None):
    h = {"Content-Type": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body else None, method=method, headers=h)
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"null")


tok = call("POST", "/auth/login", body={"email": "recepcao@sorriso.com", "senha": "senha123"})["token"]
today = datetime.date.today()
tue = today + datetime.timedelta(days=(1 - today.weekday()) % 7)
start = datetime.datetime.combine(tue, datetime.time(0, 0)).astimezone().isoformat()
end = datetime.datetime.combine(tue, datetime.time(23, 59)).astimezone().isoformat()
q = urllib.parse.urlencode({"from": start, "to": end}) if hasattr(urllib, "parse") else ""
import urllib.parse
appts = call("GET", "/appointments?" + urllib.parse.urlencode({"from": start, "to": end}), tok)
n = 0
for a in appts:
    if a["patient"]["name"].startswith("Beatriz") and "Carlos" in a["professional"]["name"] and a["status"] in ("SCHEDULED", "CONFIRMED"):
        call("PATCH", f"/appointments/{a['id']}", tok, {"status": "CANCELLED"})
        n += 1
print("canceladas:", n)

# Pedidos feitos pelo app do paciente nas gravações (ficam na fila de aprovação).
week_end = datetime.datetime.combine(today + datetime.timedelta(days=14), datetime.time(23, 59)).astimezone().isoformat()
now_iso = datetime.datetime.now().astimezone().isoformat()
reqs = call("GET", "/appointments/requests", tok)
m = 0
for a in reqs:
    if a["patient"]["name"].startswith("João") and a["createdAt"][:10] >= (today - datetime.timedelta(days=1)).isoformat():
        call("PATCH", f"/appointments/{a['id']}", tok, {"status": "CANCELLED"})
        m += 1
print("pedidos de teste cancelados:", m)
