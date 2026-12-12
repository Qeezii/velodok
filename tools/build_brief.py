"""Собирает бриф команды в стиле бренда: Markdown -> HTML -> PDF (headless Chrome)."""

import base64
import pathlib
import re
import subprocess
import sys

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "team-brief.md"
HTML = ROOT / "build" / "team-brief.html"
PDF = ROOT / "docs" / "team-brief.pdf"
FONTS = ROOT / "prototype" / "fonts"
CHROME = pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

CSS = """
@page { size: A4; margin: 15mm 15mm 14mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  font: 400 9.4pt/1.45 Onest, "Segoe UI", sans-serif;
  color: #101418; background: #f2f3f0; margin: 0;
}
h1, h2, h3, h4 { font-weight: 800; letter-spacing: -0.02em; color: #101418; }
h1 { font-size: 34pt; line-height: 1.02; margin: 0 0 6pt; }
h2 {
  font-size: 13pt; margin: 13pt 0 6pt; padding-top: 7pt;
  border-top: 1px solid #d5dad4; break-after: avoid;
}
h2:first-of-type { border-top: none; padding-top: 0; }
p { margin: 0 0 5pt; }
ul, ol { margin: 0 0 7pt; padding-left: 15pt; }
li { margin-bottom: 2.5pt; }
li::marker { color: #1b4dd8; }
ol li::marker { font-weight: 700; }
table {
  width: 100%; border-collapse: collapse; margin: 5pt 0 11pt;
  font-size: 9pt; break-inside: avoid;
}
th, td { text-align: left; padding: 5pt 7pt; border-bottom: 1px solid #dde2e2; vertical-align: top; }
th { background: #e8ebe6; font-weight: 700; }
tbody tr:nth-child(even) { background: #f7f8f5; }
strong { font-weight: 700; }
code {
  font-family: "Cascadia Mono", Consolas, monospace; font-size: 8.6pt;
  background: #e8ebe6; padding: 0 3pt; border-radius: 3px;
}
a { color: #1b4dd8; text-decoration: none; }
blockquote { margin: 7pt 0; padding: 2pt 0 2pt 10pt; border-left: 4px solid #c6f24e; color: #3f4a55; }
hr { border: none; border-top: 1px solid #d5dad4; margin: 12pt 0; }

.cover {
  min-height: 245mm; display: flex; flex-direction: column;
  justify-content: space-between; break-after: page;
}
.brand { display: flex; align-items: center; gap: 10pt; }
.logo {
  width: 56pt; height: 56pt; border-radius: 15pt; background: #101418;
  color: #c6f24e; font-weight: 800; font-size: 30pt; line-height: 56pt;
  text-align: center; letter-spacing: 1pt;
}
.brand-name { font-weight: 800; font-size: 15pt; letter-spacing: -0.01em; }
.brand-note { font-size: 9pt; color: #566170; }
.kicker { font-size: 10pt; color: #566170; margin-bottom: 10pt; }
.lead { font-size: 12.5pt; line-height: 1.4; color: #3f4a55; max-width: 150mm; margin: 0 0 14pt; }
.offer {
  background: #c6f24e; color: #243000; font-size: 13pt; font-weight: 700;
  line-height: 1.35; padding: 12pt 14pt; border-radius: 10pt; margin: 0 0 16pt;
}
.meta { display: flex; gap: 8pt; flex-wrap: wrap; }
.chip {
  border: 1px solid #c8cfcb; border-radius: 20pt; padding: 4pt 12pt;
  font-size: 9pt; color: #3f4a55; background: #ffffff;
}
.chip.hot { background: #101418; border-color: #101418; color: #c6f24e; font-weight: 600; }
.cover-foot { font-size: 8.6pt; color: #566170; border-top: 1px solid #d5dad4; padding-top: 8pt; }
.inside { margin-top: 26pt; }
.inside-title { font-size: 9pt; color: #566170; margin-bottom: 6pt; }
.inside ol {
  margin: 0; padding: 0; list-style: none;
  display: grid; grid-template-columns: 1fr 1fr; gap: 6pt 18pt;
  font-size: 10pt; color: #3f4a55;
}
.inside li { margin: 0; display: flex; gap: 7pt; }
.inside li b { color: #1b4dd8; font-weight: 700; font-variant-numeric: tabular-nums; }
"""


def font_face(name: str, path: pathlib.Path) -> str:
    data = base64.b64encode(path.read_bytes()).decode()
    return (
        "@font-face{font-family:Onest;font-style:normal;font-weight:400 800;"
        f"src:url(data:font/woff2;base64,{data}) format('woff2');}}"
    )


def build_cover(head: str) -> str:
    offer = re.search(r"\*\*Одна строка:\*\*\s*(.+?)(?:\n|$)", head, re.S)
    full = re.search(r"\*\*Полное название:\*\*\s*(.+?)(?:\n|$)", head, re.S)
    short = re.search(r"\*\*Короткое имя:\*\*\s*(.+?)(?:\n|$)", head, re.S)
    meta = re.search(r"Курс:\s*(.+?)(?:\n|$)", head, re.S)

    def clean(match) -> str:
        return re.sub(r"\s+", " ", match.group(1)).strip() if match else ""

    full_text = clean(full).split("**Короткое имя:**")[0].strip()

    return f"""
    <header class="cover">
      <div>
        <div class="brand">
          <div class="logo">вд</div>
          <div>
            <div class="brand-name">ВелоДок</div>
            <div class="brand-note">{clean(short)}</div>
          </div>
        </div>

        <p class="kicker" style="margin-top:28pt">Бриф для команды</p>
        <h1>Ремонт и прокат<br>рядом. С ценой<br>до звонка.</h1>
        <p class="lead">{full_text}</p>
        <p class="offer">{clean(offer)}</p>

        <div class="meta">
          <span class="chip hot">ДЗ №2 · видео сдано</span>
          <span class="chip">защита 25.12.2026</span>
          <span class="chip">прототип работает</span>
        </div>

        <div class="inside">
          <div class="inside-title">Внутри</div>
          <ol>
            <li><b>1</b> Продукт и проблема</li>
            <li><b>2</b> Сценарий и гарантия</li>
            <li><b>3</b> Бизнес-модель и тарифы</li>
            <li><b>4</b> Рынок Казани и экономика</li>
            <li><b>5</b> Что готово и что имитировано</li>
            <li><b>6</b> План до защиты и роли</li>
          </ol>
        </div>
      </div>

      <div class="cover-foot">
        {clean(meta)}<br>
        Репозиторий: github.com/Qeezii/velodok · Прототип: localhost:8080
      </div>
    </header>
    """


def main() -> int:
    if not SRC.exists():
        print("нет docs/team-brief.md")
        return 1
    text = SRC.read_text(encoding="utf-8")
    head, body = text.split("\n## ", 1)
    head = head.replace("# ", "", 1)
    content = markdown.markdown("## " + body, extensions=["tables", "sane_lists"])

    fonts = "".join(
        font_face("Onest", FONTS / name)
        for name in ("onest-lat.woff2", "onest-cyr.woff2")
        if (FONTS / name).exists()
    )
    HTML.parent.mkdir(parents=True, exist_ok=True)
    HTML.write_text(
        "<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'>"
        "<title>ВелоДок — бриф для команды</title>"
        f"<style>{fonts}{CSS}</style></head><body>"
        f"{build_cover(head)}<main>{content}</main></body></html>",
        encoding="utf-8",
    )

    if not CHROME.exists():
        print("нет Chrome, HTML готов:", HTML)
        return 1
    subprocess.run(
        [str(CHROME), "--headless", "--disable-gpu", "--no-pdf-header-footer",
         f"--print-to-pdf={PDF}", HTML.as_uri()],
        check=True, capture_output=True,
    )
    print("pdf:", PDF, PDF.stat().st_size, "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
