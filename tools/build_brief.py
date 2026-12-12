"""Собирает бриф команды: Markdown -> HTML -> PDF через headless Chrome."""

import pathlib
import subprocess
import sys

import markdown

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "team-brief.md"
HTML = ROOT / "build" / "team-brief.html"
PDF = ROOT / "docs" / "team-brief.pdf"
CHROME = pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

CSS = """
@page { size: A4; margin: 16mm 14mm; }
* { box-sizing: border-box; }
body { font: 10.5pt/1.45 "Segoe UI", system-ui, sans-serif; color: #1b1e22; margin: 0; }
h1 { font-size: 22pt; margin: 0 0 4pt; letter-spacing: -0.02em; }
h2 { font-size: 13pt; margin: 16pt 0 6pt; padding-top: 6pt; border-top: 1px solid #dcdfd9; break-after: avoid; }
h2:first-of-type { border-top: none; }
p { margin: 0 0 6pt; }
ul, ol { margin: 0 0 8pt; padding-left: 16pt; }
li { margin-bottom: 3pt; }
table { width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; font-size: 9.5pt; break-inside: avoid; }
th, td { text-align: left; padding: 4pt 6pt; border-bottom: 1px solid #e3e6e0; vertical-align: top; }
th { background: #f2f3f0; font-weight: 600; }
strong { font-weight: 600; }
code { font-family: Consolas, monospace; font-size: 9pt; background: #f2f3f0; padding: 0 2pt; }
a { color: #1f4fd8; }
blockquote { margin: 6pt 0; padding-left: 10pt; border-left: 3px solid #c9d14a; color: #444; }
hr { border: none; border-top: 1px solid #dcdfd9; margin: 12pt 0; }
"""


def main() -> int:
    if not SRC.exists():
        print("нет docs/team-brief.md")
        return 1
    text = SRC.read_text(encoding="utf-8")
    body = markdown.markdown(text, extensions=["tables", "sane_lists"])
    HTML.parent.mkdir(parents=True, exist_ok=True)
    HTML.write_text(
        f"<!DOCTYPE html><html lang='ru'><head><meta charset='utf-8'>"
        f"<title>ВелоДок — бриф для команды</title><style>{CSS}</style></head>"
        f"<body>{body}</body></html>",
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
