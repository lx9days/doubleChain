const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const d3 = require('./d3.min.js');

// Exercise the bundled compiler and dispatcher without installing a browser DOM.
const source = name => fs.readFileSync(path.join(__dirname,name),'utf8');
const moduleUrl = code => 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
class Surface extends EventTarget {
  style = {setProperty(name,value){this[name]=value;}};
  clientLeft = 0;
  clientTop = 0;
  getBoundingClientRect() { return {left:0,top:0,right:500,bottom:300}; }
  hasPointerCapture() { return false; }
  setPointerCapture() {}
  async send(type,props={}) {
    const event = Object.assign(new MouseEvent(type,{cancelable:true}),{
      clientX:100,clientY:50,button:0,buttons:0,isPrimary:true,pointerId:1,detail:1,...props
    });
    this.dispatchEvent(event);
    await new Promise(resolve=>setImmediate(resolve));
  }
}

test('Libra+ compiles the chart rules and dispatches to the live Green picker',async()=>{
  global.window={};
  global.Node=Surface;
  global.document={documentElement:{dataset:{}}};
  global.MouseEvent=class extends Event {};
  global.requestAnimationFrame=()=>0;
  const adapter=source('science-libra.js').replace('./libra.bundle.js',moduleUrl(source('libra.bundle.js')));
  const {mount}=await import(moduleUrl(adapter));
  const chart=new Surface(), industry=new Surface(), map=new Surface(), mini=new Surface();
  const calls=[];
  let lens=true, node='A';
  const zoom=d3.zoom().extent([[0,0],[500,300]]).scaleExtent([1,48]);
  mount({
    d3,overlay:d3.select(chart),mapSvg:d3.select(map),mini:d3.select(mini),industry,
    zoom,mapZoom:zoom,pick:e=>e.clientX===100 ? node : null,
    select:(hit,multi)=>calls.push(multi ? [hit,multi] : hit),clearHover:()=>calls.push('clear'),
    lensEnabled:()=>lens,showLens:()=>calls.push('lens'),hoverNode:(_,hit)=>calls.push('hover '+hit),
    navigateMini:()=>calls.push('mini'),region:(id,multi)=>calls.push([id,multi]),
    stage:(id,multi)=>calls.push([id,multi])
  });
  await chart.send('pointermove');
  assert.equal(chart.style.cursor,'pointer');
  await chart.send('pointerleave',{clientX:505});
  lens=false;
  await chart.send('pointermove');
  await chart.send('click');
  node='B';
  await chart.send('click',{ctrlKey:true});
  await chart.send('click',{clientX:10});
  await mini.send('click');
  assert.deepEqual(calls.splice(0),['lens','clear','hover A','A',['B',true],null,'mini']);
  industry.closest=()=>industry;
  d3.select(industry).datum({row:{id:'stage'}});
  await industry.send('click',{ctrlKey:true});
  map.closest=()=>({dataset:{region:'CN'}});
  await map.send('click',{ctrlKey:false});
  assert.deepEqual(calls.splice(0),[['stage',true],['CN',false]]);
  await chart.send('pointerdown',{buttons:1});
  await chart.send('pointermove',{clientX:125,buttons:1});
  await chart.send('pointerup',{clientX:125});
  await chart.send('click',{clientX:125});
  assert.equal(d3.zoomTransform(chart).x,25);
  assert.deepEqual(calls.splice(0),['clear']);
  await chart.send('wheel',{deltaY:-500,deltaMode:0});
  assert.equal(d3.zoomTransform(chart).k,2);
  assert.equal(d3.zoomTransform(map).k,1);
});
