const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function setup(limit = 100) {
  class Button extends EventTarget {
    contains(node) { return node === this; }
  }
  const window = new EventTarget(), undoButton = new Button(), redoButton = new Button();
  const tasks = new Map();
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'science-history.js'),'utf8'), {
    window,
    setTimeout(fn,delay) { tasks.set(fn,delay); return fn; },
    clearTimeout(fn) { tasks.delete(fn); }
  });
  const state = {value:0};
  const history = window.ScienceHistory.create({
    capture:()=>state, restore:s=>Object.assign(state,s), undoButton, redoButton, limit
  });
  function send(type, props={}) {
    return window.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),props));
  }
  function tick(delay=0) {
    assert.equal(tasks.size,1);
    const [[fn,ms]] = tasks;
    assert.equal(ms,delay);
    fn();
  }
  return {window,state,history,undoButton,redoButton,send,tick};
}

test('unchanged events preserve redo, new edits branch, stack is bounded',()=>{
  const {state,history,undoButton,redoButton,send,tick} = setup(2);
  assert.ok(undoButton.disabled && redoButton.disabled);
  for (let i=1;i<=3;i++) {
    send('click');
    state.value=i;
    tick();
  }
  undoButton.dispatchEvent(new Event('click'));
  assert.equal(state.value,2);
  history.undo();
  assert.equal(state.value,1);
  assert.ok(undoButton.disabled && !redoButton.disabled);
  send('click');
  tick();
  redoButton.dispatchEvent(new Event('click'));
  assert.equal(state.value,2);
  state.value=5;
  history.flush();
  assert.ok(redoButton.disabled);
  assert.equal(history.redo(),false);
  history.reset();
  assert.ok(undoButton.disabled && redoButton.disabled);
});

test('navigation preserves redo and the current viewport through layout changes',()=>{
  const {window,history,undoButton,redoButton,send,tick} = setup();
  history.destroy();
  const source = fs.readFileSync(path.join(__dirname,'science.js'),'utf8');
  const controls = {undo:undoButton,redo:redoButton,subsidiaries:{id:'subsidiaries',type:'checkbox',checked:true}};
  const parent = {kind:'company',id:'listed'}, child = {kind:'company',id:'subsidiary'};
  const totals = [];
  const app = {
    companyPairs:[{parent,child}], showCompanies:()=>controls.subsidiaries.checked,
    chooseDataset(){totals.push(controls.subsidiaries.checked);},
    ScienceHistory:window.ScienceHistory, byId:id=>controls[id] ??= {id,value:''},
    allRecords:[], primary:'timeline', commonOnly:false, selectedNodes:new Set(), stages:new Set(), regions:new Set(),
    selected:null, transform:{k:1}, zoom:{}, layout(){app.transform={k:1};},
    overlay:{call(_,view){app.transform=view;}}
  };
  vm.runInNewContext(source.slice(source.indexOf('function enableHistory('),
    source.indexOf('async function start('))+';enableHistory()',app);
  send('click');
  app.stages.add('A');
  app.commonOnly=true;
  tick();
  const view = {x:20,y:40,k:3};
  send('wheel');
  app.transform=view;
  undoButton.dispatchEvent(new Event('click'));
  assert.equal(app.stages.size,0);
  assert.equal(app.commonOnly,false);
  assert.equal(app.transform,view);
  send('pointerdown',{pointerId:1});
  app.transform={x:30,y:40,k:3};
  send('pointerup',{pointerId:1});
  tick();
  assert.ok(undoButton.disabled && !redoButton.disabled);
  redoButton.dispatchEvent(new Event('click'));
  assert.ok(app.stages.has('A'));
  assert.equal(app.commonOnly,true);
  assert.equal(app.transform.x,30);
  app.selectedNodes.add(parent);
  send('click');
  tick();
  controls.subsidiaries.checked=false;
  app.selectedNodes.clear();
  send('change');
  tick();
  undoButton.dispatchEvent(new Event('click'));
  assert.ok(app.selectedNodes.has(parent));
  redoButton.dispatchEvent(new Event('click'));
  assert.equal(app.selectedNodes.size,0);
  assert.deepEqual(totals,[true,false]);
});

test('typing coalesces and editable targets keep native shortcuts',()=>{
  const {window,state,history,send,tick} = setup();
  window.matches=()=>true;
  window.closest=()=>window;
  state.value=1;
  send('input');
  state.value=2;
  send('input');
  tick(350);
  const undo = {key:'z',ctrlKey:true};
  assert.ok(send('keydown',undo));
  assert.equal(state.value,2);
  window.closest=()=>null;
  assert.equal(send('keydown',undo),false);
  assert.equal(state.value,0);
  send('keydown',{metaKey:true,key:'Z',shiftKey:true});
  assert.equal(state.value,2);
  send('keydown',undo);
  send('keydown',{key:'y',ctrlKey:true});
  assert.equal(state.value,2);
  history.destroy();
  assert.ok(send('keydown',undo));
});

test('keyboard selection and double-click clearing each commit',()=>{
  const {window,state,history,send,tick} = setup();
  window.closest=selector=>selector==='.industry-bar' ? window : null;
  send('keydown',{key:'Enter'});
  state.value=1;
  tick();
  send('dblclick');
  state.value=0;
  tick();
  history.undo();
  assert.equal(state.value,1);
  history.undo();
  assert.equal(state.value,0);
});
