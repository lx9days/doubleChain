const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname,'science.js'),'utf8');
const commonLinks = vm.runInNewContext(source.slice(source.indexOf('function commonLinks('),
  source.indexOf('function draw('))+';commonLinks');

test('a seed patent reveals its applicants, then only shared paths survive',()=>{
  const school={works:[]}, firm={works:[]}, other={works:[]};
  function work(...participants){
    const w={participants};
    participants.forEach(a=>a.works.push(w));
    return w;
  }
  const first=work(school,firm);
  const second=work(school,firm,other);
  const unrelated=work(firm);
  work(school);
  const seed=commonLinks([school,first]);
  assert.deepEqual([...seed.actors],[school,firm]);
  assert.deepEqual([...seed.works],[first]);
  const both=commonLinks([school,first,firm]);
  assert.deepEqual([...both.works],[first,second]);
  assert.equal(both.actors.has(other),false);
  assert.equal(commonLinks([school,unrelated]).count,0);
  assert.deepEqual([...commonLinks([first,second]).actors],[school,firm]);
});
