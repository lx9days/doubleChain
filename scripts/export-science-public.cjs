// Run manually after review of the sample. CI only reads the reviewed snapshot.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const base = path.resolve(__dirname,'../data-derived/nev');
const read = name => JSON.parse(fs.readFileSync(path.join(base,name+'.json'),'utf8'));
const select = (obj,keys) => Object.fromEntries(keys.map(key=>[key,obj[key]]));
const sample = read('demo-listed-3000-v1/demo-data');
const science = read('science-v1/science');
const supplement = read('science-v1/paper-extension');
const extra = read('science-v1/patent-extra');
const bridge = read('science-v1/bridge');
const paper = p => select(p,['id','doi','title','date','institutions','stages']);
const org = i => select(i,['id','display_name','country_code','type']);
const candidate_links = science.candidate_links.map(l=>select(l,['name','institution_id','application_id']));
const linked = new Set(candidate_links.map(l=>l.application_id));
const joint_patents = science.joint_patents.filter(p=>linked.has(p.申请号))
  .map(p=>select(p,['申请号','申请日','专利名称','申请人','IPC主分类号','来源记录']));
const originals = sample.patents.map(p=>p.application_number);
const patents = extra.patents.map(p=>select(p,['id','date','name','ipc','applicants','companies','sources','regions','stages']));
const ids = new Set([...originals,...joint_patents.map(p=>p.申请号),...patents.map(p=>p.id)]);
assert.deepEqual([originals.length,linked.size,joint_patents.length,patents.length,ids.size],[3000,261,261,159,3420]);
const projected = Object.fromEntries([...originals,...linked].map(id=>[
  id,select(bridge[id],linked.has(id) ? ['regions','companies','stages'] : ['regions'])
]));
const out = path.join(base,'science-public');
fs.mkdirSync(out,{recursive:true});
function save(name,data) {
  fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(data)+'\n');
}
save('science',{papers:science.papers.map(paper),institutions:science.institutions.map(org),joint_patents,candidate_links});
save('paper-extension',{papers:supplement.papers.map(paper),institutions:supplement.institutions.map(org)});
save('patent-extra',{originals:select(extra.originals,originals),patents});
save('bridge',projected);
