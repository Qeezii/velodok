"""Демо озвучки на фразе с проблемными местами: ударение и «Яндекс Карты»."""

import base64
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

ENDPOINT = "https://api.polza.ai/v1/audio/speech"
TEXT = (
    "Агрегатор сервисов и проката велосипедов, электровелосипедов и электромопедов. "
    "Курьеру с неисправной техникой нужен сервис сегодня, а в Яндекс Картах нет "
    "фильтра по его технике и нет цены до звонка."
)
OUT = pathlib.Path(__file__).resolve().parent.parent / "build" / "tts-probe"
OUT.mkdir(parents=True, exist_ok=True)

CASES = [
    ("gemini-charon", {"model": "google/gemini-3.8-flash-tts", "voice": "Charon"}),
    ("gemini-puck", {"model": "google/gemini-3.8-flash-tts", "voice": "Puck"}),
    ("eleven-adam", {"model": "elevenlabs/eleven-v4", "voice": "pNInz6obpgDQGcFmaJgB"}),
    ("mai-10", {"model": "microsoft/mai-voice-2", "voice": "ru-RU-DmitryNeural", "speed": 1.0}),
]


def main() -> int:
    key = os.environ.get("POLZA_API_KEY")
    if not key:
        print("нет POLZA_API_KEY")
        return 1
    for slug, body in CASES:
        payload = {"input": TEXT, "response_format": "mp3", **body}
        req = urllib.request.Request(
            ENDPOINT,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                obj = json.loads(resp.read().decode("utf-8"))
            audio = obj["audio"]
            if audio.startswith("data:"):
                audio = audio.split(",", 1)[1]
            path = OUT / f"{slug}.mp3"
            path.write_bytes(base64.b64decode(audio))
            usage = obj.get("usage") or {}
            print(slug, path.stat().st_size, "bytes", usage)
        except urllib.error.HTTPError as exc:
            print(slug, "HTTP", exc.code, exc.read().decode("utf-8", "replace")[:400])
        except Exception as exc:  # noqa: BLE001
            print(slug, "err", exc)
    return 0


if __name__ == "__main__":
    sys.exit(main())
