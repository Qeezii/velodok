#!/usr/bin/env python3
"""Проверка целостности данных и файлов прототипа.

Запуск: python tools/check.py
Fail-closed: любая проблема — exit 1.
"""
from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROTO = ROOT / "prototype"

REQUIRED_SERVICE_FIELDS = {
    "id": str,
    "name": str,
    "kind": str,
    "kindLabel": str,
    "district": str,
    "address": str,
    "distanceKm": (int, float),
    "rating": (int, float),
    "reviewsCount": int,
    "priceFrom": (int, float),
    "openUntil": str,
    "urgent": bool,
    "lastChecked": str,
    "statusNote": str,
    "phone": str,
    "description": str,
    "tags": list,
    "special": list,
    "prices": list,
    "reviews": list,
}

errors: list[str] = []


def fail(msg: str) -> None:
    errors.append(msg)


def check_iso(value: str, where: str) -> None:
    try:
        date.fromisoformat(value)
    except ValueError:
        fail(f"{where}: дата {value!r} не в формате YYYY-MM-DD")


def main() -> int:
    data_path = PROTO / "data.json"
    if not data_path.exists():
        fail("prototype/data.json не найден")
        return report()

    try:
        data = json.loads(data_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"data.json невалиден: {exc}")
        return report()

    product = data.get("product", {})
    for key in ("name", "tagline", "demoDate", "notice"):
        if not product.get(key):
            fail(f"product.{key} пуст")
    if product.get("demoDate"):
        check_iso(product["demoDate"], "product.demoDate")

    districts = data.get("districts") or []
    if len(districts) < 2:
        fail("нужно минимум 2 района")

    services = data.get("services") or []
    if len(services) < 3:
        fail("нужно минимум 3 сервиса")

    ids: set[str] = set()
    for i, s in enumerate(services):
        where = f"services[{i}]"
        if not isinstance(s, dict):
            fail(f"{where}: не объект")
            continue
        for field, typ in REQUIRED_SERVICE_FIELDS.items():
            if field not in s:
                fail(f"{where} ({s.get('id', '?')}): нет поля {field}")
            elif not isinstance(s[field], typ):
                fail(f"{where}.{field}: тип {type(s[field]).__name__}, ожидался {typ}")
        sid = s.get("id", "")
        if sid in ids:
            fail(f"{where}: повтор id {sid}")
        ids.add(sid)
        if s.get("district") not in districts:
            fail(f"{where}: район {s.get('district')!r} не из списка districts")
        if not 0 <= float(s.get("rating", 0)) <= 5:
            fail(f"{where}: rating вне 0..5")
        if s.get("kind") not in ("service", "rental"):
            fail(f"{where}: kind должен быть service или rental")
        if not s.get("tags"):
            fail(f"{where}: пустые tags")
        m = s.get("map")
        if not isinstance(m, dict) or "x" not in m or "y" not in m:
            fail(f"{where}: нет map.x / map.y")
        else:
            for axis in ("x", "y"):
                if not isinstance(m[axis], (int, float)) or not 0 <= m[axis] <= 100:
                    fail(f"{where}: map.{axis} вне 0..100")
        if len(s.get("prices") or []) < 2:
            fail(f"{where}: нужно минимум 2 позиции цен")
        if len(s.get("reviews") or []) < 1:
            fail(f"{where}: нужен минимум 1 отзыв")
        check_iso(s.get("lastChecked", ""), where)

    comparison = data.get("comparison") or {}
    if len(comparison.get("rows") or []) < 3:
        fail("comparison.rows: нужно минимум 3 строки")

    for name in ("index.html", "styles.css", "app.js", "data.json"):
        if not (PROTO / name).exists():
            fail(f"prototype/{name} не найден")

    for font in ("onest-cyr.woff2", "onest-lat.woff2"):
        if not (PROTO / "fonts" / font).exists():
            fail(f"prototype/fonts/{font} не найден")

    html = (PROTO / "index.html").read_text(encoding="utf-8")
    for needle in ('id="app"', "styles.css", "app.js"):
        if needle not in html:
            fail(f"index.html: нет {needle}")

    js = (PROTO / "app.js").read_text(encoding="utf-8")
    for hardcoded in ("courier-24",):
        if hardcoded not in {s.get("id") for s in services}:
            fail(f"app.js ссылается на id {hardcoded}, которого нет в data.json")
        if hardcoded not in js:
            fail(f"app.js: потеряна ссылка на {hardcoded}")

    demo_date = product.get("demoDate", "")
    fresh = [s.get("id") for s in services if s.get("lastChecked") == demo_date]
    if len(fresh) != 3:
        fail(f"requirements: ожидалось 3 карточки с lastChecked={demo_date}, найдено {len(fresh)}")

    check_economics()
    check_docs()

    return report(services, comparison)


def check_economics() -> None:
    """Арифметика границ окупаемости пакетов: чек 3250 ₽, подписка 3000 ₽."""
    import math

    check = 3250.0
    sub = 3000.0
    for margin, need10, need5 in ((0.30, 31, 62), (0.50, 19, 37), (0.65, 15, 29)):
        unit = check * margin
        got10 = math.ceil(sub / unit / 10 * 100)
        got5 = math.ceil(sub / unit / 5 * 100)
        if (got10, got5) != (need10, need5):
            fail(f"границы окупаемости при марже {margin:.0%}: получено {got10}/{got5}%, ожидалось {need10}/{need5}%")
    if round(0.6 * 10 * check * 0.65 - sub) != 9675:
        fail("таблица прибыли: 60% при марже 65% должно быть 9675 ₽")


def check_docs() -> None:
    """Защита от возврата старых противоречий после правок ревью 14.12."""
    docs = {p.name: p.read_text(encoding="utf-8") for p in (ROOT / "docs").glob("*.md")}
    forbidden = {
        "fin-model.md": ["6–12 млн", "12–15 заявок", "9 680"],
        "case.md": ["окупается за **3 ремонта", "в карточках 1 500–3 500"],
        "team-brief.md": ["за 3 ремонта", "12–15 заявок"],
        "video-script.md": ["пять ремонтов", "чек 2 000"],
    }
    for name, needles in forbidden.items():
        text = docs.get(name, "")
        for needle in needles:
            if needle in text:
                fail(f"{name}: осталась устаревшая формулировка «{needle}»")


def report(services=None, comparison=None) -> int:
    if errors:
        print("ОШИБКИ:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"OK: карточек {len(services or [])}, строк сравнения {len(comparison.get('rows', []) if comparison else [])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
