"""Rebuild the local science view's patent supplement from listed-v1."""
import csv
import hashlib
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data-derived/nev"
LIMIT = 360


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf8"))


def build():
    sample = read("demo-listed-3000-v1/demo-data.json")
    bridge = read("science-v1/bridge.json")
    linked = {link["application_id"] for link in read("science-v1/science.json")["candidate_links"]}
    base = {p["application_number"]: p["source_record_id"] for p in sample["patents"]}
    names = {c["company_id"]: c["name"] for c in sample["companies"]}
    existing = {names[e["company_id"]] for e in sample["patent_company"]}
    existing.update(name for number in linked for name in bridge[number]["companies"])
    originals = {}
    groups = defaultdict(list)
    with (ROOT / "listed-v1/candidate-records.csv").open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            number = row["申请号"]
            if number in base and row["record_id"] == base[number]:
                originals[number] = row["申请人"]
            if number and number not in base and number not in linked:
                groups[number].append({k: row[k] for k in (
                    "申请人", "申请日", "专利名称", "IPC主分类号", "企业名称",
                    "record_id", "申请人地区", "stage_id")})
    assert originals.keys() == base.keys()
    pool = []
    for number, rows in groups.items():
        first = rows[0]
        if any(len({r[k] for r in rows}) != 1 for k in ("申请人", "申请日", "专利名称")):
            continue
        try:
            year = date.fromisoformat(first["申请日"]).year
        except ValueError:
            continue
        if not 2002 <= year <= 2026 or not first["专利名称"].strip():
            continue
        applicants = {s.strip() for s in re.split("[;；]", first["申请人"]) if s.strip()}
        companies = defaultdict(set)
        for row in rows:
            name = row["企业名称"].strip()
            if name in applicants and row["record_id"]:
                companies[name].add(row["record_id"])
        # Never infer a second company from a stock affiliation or applicant type.
        if len(companies) < 2 or companies.keys() != applicants:
            continue
        pool.append(dict(id=number, name=first["专利名称"], date=first["申请日"],
                         applicants=first["申请人"], ipc=first["IPC主分类号"],
                         companies={k: sorted(v) for k, v in companies.items()},
                         sources=sorted({r["record_id"] for r in rows}),
                         regions=sorted({r["申请人地区"] for r in rows if r["申请人地区"]}),
                         stages=sorted({r["stage_id"] or "unclassified" for r in rows})))

    # Spread the sample over distinct applicant groups before repeating a group.
    pool.sort(key=lambda p: hashlib.sha256(p["id"].encode()).digest())
    seen, added, selected, repeats = set(), set(), [], []
    for p in pool:
        key = frozenset(p["companies"])
        if key in seen:
            repeats.append(p)
        else:
            seen.add(key)
            selected.append(p)
    patents = []
    for p in selected + repeats:
        new = p["companies"].keys() - existing - added
        if len(patents) + 1 + len(added) + len(new) <= LIMIT:
            patents.append(p)
            added.update(new)
    assert 300 <= len(patents) + len(added) <= LIMIT
    output = ROOT / "science-v1/patent-extra.json"
    output.write_text(json.dumps(dict(originals=originals, patents=patents),
                                 ensure_ascii=False, sort_keys=True), encoding="utf8")
    print("base, linked, existing companies, eligible, added patents, added companies, added edges:",
          len(base), len(linked), len(existing), len(pool), len(patents), len(added),
          sum(len(p["companies"]) for p in patents))


if __name__ == "__main__":
    build()
