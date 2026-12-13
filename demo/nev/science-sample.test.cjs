const {test} = require('node:test');
const assert = require('node:assert/strict');
const {select} = require('./science-sample.js');

function works(kind,count) {
  return Array.from({length:count},(_,i)=>({
    kind,id:kind+i,date:(i===0 ? '2002' : i%2 ? '2024' : '2025')+'-01-01',
    authors:[],bridges:[]
  }));
}

test('demo samples patents and papers separately, covering years and retaining original references',()=>{
  const records = [...works('patent',30),...works('paper',17)];
  const demo = select(Object.freeze(records));
  for (const [kind,count] of [['patent',10],['paper',6]]) {
    const rows = demo.filter(row=>row.kind===kind);
    assert.equal(rows.length,count);
    assert.deepEqual(new Set(rows.map(row=>row.date.slice(0,4))),new Set(['2002','2024','2025']));
  }
  assert.deepEqual(records.filter(row=>demo.includes(row)),demo);
  assert.deepEqual(select([...records].reverse()).reverse(),demo);
});

test('all bridge endpoints and available papers survive even above the one-third quota',()=>{
  const patents = works('patent',6);
  const papers = works('paper',6);
  patents[1].bridges = [{id:'a'},{id:'b'}];
  patents[2].bridges = [{id:'c'}];
  patents[4].bridges = [{id:'a'},{id:'no-paper'}];
  papers[0].authors = [{id:'a'}];
  papers[2].authors = [{id:'b'}];
  papers[5].authors = [{id:'c'}];
  const records = [...patents,...papers];
  assert.deepEqual(select(records),[patents[1],patents[2],patents[4],papers[0],papers[2],papers[5]]);
  assert.deepEqual(select([]),[]);
});
