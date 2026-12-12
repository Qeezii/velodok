from pathlib import Path

files = [
    "prototype/index.html",
    "prototype/app.js",
    "prototype/data.json",
    "README.md",
    "AGENTS.md",
    "docs/case.md",
    "docs/video-script.md",
    "docs/plan.md",
    "docs/design.md",
    "docs/requirements.md",
]

for name in files:
    p = Path(name)
    if not p.exists():
        print("skip", name)
        continue
    text = p.read_text(encoding="utf-8")
    hits = text.count("ВелоРядом")
    if hits:
        p.write_text(text.replace("ВелоРядом", "ВелоДок"), encoding="utf-8")
    print(f"{name}: {hits}")
