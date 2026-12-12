"""Сколько символов в озвучке и во что это обойдётся по ценам Polza."""

import re
import pathlib

SRC = pathlib.Path(__file__).resolve().parent / "record_video.py"
block = SRC.read_text(encoding="utf-8").split("return [", 1)[1].split("]\n\n", 1)[0]
texts = re.findall(r'"([^"]{60,})"', block)
chars = sum(len(t) for t in texts)

rates = {
    "Microsoft MAI-Voice-2-Flash": 1811.79,
    "Microsoft MAI-Voice-2": 2657.29,
    "ElevenLabs v4": 9662.86,
    "MiniMax Speech 2.8 HD": 12078.58,
}

print("сегментов:", len(texts))
print("символов:", chars)
for name, rate in rates.items():
    print(f"{name}: {chars * rate / 1e6:.1f} RUB за один прогон")
