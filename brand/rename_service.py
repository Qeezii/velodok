from pathlib import Path

files = [
    "prototype/data.json",
    "docs/case.md",
    "docs/video-script.md",
    "docs/requirements.md",
    "docs/plan.md",
    "README.md",
    "AGENTS.md",
]

for name in files:
    p = Path(name)
    if not p.exists():
        continue
    text = p.read_text(encoding="utf-8")
    n = text.count("МопедДок")
    if n:
        p.write_text(text.replace("МопедДок", "МопедМастер"), encoding="utf-8")
    print(f"{name}: {n}")
