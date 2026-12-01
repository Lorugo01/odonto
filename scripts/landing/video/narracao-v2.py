"""Monta a narração v2: a narração original com as três falas novas encaixadas.

Entrada (promo/apresentacao): narracao-v1.mp3 + palavras-v1.json (narração original)
e falas-novas-bruta.mp3 (as três falas novas, geradas num arquivo só).
Saída: narracao.mp3 e palavras.json (tempos das palavras já no áudio novo),
que a montagem (montar.mjs) usa. Uso: python -I narracao-v2.py
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3] / "promo" / "apresentacao"
TMP = ROOT / "tmp"
TMP.mkdir(exist_ok=True)

# Pontos de corte na narração original: no meio do silêncio entre as frases.
#   c1: "...prontos para imprimir. | E se o paciente..."
#   c2: "...na própria ficha. | No financeiro..."
#   c3: "...seguindo a LGPD. | Para começar..."
# Trechos de falas-novas-bruta.mp3 (início, fim), também cortados no silêncio.
INSERTS = [
    (104.95, (0.00, 16.95)),
    (114.14, (17.05, 21.50)),
    (150.00, (21.55, 32.29)),
]
GAP = 0.2  # respiro antes e depois de cada fala nova


def ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def dur(f):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, check=True)
    return float(out.stdout)


old = ROOT / "narracao-v1.mp3"
new_raw = ROOT / "falas-novas-bruta.mp3"
# Mesmo volume da narração original.
ff("-i", str(new_raw), "-af", "loudnorm=I=-14:TP=-1.5", "-ar", "44100", "-ac", "1", str(TMP / "falas-norm.wav"))
ff("-i", str(old), "-ar", "44100", "-ac", "1", str(TMP / "narr-v1.wav"))

parts = []
prev = 0.0
for i, (cut, (a, b)) in enumerate(INSERTS):
    p = TMP / f"v1-{i}.wav"
    ff("-i", str(TMP / "narr-v1.wav"), "-ss", f"{prev:.3f}", "-to", f"{cut:.3f}", str(p))
    parts.append(p)
    n = TMP / f"nova-{i}.wav"
    ff("-i", str(TMP / "falas-norm.wav"), "-ss", f"{a:.3f}", "-to", f"{b:.3f}",
       "-af", f"adelay={int(GAP * 1000)},apad=pad_dur={GAP},afade=t=in:d=0.02,areverse,afade=t=in:d=0.05,areverse", str(n))
    parts.append(n)
    prev = cut
last = TMP / "v1-fim.wav"
ff("-i", str(TMP / "narr-v1.wav"), "-ss", f"{prev:.3f}", str(last))
parts.append(last)
lst = TMP / "narr-lista.txt"
lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
ff("-f", "concat", "-safe", "0", "-i", str(lst), "-c:a", "libmp3lame", "-b:a", "192k", str(ROOT / "narracao.mp3"))

# Tempos das palavras no áudio novo.
words_v1 = json.loads((ROOT / "palavras-v1.json").read_text(encoding="utf-8"))
words_new = json.loads((TMP / "falas-novas.json").read_text(encoding="utf-8"))
lens = [dur(TMP / f"nova-{i}.wav") for i in range(len(INSERTS))]


def shift(t):
    return t + sum(L for (cut, _), L in zip(INSERTS, lens) if cut <= t)


def word_shift(s, e):
    # O Whisper às vezes adianta o início da palavra para dentro do silêncio do
    # corte; vale o fim da palavra para saber de que lado do corte ela fica.
    return sum(L for (cut, _), L in zip(INSERTS, lens) if e > cut)


out = [[round(s + word_shift(s, e), 2), round(e + word_shift(s, e), 2), w] for s, e, w in words_v1]
for i, (cut, (a, b)) in enumerate(INSERTS):
    base = shift(cut - 0.001) + GAP - a  # início da fala nova no áudio final, menos o início do trecho
    for s, e, w in words_new:
        if a <= s < b:
            out.append([round(s + base, 2), round(e + base, 2), w])
out.sort(key=lambda x: x[0])
(ROOT / "palavras.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")

print("duração:", round(dur(ROOT / "narracao.mp3"), 2))
for i, ((cut, _), L) in enumerate(zip(INSERTS, lens)):
    start = shift(cut - 0.001)
    print(f"fala nova {i + 1}: {start:.2f} -> {start + L:.2f} ({L:.2f} s)")
print("deslocamentos:", [round(sum(lens[: i + 1]), 2) for i in range(len(lens))])
