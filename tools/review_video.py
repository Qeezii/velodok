"""Ревью видео ДЗ №2: кадры и раскадровка уходят Claude через vclaude.ru."""

import base64
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
VIDEO = ROOT / "build" / "video" / "velodok-dz2.mp4"
SHOTS_DIR = ROOT / "build" / "review"
SCRIPT = ROOT / "docs" / "video-script.md"
OUT = ROOT / "docs" / "review-video.md"

ENDPOINT = "https://vclaude.ru/v1/messages"
MODEL = os.environ.get("REVIEW_MODEL", "claude-opus-5-5")
TIMESTAMPS = [12, 30, 60, 90, 120, 155, 195, 230]

PROMPT = """Ты — член жюри курса ВШЭ «Быстрое создание MVP на основе AI». Оцени видео ДЗ №2 по критериям задания:

- 8–10: гипотеза конкретна и из продукта команды, MVP на видео проходит сценарий от начала до результата живой работой, понятно что умеет / что за рамками / что имитировано, названы ИИ-инструменты.
- 6–7: MVP работает, но сценарий местами прерывается или существенная часть имитирована без объяснения, либо гипотеза общая.
- 4–5: показана лишь часть сценария, гипотеза не связана с показанным.
- 0–3: макеты, слайды, пересказ.

Ниже: раскадровка с таймингами и восемь кадров из ролика (0:12, 0:30, 1:00, 1:30, 2:00, 2:35, 3:15, 3:50).

Что нужно от тебя:
1. Поставь балл по шкале и обоснуй в двух-трёх предложениях.
2. Проверь по пунктам: гипотеза и почему этот сценарий; сквозной проход; отличие от Яндекс Карт; что имитировано и сказано ли это; что оставили за рамками; названные ИИ-инструменты; экономика.
3. Найди несоответствия между тем, что говорится, и тем, что видно на кадрах.
4. Дай 8–10 конкретных правок, отсортированных по важности, с указанием таймкода.
5. Отдельно: что из сказанного звучит неубедительно для защиты 25.12 и какой вопрос задаст жюри.

Не пересказывай видео. Пиши по-русски, коротко и по делу, не больше 1200 слов. Обязательно закончи списком правок — он важнее рассуждений.

=== РАСКАДРОВКА ===
{screenplay}
"""


def read_key() -> str:
    key = os.environ.get("VCLAUDE_API_KEY")
    if key:
        return key
    cfg = pathlib.Path(os.environ["USERPROFILE"]) / ".config" / "opencode" / "opencode.jsonc"
    text = cfg.read_text(encoding="utf-8")
    match = re.search(r'"vclaude"[\s\S]{0,800}?"apiKey"\s*:\s*"([^"]+)"', text)
    if not match:
        raise SystemExit("не нашёл ключ vclaude")
    return match.group(1)


def make_shots() -> list[tuple[float, pathlib.Path]]:
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    shots = []
    for t in TIMESTAMPS:
        path = SHOTS_DIR / f"shot-{t}.jpg"
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-ss", str(t), "-i", str(VIDEO),
             "-frames:v", "1", "-vf", "scale=800:-1", "-q:v", "4", str(path)],
            check=True,
        )
        shots.append((t, path))
    return shots


def main() -> int:
    if not VIDEO.exists():
        print("нет файла видео")
        return 1
    key = read_key()
    screenplay = SCRIPT.read_text(encoding="utf-8").split("## Фактическая раскадровка", 1)[-1]
    content = [{"type": "text", "text": PROMPT.replace("{screenplay}", screenplay.strip())}]
    for t, path in make_shots():
        data = base64.b64encode(path.read_bytes()).decode()
        content.append({"type": "text", "text": f"Кадр {t // 60}:{t % 60:02d}"})
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}})

    body = {"model": MODEL, "max_tokens": 16000, "temperature": 0.3,
            "thinking": {"type": "disabled"},
            "messages": [{"role": "user", "content": content}]}
    req = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "x-api-key": key,
            "authorization": f"Bearer {key}",
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=600) as resp:
            obj = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        print("HTTP", exc.code, exc.read().decode("utf-8", "replace")[:800])
        return 1

    text = "".join(block.get("text", "") for block in obj.get("content", []))
    usage = obj.get("usage", {})
    OUT.write_text(text.strip() + "\n", encoding="utf-8")
    print("usage:", usage)
    print("saved:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
