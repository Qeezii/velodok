"""Запись скринкаста ДЗ №2 для «ВелоДока».

Playwright водит настоящий Chrome и пишет экран, Piper озвучивает текст,
ffmpeg склеивает видео + голос и вжигает субтитры.

Запуск:
    python -m http.server 8080 -d prototype      # в отдельном окне
    python tools/record_video.py

Переменные окружения:
    PIPER_VOICE   путь к .onnx-модели голоса (по умолчанию Dmitri)
    PIPER_DATA    путь к espeak-ng-data (по умолчанию рядом с моделью)
"""

import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import wave
from array import array
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
VOICE_DIR = BUILD / "voice"
RAW_DIR = BUILD / "raw"
OUT_DIR = BUILD / "video"
SUB_PATH = BUILD / "subs.ass"

BASE_URL = os.environ.get("DEMO_URL", "http://localhost:8080")
WIDTH, HEIGHT = 1600, 900
FPS = 25
RATE = 22050
GAP = 1.1  # пауза между сегментами, сек

DEFAULT_VOICE = Path(
    os.environ.get(
        "PIPER_VOICE",
        Path(os.environ.get("TEMP", "")) / "opencode" / "piper" / "voices" / "ru_RU-dmitri-medium.onnx",
    )
)

# Озвучка: по умолчанию облачная через Polza, локальный Piper — как резерв.
TTS_ENGINE = os.environ.get("TTS_ENGINE", "polza").lower()
POLZA_URL = "https://api.polza.ai/v1/audio/speech"
TTS_MODEL = os.environ.get("TTS_MODEL", "google/gemini-3.8-flash-tts")
TTS_VOICE = os.environ.get("TTS_VOICE", "Charon")
TTS_SPEED = float(os.environ.get("TTS_SPEED", "1.0"))
TTS_RATE_RUB = 1700.0  # ₽ за 1 млн символов, оценка для google/gemini-3.8-flash-tts
TTS_LIMIT_RUB = float(os.environ.get("TTS_LIMIT_RUB", "50"))
START_PAUSE = 1.6  # тишина перед первой фразой, сек

CURSOR_JS = r"""
() => {
  if (document.getElementById('__cursor')) return;
  const st = document.createElement('style');
  st.textContent = `
    #__cursor{position:fixed;left:50%;top:60%;width:20px;height:20px;
      margin:-10px 0 0 -10px;border-radius:50%;background:rgba(16,18,20,.82);
      box-shadow:0 0 0 2px rgba(255,255,255,.92),0 4px 12px rgba(0,0,0,.28);
      pointer-events:none;z-index:2147483000;
      transition:left .45s cubic-bezier(.4,0,.2,1),top .45s cubic-bezier(.4,0,.2,1),transform .12s}
    #__cursor.press{transform:scale(.72)}
    #__cursor:after{content:'';position:absolute;inset:-10px;border-radius:50%;
      border:2px solid rgba(16,18,20,.16)}
  `;
  document.body.appendChild(st);
  const c = document.createElement('div');
  c.id = '__cursor';
  document.body.appendChild(c);
}
"""


# ---------- голос ----------

def normalize_speech(text: str) -> str:
    """Что читает синтезатор: без сокращений, которые звучат обрубленно."""
    text = re.sub(r"э-мопед(ы|ов|ами|ах|у|а)?", lambda m: "электромопед" + (m.group(1) or ""), text)
    text = text.replace("э-вело", "электровело")
    text = text.replace("OpenCode", "опен код")
    text = text.replace("DeepSeek", "дипсик")
    text = text.replace("Flash", "флэш")
    text = text.replace("2ГИС", "два гис")
    return text


def cache_path(slug: str, text: str) -> Path:
    key = hashlib.sha1(
        f"{TTS_ENGINE}|{TTS_MODEL}|{TTS_VOICE}|{TTS_SPEED}|{slug}|{text}".encode()
    ).hexdigest()[:10]
    return VOICE_DIR / f"{slug}-{key}.wav"


def synth_polza(text: str, slug: str) -> Path:
    path = cache_path(slug, text)
    if path.exists():
        return path
    key = os.environ.get("POLZA_API_KEY")
    if not key:
        raise RuntimeError("нет POLZA_API_KEY для облачной озвучки")
    payload = {
        "input": text,
        "response_format": "mp3",
        "model": TTS_MODEL,
        "voice": TTS_VOICE,
    }
    if TTS_SPEED != 1.0 and "gemini" not in TTS_MODEL:
        payload["speed"] = TTS_SPEED
    req = urllib.request.Request(
        POLZA_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        obj = json.loads(resp.read().decode("utf-8"))
    audio = obj["audio"]
    if audio.startswith("data:"):
        audio = audio.split(",", 1)[1]
    mp3 = VOICE_DIR / f"{slug}.mp3"
    mp3.write_bytes(base64.b64decode(audio))
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(mp3), "-ar", str(RATE), "-ac", "1", str(path)],
        check=True,
    )
    usage = obj.get("usage") or {}
    cost = float(usage.get("cost_rub") or 0)
    print(f"    tts {slug}: {usage.get('characters')} chars, {cost:.2f} RUB")
    return path


def synth_piper(voice, text: str, slug: str) -> Path:
    path = VOICE_DIR / f"{slug}.wav"
    if path.exists():
        return path
    from piper import SynthesisConfig

    cfg = SynthesisConfig(length_scale=1.15, sentence_silence=0.2, noise_scale=0.6, noise_w_scale=0.8)
    with wave.open(str(path), "wb") as w:
        voice.synthesize_wav(text, w, syn_config=cfg)
    return path


def wav_seconds(path: Path) -> float:
    with wave.open(str(path), "rb") as w:
        return w.getnframes() / w.getframerate()


# ---------- браузерные действия ----------

class Demo:
    def __init__(self, page):
        self.page = page
        self.page.wait_for_selector(".row", timeout=20000)
        self.page.evaluate(CURSOR_JS)
        self.trace: list[str] = []
        self._mark_at = time.monotonic()

    def _mark(self, label: str) -> None:
        now = time.monotonic()
        self.trace.append(f"{label}={now - self._mark_at:.1f}s")
        self._mark_at = now

    def drain(self) -> str:
        text = " ".join(self.trace)
        self.trace = []
        self._mark_at = time.monotonic()
        return text

    def wait(self, seconds: float) -> None:
        self.page.wait_for_timeout(max(0, int(seconds * 1000)))

    def filler(self, seconds: float) -> None:
        """Живой кадр в паузах: курсор плавно покачивается, а не стоит на месте."""
        if seconds < 1.0:
            self.wait(seconds)
            return
        end = time.monotonic() + seconds
        step = 0
        while True:
            left = end - time.monotonic()
            if left <= 0.06:
                break
            step += 1
            dx = 15 if step % 2 else -15
            dy = 9 if step % 3 else -7
            self.page.evaluate(
                "([dx,dy]) => { const c = document.getElementById('__cursor');"
                " if (c) { c.style.marginLeft = (-10 + dx) + 'px';"
                " c.style.marginTop = (-10 + dy) + 'px'; } }",
                [dx, dy],
            )
            self.wait(min(1.7, left))
        self.page.evaluate(
            "() => { const c = document.getElementById('__cursor');"
            " if (c) { c.style.marginLeft = '-10px'; c.style.marginTop = '-10px'; } }"
        )

    def cursor(self, selector: str, settle: float = 0.42) -> None:
        self.page.evaluate(
            "(s) => { const e = document.querySelector(s);"
            " if (e) e.scrollIntoView({block: 'center', inline: 'center', behavior: 'instant'}); }",
            selector,
        )
        self.wait(0.3)
        box = self.page.evaluate(
            "(s) => { const e = document.querySelector(s); if (!e) return null;"
            " const r = e.getBoundingClientRect();"
            " return {x: r.x, y: r.y, width: r.width, height: r.height}; }",
            selector,
        )
        if not box or not box["width"]:
            return
        x = box["x"] + box["width"] / 2
        y = box["y"] + box["height"] / 2
        self.page.evaluate(
            "([x,y]) => { const c = document.getElementById('__cursor');"
            " if (c) { c.style.left = x + 'px'; c.style.top = y + 'px'; } }",
            [x, y],
        )
        self.wait(settle)

    def click(self, selector: str, settle: float = 0.7) -> None:
        self.cursor(selector)
        self.page.evaluate(
            "() => { const c = document.getElementById('__cursor');"
            " if (c) { c.classList.add('press');"
            " setTimeout(() => c.classList.remove('press'), 160); } }"
        )
        self.page.locator(selector).first.click()
        self.wait(settle)
        self._mark(f"click:{selector}")

    def type(self, selector: str, text: str, delay: int = 55) -> None:
        self.cursor(selector)
        self.page.locator(selector).first.click()
        self.page.locator(selector).first.type(text, delay=delay)
        self.wait(0.3)
        self._mark(f"type:{selector}")

    def scroll_to(self, selector: str, block: str = "center", settle: float = 1.0) -> None:
        self.page.evaluate(
            "([s,b]) => { const e = document.querySelector(s);"
            " if (e) e.scrollIntoView({block: b, behavior: 'smooth'}); }",
            [selector, block],
        )
        self.wait(settle)
        self._mark(f"scroll:{selector}")

    def scroll_top(self, settle: float = 0.9) -> None:
        self.page.evaluate("() => window.scrollTo({top: 0, behavior: 'smooth'})")
        self.wait(settle)
        self._mark("scroll:top")

    def go(self, selector: str, ready: str, settle: float = 0.9) -> None:
        self.click(selector, settle=0.2)
        self.page.wait_for_selector(ready, timeout=10000)
        self.wait(settle)
        self._mark(f"go:{ready}")


# ---------- сценарий ----------

def segments():
    def s_intro(d: Demo) -> None:
        d.wait(1.6)

    def s_hypothesis(d: Demo) -> None:
        d.scroll_to(".compare", "center", 1.0)

    def s_scenario(d: Demo) -> None:
        d.scroll_top(0.8)
        d.type("#search-input", "э-мопед не заводится", delay=45)
        d.click("#search-form button[type=submit]", settle=0.9)

    def s_results(d: Demo) -> None:
        d.scroll_to('.list', "start", 0.8)
        d.cursor('.row[data-id="moped-dok"] .row-price', settle=0.8)
        d.click('.chip[data-chip="urgent"]', settle=1.0)
        d.scroll_to('.list', "start", 0.8)
        d.cursor('.row[data-id="moped-dok"] .row-price', settle=0.8)

    def s_card(d: Demo) -> None:
        d.scroll_to('.row[data-id="moped-dok"]', "center", 0.4)
        d.go('.row[data-id="moped-dok"]', ".detail", settle=0.9)
        d.scroll_to(".checks", "center", 1.0)
        d.scroll_to(".order-card", "center", 0.9)

    def s_lead(d: Demo) -> None:
        d.click('.order-card a.btn-primary', settle=0.9)
        d.type("#lead-name", "Игорь", delay=90)
        d.type("#lead-phone", "+7 900 111-22-33", delay=45)
        d.click("#lead-form button[type=submit]", settle=1.2)

    def s_agent(d: Demo) -> None:
        d.go('.head-nav a[href="#/agent"]', ".agent-bar", settle=0.9)
        d.click("#run-agent", settle=0.3)
        d.wait(5.2)  # прогон агента: 8 шагов по 520 мс

    def s_economics(d: Demo) -> None:
        d.scroll_to(".leads", "center", 1.0)

    def s_back(d: Demo) -> None:
        d.click(".page-head a.btn-ghost", settle=0.9)
        d.scroll_to(".list", "center", 1.0)

    def s_proof(d: Demo) -> None:
        d.scroll_to(".results", "start", 1.0)

    def s_rental(d: Demo) -> None:
        pressed = d.page.evaluate(
            "() => document.querySelector('.chip[data-chip=\"urgent\"]')?.getAttribute('aria-pressed')"
        )
        if pressed == "true":
            d.click('.chip[data-chip="urgent"]', settle=0.9)
        d.scroll_top(0.6)
        d.page.locator("#search-input").fill("")
        d.page.evaluate("() => document.getElementById('search-form').requestSubmit()")
        d.wait(0.9)
        d.scroll_to('.list', "start", 0.9)
        d.cursor('.row[data-id="veloshering"] .paid', settle=1.0)
        d.wait(1.5)

    def s_scale(d: Demo) -> None:
        d.scroll_top(0.8)
        d.cursor('.hero-lede', settle=0.8)
        d.wait(1.4)

    def s_later(d: Demo) -> None:
        d.scroll_to(".foot", "end", 1.0)

    def s_tools(d: Demo) -> None:
        d.scroll_top(0.8)

    return [
        ("01-intro", "Мы делаем ВелоДок — агрегатор сервисов и проката велосипедов, "
         "электровелосипедов и электромопедов. Проблема: курьеру с неисправной техникой нужен "
         "сервис сегодня, а в Яндекс Картах нет фильтра по его технике и нет цены до звонка — "
         "только список адресов и телефонов.",
         s_intro, 0.4),
        ("02-hypothesis", "Гипотеза: если показать цену, расстояние и когда карточка проверена, "
         "курьер с неисправной техникой дойдёт до заявки в специализированном сервисе, а не будет "
         "обзванивать карты. Цель на пилоте, это допущение, а не замер: из десяти курьеров хотя бы "
         "трое оставляют заявку, из десяти мастерских хотя бы три платят на первых десяти "
         "контрактах. Техника — это доход: день простоя стоит четыре-пять тысяч. Отличие от Яндекс "
         "Карт: фильтр по электромопедам, цена до звонка и дата проверки у каждого факта.",
         s_hypothesis, 0.3),
        ("03-scenario", "Сценарий: Игорь, курьер. Утром не завёлся мопед — день без денег. "
         "Он открывает ВелоДок и пишет, что случилось.", s_scenario, 0.6),
        ("04-results", "Поиск уже сузил выдачу до трёх: только те, кто берёт электромопеды. Включает "
         "«Срочно» — остаются два, кто примет в день обращения. Цена и расстояние видны до звонка.",
         s_results, 0.4),
        ("05-card", "Открывает карточку. Берут электромопеды, диагностика бесплатно, ремонт от тысячи "
         "пятисот. Главное — блок «Что проверено»: цена и график сверены сегодня с сайта, «берут ли мой "
         "мопед» и подмена — звонком, у каждого факта своя дата. Гарантия: цена в карточке — та, что "
         "назовут; не сошлась — сервис делает по этой цене или возвращает разницу. Три расхождения "
         "за девяносто дней — карточка теряет метку проверки.", s_card, 0.3),
        ("06-lead", "Оставляет заявку: имя, телефон, «как можно скорее». Получает номер и промокод. "
         "В рабочей версии сервис перезвонит, здесь заявка остаётся в браузере — это заглушка.",
         s_lead, 0.4),
        ("07-agent", "Откуда метки: каждый день ИИ-агент обходит сайты сервисов, два гис и "
         "телеграм-каналы, собирает цены и график. Раз в тридцать дней менеджер звонит и уточняет, "
         "берут ли вашу модель и есть ли подмена. В прототипе прогон имитируется — смотрите лог: "
         "одна карточка не подтвердилась и ушла менеджеру. Один прогон по городу — около сорока рублей.",
         s_agent, 0.3),
        ("08-economics", "Вот заявка Игоря — это лид. Пользователь не платит: платит мастерская — "
         "подписка три тысячи рублей в месяц за пакет из десяти заявок, это триста рублей за заявку. "
         "При чеке три-три с половиной тысячи и марже мастерской тридцать процентов подписка "
         "окупается с трёх целых одной десятой оплаченного ремонта, это конверсия от тридцати одного "
         "процента. При конверсии сорок-шестьдесят процентов это четыре-шесть ремонтов. Одно живое "
         "интервью подтвердило цену три тысячи за пять-десять клиентов, маржа в процентах пока не "
         "подтверждена. Проверяем на пилоте: десять контрактов и их продления.",
         s_economics, 0.3),
        ("09-back", "Возвращаемся в каталог: цены обновлены сегодня.", s_back, 0.5),
        ("10-rental", "Прокаты — второй поток: подменный велосипед на время ремонта, двенадцать тысяч "
         "в месяц. У проката метка «партнёр, оплачено»: платное размещение сверх подписки видно, но "
         "не влияет ни на проверку, ни на порядок — сортировка по расстоянию.", s_rental, 0.4),
        ("11-proof", "Тринадцать синтетических интервью: восемь курьеров и пять мастерских, ответы "
         "моделей по заданным ролям. Совпало главное: простой один-два дня, приезжали зря семь из "
         "восьми, решает «берут ли мою модель», а мастерские боятся перепродажи лида. Это гипотезы, "
         "а не доказательство. Плюс одно живое интервью с мастерской: подтвердило чек три-три с "
         "половиной тысячи и цену три тысячи за пять-десять клиентов. Выборка один человек, n равно "
         "единице, это первое живое подтверждение, не доказательство. У КурьерСервиса метка снята — "
         "цены на сайте не нашлись, карточка ждёт менеджера.", s_proof, 0.4),
        ("12-scale", "Рынок Казани — восемьдесят-девяносто пять точек ремонта, потолок пять-восемь "
         "миллионов рублей в год. Дальше — шестнадцать городов-миллионников: шестьдесят-восемьдесят "
         "миллионов при той же модели. Первый шаг — пилот и десять платящих мастерских.", s_scale, 0.4),
        ("13-later", "Что сознательно оставили за рамками: настоящий парсинг и модель, карта вместо схемы, "
         "кабинет сервиса, оплата подписки, эс-эм-эс.", s_later, 0.4),
        ("14-tools", "Какие инструменты помогли: канва и данные — из первого домашнего задания, прототип "
         "собран ассистентом OpenCode на модели DeepSeek V4.1 Flash. Озвучка — Gemini TTS, запись "
         "экрана — Playwright. Интерфейс — обычные HTML, CSS и JavaScript, без сборщика и фреймворков: "
         "файлы открываются как есть. Спасибо за внимание.", s_tools, 0.5),
    ]


# ---------- субтитры ----------

def ass_time(seconds: float) -> str:
    cs = int(round(seconds * 100))
    h, cs = divmod(cs, 360_000)
    m, cs = divmod(cs, 6_000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def wrap(text: str, width: int = 58) -> list[str]:
    words = text.split()
    lines, line = [], ""
    for word in words:
        candidate = f"{line} {word}".strip()
        if len(candidate) <= width:
            line = candidate
            continue
        if line:
            lines.append(line)
        line = word
    if line:
        lines.append(line)
    return lines


def chunks(text: str, limit: int = 74) -> list[str]:
    """Делит реплику на однострочные титры: цельная плашка читается аккуратнее."""
    pieces = re.split(r"(?<=[.!?…])\s+", text.strip())
    out: list[str] = []
    for piece in pieces:
        if len(piece) <= limit:
            out.append(piece)
            continue
        bits = re.split(r"(?<=[,;:])\s+", piece)
        buf = ""
        for bit in bits:
            if len(buf) + len(bit) + 1 <= limit:
                buf = f"{buf} {bit}".strip()
            else:
                if buf:
                    out.append(buf)
                buf = bit
        if buf:
            out.append(buf)
    return out


ASS_HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1600
PlayResY: 900
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Sub,Segoe UI,22,&H00FFFFFF,&H00FFFFFF,&H00000000,&H33000000,-1,0,0,0,100,100,0,0,3,10,0,2,120,120,32,204

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def ass_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")")


def build_ass(timeline: list[dict]) -> str:
    """ASS с фиксированным кадром 1600x900: размер шрифта в пикселях предсказуем."""
    lines = [ASS_HEADER]
    for item in timeline:
        parts = chunks(item["text"])
        weights = [len(p) for p in parts]
        total = sum(weights) or 1
        start = item["start"]
        for part, weight in zip(parts, weights):
            span = item["duration"] * weight / total
            body = ass_escape(part)
            lines.append(
                f"Dialogue: 0,{ass_time(start)},{ass_time(start + span)},Sub,,0,0,0,,{body}\n"
            )
            start += span
    return "".join(lines)


# ---------- звук и сборка ----------

def build_audio(timeline: list[dict], total: float, out: Path) -> None:
    count = int(total * RATE) + 1
    buf = array("h", bytes(2 * count))
    for item in timeline:
        with wave.open(str(item["wav"]), "rb") as w:
            assert w.getframerate() == RATE, f"ожидалось {RATE} Гц, в файле {w.getframerate()}"
            data = array("h")
            data.frombytes(w.readframes(w.getnframes()))
        offset = int((item["start"] + 0.12) * RATE)
        for k, value in enumerate(data):
            idx = offset + k
            if 0 <= idx < count:
                buf[idx] = value
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(buf.tobytes())


def ffprobe_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


def main() -> int:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    model = DEFAULT_VOICE
    voice = None
    if TTS_ENGINE == "piper":
        if not model.exists():
            print(f"нет модели голоса: {model}")
            return 1
        from piper import PiperVoice

        voice = PiperVoice.load(str(model))
    elif not os.environ.get("POLZA_API_KEY"):
        print("нет POLZA_API_KEY: задайте TTS_ENGINE=piper для локальной озвучки")
        return 1

    plan = []
    items = segments()
    chars = sum(len(normalize_speech(text)) for _, text, _, _ in items)
    if TTS_ENGINE == "polza":
        estimate = chars * TTS_RATE_RUB / 1e6
        print(f"ozvuchka: {chars} simvolov, ocenka {estimate:.1f} RUB (limit {TTS_LIMIT_RUB:.0f})")
        if estimate > TTS_LIMIT_RUB:
            print("stop: ocenka vyshe limita")
            return 1

    for slug, text, run, lead in items:
        speech = normalize_speech(text)
        wav = synth_polza(speech, slug) if TTS_ENGINE == "polza" else synth_piper(voice, speech, slug)
        plan.append({"slug": slug, "text": text, "run": run, "lead": lead,
                     "wav": wav, "audio": wav_seconds(wav)})
    total_audio = sum(p["audio"] for p in plan)
    print(f"vozvuk: {len(plan)} segmentov, {total_audio:.1f} s")

    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel="chrome", headless=True,
            args=["--hide-scrollbars", "--force-device-scale-factor=1", "--mute-audio"],
        )
        ctx = browser.new_context(
            viewport={"width": WIDTH, "height": HEIGHT},
            record_video_dir=str(RAW_DIR),
            record_video_size={"width": WIDTH, "height": HEIGHT},
            device_scale_factor=1,
        )
        page = ctx.new_page()
        page.goto(BASE_URL, wait_until="networkidle")
        page.evaluate("() => { localStorage.clear(); sessionStorage.clear(); }")
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".row", timeout=20000)
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(1300)
        perf0 = page.evaluate("() => performance.now()")

        demo = Demo(page)
        demo.wait(START_PAUSE)
        t0 = time.monotonic()
        perf_t0 = page.evaluate("() => performance.now()")
        # Видео пишется с момента создания страницы; всё остальное считаем от t0.
        offset = (perf_t0 - perf0) / 1000.0
        print(f"  video offset: {offset:.2f} s")
        timeline = []
        for item in plan:
            start = time.monotonic() - t0
            item["run"](demo)
            spent = time.monotonic() - t0 - start
            duration = max(item["audio"] + GAP, spent + 0.4)
            remaining = duration - spent
            if remaining > 0:
                demo.filler(remaining)
            timeline.append({"text": item["text"], "wav": item["wav"],
                             "start": start + offset, "duration": duration})
            print(f"  {item['slug']}: start {start + offset:6.1f}s  audio {item['audio']:5.1f}s  seg {duration:5.1f}s  | {demo.drain()}")

        page.wait_for_timeout(1500)
        video_path = Path(page.video.path()) if page.video else None
        ctx.close()
        browser.close()

    if not video_path or not video_path.exists():
        print("видео не записалось")
        return 1

    raw_duration = ffprobe_duration(video_path)
    total = timeline[-1]["start"] + timeline[-1]["duration"] + 1.2
    print(f"video: {raw_duration:.1f} s, timeline {total:.1f} s")

    audio_path = BUILD / "voice.wav"
    build_audio(timeline, total, audio_path)

    SUB_PATH.write_text(build_ass(timeline), encoding="utf-8")

    final = OUT_DIR / "velodok-dz2.mp4"
    cmd = [
        "ffmpeg", "-y", "-i", str(video_path), "-i", str(audio_path),
        "-vf", "ass=subs.ass",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-r", str(FPS), "-t", f"{total:.2f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
        "-movflags", "+faststart", "-shortest", str(final),
    ]
    subprocess.run(cmd, cwd=str(BUILD), check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    print(f"gotovo: {final}  {ffprobe_duration(final):.1f} s, {final.stat().st_size / 1e6:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
