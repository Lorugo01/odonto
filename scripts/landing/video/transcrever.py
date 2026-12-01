"""Tempo de cada palavra de um áudio (faster-whisper). Uso:
python -I transcrever.py <audio> <saida.json>
"""
import json
import sys
from pathlib import Path

from faster_whisper import WhisperModel

audio, out = Path(sys.argv[1]), Path(sys.argv[2])
model = WhisperModel("small", device="cpu", compute_type="int8")
segments, _ = model.transcribe(str(audio), language="pt", word_timestamps=True)
words = [[round(w.start, 2), round(w.end, 2), w.word.strip()] for s in segments for w in s.words]
out.write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
print(" ".join(f"{a:.2f}:{t}" for a, _, t in words))
