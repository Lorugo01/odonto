"""Dados de demonstração extras para a apresentação (banco local do seed).

- Radiografia panorâmica de exemplo (imagem sintética) na ficha da Helena.
- Uma parcela vencida, para a lista de vencidos do financeiro.
Uso: python -I preparar.py
"""
import datetime, io, json, random, urllib.request, uuid

from PIL import Image, ImageDraw, ImageFilter

API = "http://localhost:3000"


def call(method, path, token=None, body=None, raw=None, ctype="application/json"):
    h = {"Content-Type": ctype}
    if token:
        h["Authorization"] = f"Bearer {token}"
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read() or b"null")


def login(email):
    return call("POST", "/auth/login", body={"email": email, "senha": "senha123"})["token"]


def panoramica():
    """Panorâmica estilizada: arcadas claras sobre fundo escuro, com ruído de filme."""
    random.seed(4)
    w, h = 1600, 800
    img = Image.new("L", (w, h), 18)
    d = ImageDraw.Draw(img)
    d.ellipse([140, 60, w - 140, h + 380], fill=46)  # mandíbula/maxila
    for row, (cy, sign) in enumerate([(300, -1), (470, 1)]):
        for i in range(16):
            t = (i - 7.5) / 7.5
            x = w / 2 + t * 560
            y = cy + sign * (abs(t) ** 2) * -60
            tw = 52 if abs(t) < 0.5 else 62
            th = 150 if abs(t) < 0.5 else 125
            top = y - th if sign < 0 else y
            d.rounded_rectangle([x - tw / 2, top, x + tw / 2, top + th], radius=22, fill=random.randint(175, 205))
            # raiz
            ry0, ry1 = (top - 80, top + 10) if sign < 0 else (top + th - 10, top + th + 80)
            d.rounded_rectangle([x - tw / 5, ry0, x + tw / 5, ry1], radius=10, fill=random.randint(120, 150))
            if random.random() < 0.18:  # restauração (mais clara)
                d.ellipse([x - 14, (top + th / 2) - 14, x + 14, (top + th / 2) + 14], fill=250)
    img = img.filter(ImageFilter.GaussianBlur(3.2))
    noise = Image.effect_noise((w, h), 14).filter(ImageFilter.GaussianBlur(0.6))
    img = Image.blend(img, noise, 0.12)
    out = io.BytesIO()
    img.convert("RGB").save(out, "JPEG", quality=88)
    return out.getvalue()


den = login("dentista@sorriso.com")
rec = login("recepcao@sorriso.com")
patients = {p["name"]: p["id"] for p in call("GET", "/patients?status=ACTIVE", rec)}

helena = patients["Helena Costa"]
files = call("GET", f"/files?patientProfileId={helena}", den)
if not any(f["category"] == "XRAY" for f in files):
    b = uuid.uuid4().hex
    parts = []
    for k, v in (("patientProfileId", helena), ("category", "XRAY"), ("title", "Panorâmica (exemplo)"), ("sharedWithPatient", "true")):
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="panoramica.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + panoramica() + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    call("POST", "/files", den, raw=b"".join(parts), ctype=f"multipart/form-data; boundary={b}")
    print("radiografia enviada")

overdue = call("GET", "/finance/receivables?status=OVERDUE", rec)
if not overdue:
    due = (datetime.date.today() - datetime.timedelta(days=12)).isoformat()
    call("POST", "/finance/receivables", rec, {"patientProfileId": patients["Rafael Nogueira"], "description": "Restauração", "totalCents": 25000, "installments": 1, "firstDueDate": due})
    due2 = (datetime.date.today() - datetime.timedelta(days=5)).isoformat()
    call("POST", "/finance/receivables", rec, {"patientProfileId": patients["Lucas Ferreira"], "description": "Limpeza", "totalCents": 18000, "installments": 1, "firstDueDate": due2})
    print("parcelas vencidas criadas")
print("ok")
