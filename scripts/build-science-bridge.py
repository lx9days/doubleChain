"""Build the local evidence index for the combined science and patent view."""
import csv
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "data-derived/nev"
science = json.loads((root / "science-v1/science.json").read_text(encoding="utf8"))
sample = json.loads((root / "demo-listed-3000-v1/demo-data.json").read_text(encoding="utf8"))
linked = {link["application_id"] for link in science["candidate_links"]}
base = {p["application_number"] for p in sample["patents"]}
index = {number: {"stages": [], "companies": {}, "regions": []} for number in linked | base}
with (root / "listed-v1/candidate-records.csv").open(encoding="utf-8-sig", newline="") as source:
    for row in csv.DictReader(source):
        number = row["申请号"]
        if number not in index:
            continue
        entry = index[number]
        region = row["申请人地区"]
        if region and region not in entry["regions"]:
            entry["regions"].append(region)
        if number not in linked:
            continue
        stage = row["stage_id"] or "unclassified"
        if stage not in entry["stages"]:
            entry["stages"].append(stage)
        # Applicant types are unordered. Only accept a separate, exact enterprise name.
        company = row["企业名称"].strip()
        if company and company in re.split(r"\s*[;；]\s*", row["申请人"].strip()):
            evidence = entry["companies"].setdefault(company, [])
            if row["record_id"] not in evidence:
                evidence.append(row["record_id"])

output = root / "science-v1/bridge.json"
output.write_text(json.dumps(index, ensure_ascii=False, sort_keys=True), encoding="utf8")
print(len(base), len(linked), sum(bool(index[n]["companies"]) for n in linked))
