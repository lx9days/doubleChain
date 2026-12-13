const {test} = require('node:test');
const assert = require('node:assert/strict');
const {prepare,scope} = require('./science-companies.js');

function build(sample) {
  const companies = new Map(sample.companies.map(c=>[c.name,{name:c.name}]));
  const patents = new Map(sample.patents.map(p=>[p.application_number,{id:p.application_number,participants:[]}]));
  const pairs = prepare(sample,patents,name=>companies.get(name));
  return {companies,patents,pairs};
}

test('one link per pair, restricted to visible source patents without changing applicants',()=>{
  const relation = {source_company_id:'a',target_company_id:'b',relation:'subsidiary_of',
    evidence:[{patent_id:1,source_record_id:'original'}]};
  const {companies,patents,pairs} = build({
    companies:[{company_id:'a',name:'子公司'},{company_id:'b',name:'上市公司',stock_code:'001234'}],
    patents:[{patent_id:'1',application_number:'CN1'},{patent_id:'2',application_number:'CN2'}],
    company_relations:[relation,{...relation,evidence:[{patent_id:'2',source_record_id:'second'}]},
      {...relation,relation:'associate_of'},{...relation,relation:'joint_venture_of'},
      {...relation,source_company_id:'b'}]
  });
  assert.equal(pairs.length,1);
  assert.equal(pairs[0].evidence.length,2);
  const work = patents.get('CN2');
  assert.deepEqual(work.participants,[]);
  assert.match(work.companySearch,/上市公司 001234/);
  const view = scope(pairs,[work]);
  assert.equal(view.links[0].child,companies.get('子公司'));
  assert.equal(view.links[0].parent,companies.get('上市公司'));
  assert.deepEqual(view.links[0].evidence,[{patent:work,source:'second'}]);
  assert.equal(view.byCompany.size,2);
  assert.equal(scope(pairs,[]).links.length,0);
  assert.equal(scope([], [work]).byCompany.size,0);
});

test('the 3000-patent sample preserves all 619 subsidiary links and source records',()=>{
  const sample = require('../../data-derived/nev/demo-listed-3000-v1/demo-data.json');
  const {patents,pairs} = build(sample);
  const {links} = scope(pairs,patents.values());
  assert.equal(links.length,619);
  assert.equal(links.reduce((n,l)=>n+l.evidence.length,0),2151);
  assert.ok(links.some(l=>l.parent.name==='比亚迪股份有限公司' && l.child.name==='深圳市比亚迪锂电池有限公司'));
});
