import json
from pathlib import Path

p = Path("prototype/data.json")
data = json.loads(p.read_text(encoding="utf-8"))

checks = {
    "moped-dok": {
        "partner": False,
        "checks": [
            {"label": "Цена ремонта", "value": "от 1 500 ₽", "source": "сайт сервиса", "date": "2026-12-12", "state": "ok"},
            {"label": "График работы", "value": "до 21:00", "source": "сайт сервиса", "date": "2026-12-12", "state": "ok"},
            {"label": "Берут э-мопед", "value": "да, в день обращения", "source": "звонок", "date": "2026-12-04", "state": "ok"},
            {"label": "Подменная техника", "value": "нет, только ремонт", "source": "звонок", "date": "2026-12-04", "state": "warn"},
        ],
    },
    "electro-south": {
        "partner": False,
        "checks": [
            {"label": "Диагностика", "value": "900 ₽, засчитывается в ремонт", "source": "сайт сервиса", "date": "2026-12-12", "state": "ok"},
            {"label": "График работы", "value": "до 20:00", "source": "сайт сервиса", "date": "2026-12-12", "state": "ok"},
            {"label": "Берут э-мопед", "value": "да, очередь 1 день", "source": "звонок", "date": "2026-12-05", "state": "ok"},
            {"label": "Подменная техника", "value": "нет", "source": "звонок", "date": "2026-12-05", "state": "warn"},
        ],
    },
    "velomaster": {
        "partner": False,
        "checks": [
            {"label": "Цена ТО", "value": "от 700 ₽", "source": "сайт сервиса", "date": "2026-12-10", "state": "warn"},
            {"label": "График работы", "value": "до 19:00", "source": "сайт сервиса", "date": "2026-12-10", "state": "warn"},
            {"label": "Электротехника", "value": "только диагностика", "source": "звонок", "date": "2026-11-20", "state": "warn"},
            {"label": "Очередь", "value": "2 дня", "source": "звонок", "date": "2026-11-20", "state": "warn"},
        ],
    },
    "courier-24": {
        "partner": False,
        "checks": [
            {"label": "Цена выезда", "value": "не опубликована на сайте", "source": "сайт не отвечает", "date": "2026-12-09", "state": "unknown"},
            {"label": "График работы", "value": "круглосуточно", "source": "сайт сервиса", "date": "2026-12-09", "state": "warn"},
            {"label": "Берут э-мопед", "value": "да, выезд по городу", "source": "звонок", "date": "2026-11-15", "state": "warn"},
            {"label": "Подменная техника", "value": "не проверено", "source": "нужен менеджер", "date": None, "state": "unknown"},
        ],
    },
    "veloshering": {
        "partner": True,
        "checks": [
            {"label": "Тариф", "value": "500 ₽ в день", "source": "сайт проката", "date": "2026-12-12", "state": "ok"},
            {"label": "Наличие", "value": "3 велосипеда свободны", "source": "звонок", "date": "2026-12-12", "state": "ok"},
            {"label": "Подмена для курьеров", "value": "да, 2 000 ₽ за 3 дня", "source": "звонок", "date": "2026-12-12", "state": "ok"},
            {"label": "Залог", "value": "по паспорту", "source": "сайт проката", "date": "2026-12-12", "state": "ok"},
        ],
    },
}

for s in data["services"]:
    extra = checks[s["id"]]
    s["partner"] = extra["partner"]
    s["checks"] = extra["checks"]

p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("updated", len(data["services"]))
