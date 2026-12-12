"""Демо голосов Piper: сравнить тембр и темп, выбрать под видео."""

import os
import pathlib
import wave

from piper import PiperVoice, SynthesisConfig

VOICES = pathlib.Path(os.environ.get("TEMP", "")) / "opencode" / "piper" / "voices"
OUT = pathlib.Path(__file__).resolve().parent.parent / "build" / "voice-demo"

LINE_1 = (
    "Открывает карточку. Берут э-мопеды, диагностика бесплатно, ремонт от тысячи пятисот. "
    "Главное — блок «Что проверено»: цена и график сверены сегодня с сайта."
)
LINE_2 = (
    "Прототип собран ассистентом опен код на модели дипсик, вёрстка и скрипты без сборки."
)

VARIANTS = [
    ("dmitri", 1.0),
    ("dmitri", 1.12),
    ("dmitri", 1.22),
    ("denis", 1.12),
    ("irina", 1.12),
    ("ruslan", 1.12),
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    loaded: dict[str, PiperVoice] = {}
    for name, scale in VARIANTS:
        if name not in loaded:
            loaded[name] = PiperVoice.load(str(VOICES / f"ru_RU-{name}-medium.onnx"))
        cfg = SynthesisConfig(
            length_scale=scale,
            sentence_silence=0.12,
            noise_scale=0.6,
            noise_w_scale=0.8,
        )
        for idx, text in ((1, LINE_1), (2, LINE_2)):
            path = OUT / f"{name}-{str(scale).replace('.', '_')}-{idx}.wav"
            with wave.open(str(path), "wb") as w:
                loaded[name].synthesize_wav(text, w, syn_config=cfg)
        print(name, scale, "ok")


if __name__ == "__main__":
    main()
