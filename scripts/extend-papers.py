"""Fetch only the two missing OpenAlex periods, preserving the original sample."""
import gzip, json, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone
from pathlib import Path
from collections import Counter
from hashlib import sha256

base = Path(__file__).resolve().parents[1] / 'data-derived/nev'
root = base / 'science-v1'
ev='("electric vehicle" OR "electric vehicles" OR "electric bus" OR "new energy vehicle" OR "power battery" OR "traction battery")'
queries={
'materials':ev+' AND (cathode OR anode OR electrolyte OR separator OR "battery materials" OR "solid-state battery" OR "lithium iron phosphate")',
'systems':ev+' AND ("battery management" OR "thermal management" OR motor OR inverter OR "electric drive" OR "state of charge")',
'vehicle':'("electric vehicle" OR "electric vehicles" OR "electric bus" OR "hybrid electric vehicle") AND (powertrain OR chassis OR lightweight OR "energy management" OR assembly OR manufacturing OR "vehicle control" OR suspension)',
'charging':'("electric vehicle" OR "electric vehicles" OR "electric bus") AND (charging OR swapping OR "vehicle to grid")',
'maintenance':ev+' AND ("thermal runaway" OR fault OR diagnosis OR "state of health" OR safety OR degradation OR prognosis)',
'recycling':'("retired power battery" OR "retired power batteries" OR "retired electric vehicle batteries" OR "spent power batteries" OR "spent traction batteries") OR ('+ev+' AND (recycling OR "second life" OR "echelon utilization" OR disassembly OR remanufacturing))'}


cache = root / 'extended-source'
def download():
    cache.mkdir(exist_ok=True)
    for years in ['2002-2014', '2026', '2002|2004', '2002-2003']:
        for stage, query in queries.items():
            if years == '2002-2003':
                query = query.replace('("electric vehicle" OR', '("electric car" OR "electric cars" OR "hybrid vehicles" OR "hybrid vehicle" OR "fuel cell vehicle" OR "electric vehicle" OR')
                if stage == 'systems':
                    query = query[:-1] + ' OR battery OR controller OR propulsion OR drive)'
            path = cache / f"{stage}-{years.replace('|','_')}.json.gz"
            if path.exists():
                continue
            url = 'https://api.openalex.org/works?' + urllib.parse.urlencode({
                'filter': f'title.search:{query},authorships.institutions.country_code:CN,publication_year:{years},type:article,is_retracted:false',
                'per_page': 100 if years != '2026' else 10,
                'select': 'id,doi,title,publication_date,authorships,language,is_retracted,type'})
            for attempt in range(3):
                try:
                    time.sleep(1.2)
                    with urllib.request.urlopen(urllib.request.Request(url,headers={'Accept-Encoding':'gzip'}),timeout=30) as r:
                        raw = r.read()
                    data = json.loads(gzip.decompress(raw) if raw.startswith(b'\x1f\x8b') else raw)
                    batch = dict(url=url, retrieved=datetime.now(timezone.utc).isoformat(),
                                 count=data['meta']['count'],results=data['results'])
                    path.write_bytes(gzip.compress(json.dumps(batch,ensure_ascii=False).encode()))
                    print(path.name,batch['count'],flush=True)
                    break
                except urllib.error.HTTPError as error:
                    print(error.headers.get('Retry-After'),error.read()[:400])
                    if (error.code < 500 and error.code != 429) or attempt == 2:
                        raise
                except OSError:
                    if attempt == 2:
                        raise
                time.sleep(2**attempt)

def build():
    original = json.loads((root/'science.json').read_text(encoding='utf8'))
    stages = json.loads((base/'demo-listed-3000-v1/taxonomy.json').read_text(encoding='utf8'))['stages']
    known = {p['id'] for p in original['papers']}
    known_doi = {p['doi'].lower() for p in original['papers'] if p['doi']}
    existing = {i['id'] for i in original['institutions']}
    papers, orgs, sources, aliases = {}, {}, {}, {}
    for path in sorted(cache.glob('*.json.gz')):
        batch = json.loads(gzip.decompress(path.read_bytes()))
        stage = stages[path.name.split('-')[0]]
        sources[path.name] = {k:batch[k] for k in ('url','retrieved','count')}
        for w in batch['results']:
            year = int(w['publication_date'][:4])
            doi = (w['doi'] or '').lower()
            if w['id'] in known or doi in known_doi or w['is_retracted'] or w['type']!='article':
                continue
            if not (2002 <= year <= 2014 or year == 2026) or not w['title']:
                continue
            affiliations = [i for a in w['authorships'] for i in a['institutions'] if i.get('id')]
            if not any(i.get('country_code')=='CN' for i in affiliations):
                continue
            pid = aliases.setdefault(doi or w['id'],w['id'])
            paper = papers.setdefault(pid,dict(id=pid,doi=w['doi'],title=w['title'],
                date=w['publication_date'],language=w['language'],institutions=set(),stages=set(),sources=set()))
            paper['stages'].add(stage)
            paper['sources'].add(path.name)
            for i in affiliations:
                orgs[i['id']] = {k:i.get(k) for k in ['id','display_name','ror','country_code','type']}
                paper['institutions'].add(i['id'])

    # Deterministic sampling within each year. Keep every affiliation on selected papers.
    selected, added, counts = [], set(), Counter()
    for p in sorted(papers.values(),key=lambda p:sha256(p['id'].encode()).digest()):
        year = p['date'][:4]
        new = p['institutions'] - existing - added
        if counts[year]>=10 or len(selected)+1+len(added)+len(new)>300:
            continue
        for key in ('institutions','stages','sources'):
            p[key] = sorted(p[key])
        added.update(new)
        counts[year]+=1
        selected.append(p)
    combined = original['papers'] + selected
    ids = [p['id'] for p in combined]
    dois = [p['doi'].lower() for p in combined if p['doi']]
    if len(set(ids)) != len(ids) or len(set(dois)) != len(dois):
        raise ValueError('Duplicate OpenAlex ID or DOI in the merged sample')
    if {int(p['date'][:4]) for p in combined} != set(range(2002,2027)):
        raise ValueError('Incomplete year coverage, check the cached batches')
    if any(not p['institutions'] or set(p['institutions']) - existing - added for p in combined):
        raise ValueError('Missing institution in the merged sample')
    result = dict(papers=selected,institutions=[orgs[k] for k in sorted(added)],sources=sources)
    (root/'paper-extension.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
    print(len(selected),len(added),sum(len(p['institutions']) for p in selected),sorted(counts.items()))

if __name__ == '__main__':
    download()
    build()
