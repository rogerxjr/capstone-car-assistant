"""Build a deduplicated Malaysian model reference from the official JPJ CSV."""

import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

source = Path(sys.argv[1])
destination = Path(__file__).with_name("jpj-models.json")
models = defaultdict(Counter)
dates = []
with source.open(encoding="utf-8-sig", newline="") as stream:
    for row in csv.DictReader(stream):
        maker, model = (row[key].strip().upper() for key in ("maker", "model"))
        if not maker or not model or model in {"OTHER", "OTHERS", "-", "TIDAK DIKETAHUI"}:
            continue
        models[maker, model][row["fuel"].strip()] += 1
        dates.append(row["date_reg"])

ranked = sorted(models.items(), key=lambda entry: (-entry[1].total(), entry[0]))[:600]
payload = {
    "source": "JPJ / Ministry of Transport Malaysia · CC BY 4.0",
    "url": "https://data.gov.my/data-catalogue/registration_transactions_car",
    "from": min(dates),
    "through": max(dates),
    "models": [[maker, model, fuels.total(), sorted(fuel for fuel in fuels if fuel)]
               for (maker, model), fuels in ranked],
}
destination.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"Saved {len(ranked)} unique make/model pairs ({payload['from']}–{payload['through']})")
