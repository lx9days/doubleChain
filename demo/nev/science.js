'use strict';

const byId = id => document.getElementById(id);
const useLibra = new URLSearchParams(location.search).get('interaction') !== 'classic';
const plot = byId('graph-wrap');
const overlay = d3.select('#overlay');
const detail = byId('detail');
const tip = byId('tip');
const time = d3.scaleUtc();
const colors = {company:[18,133,118],patent:[207,124,32],paper:[70,108,189],institution:[131,79,162]};
const names = {company:'企业',patent:'专利',paper:'论文',institution:'机构'};
let records, renderer, nodes, edges, index, selected;
let graphTotal, allRecords, demoRecords;
let companyPairs, family;
const showCompanies = () => byId('subsidiaries').checked;
const selectedNodes = new Set();
let commonOnly = false;
const graphSize = (n,e) => n.toLocaleString('zh-CN')+' 个节点 · '+e.toLocaleString('zh-CN')+' 条边';
let width, height, transform = d3.zoomIdentity;

function prepare(data,sample,bridge,extra,assignments) {
  const institutions = new Map(data.institutions.map(row => [row.id, {
    id:row.id, name:row.display_name, country:row.country_code, type:row.type,
    kind:'institution', candidates:new Set()
  }]));
  const candidates = new Map();
  for (const link of data.candidate_links) {
    const institution = institutions.get(link.institution_id);
    institution.alias = link.name;
    institution.candidates.add(link.application_id);
    if (!candidates.has(link.application_id)) candidates.set(link.application_id,new Set());
    candidates.get(link.application_id).add(institution);
  }
  const papers = data.papers.map(row => ({
    ...row, name:row.title, kind:'paper', authors:row.institutions.map(id=>institutions.get(id)), bridges:[]
  }));
  const companies = new Map();
  const byCompany = new Map(sample.companies.map(c=>[c.company_id,c]));
  function companyNode(name) {
    if (!companies.has(name)) companies.set(name,{kind:'company',name,id:'company:'+name});
    return companies.get(name);
  }
  function enterprise(name,number) {
    const item = companyNode(name);
    const regions = bridge[number].regions;
    if (regions.length && regions.every(r=>r.split(',').every(v=>v.trim()==='中国'))) item.country='CN';
    return item;
  }
  const stageNames = new Map(NEV.stages);
  const byStage = d3.group(sample.patent_stage,e=>e.patent_id);
  const byApplicant = d3.group(sample.patent_company,e=>e.patent_id);
  const patents = new Map();
  for (const p of sample.patents) {
    const id = p.application_number;
    const evidence = new Map();
    for (const edge of byApplicant.get(p.patent_id) || []) {
      const company = enterprise(byCompany.get(edge.company_id).name,id);
      if (!evidence.has(company)) evidence.set(company,[]);
      evidence.get(company).push(edge.source);
    }
    patents.set(id,{id,kind:'patent',name:p.title,date:p.application_date,authors:[...evidence.keys()],
      stages:(byStage.get(p.patent_id)||[]).map(e=>stageNames.get(e.stage_id)),evidence,
      sources:[p.date_source],bridges:[],ipc:p.ipc,applicants:extra.originals[id]});
  }
  for (const row of data.joint_patents) {
    const id = row.申请号;
    if (!candidates.has(id)) continue;
    const info = bridge[id];
    const patent = patents.get(id) || {id,kind:'patent',name:row.专利名称,date:row.申请日,
      stages:info.stages.map(key=>stageNames.get(key)||'待分类'),evidence:new Map(),sources:[],ipc:row.IPC主分类号};
    for (const [name,sources] of Object.entries(info.companies)) {
      const company = enterprise(name,id);
      patent.evidence.set(company,[...new Set([...(patent.evidence.get(company)||[]),...sources])]);
    }
    patent.authors = [...patent.evidence.keys()];
    patent.bridges = [...candidates.get(id)];
    patent.applicants = row.申请人;
    patent.sources = [...new Set([...patent.sources,...row.来源记录])];
    patents.set(id,patent);
  }
  for (const row of extra.patents) {
    if (patents.has(row.id)) throw new Error('增量申请号重复 '+row.id);
    bridge[row.id] = row;
    const evidence = new Map(Object.entries(row.companies).map(([name,sources]) =>
      [enterprise(name,row.id),sources]));
    patents.set(row.id,{...row,kind:'patent',authors:[...evidence.keys()],evidence,bridges:[],
      stages:row.stages.map(key=>stageNames.get(key)||'待分类')});
  }
  if (assignments) {
    for (const [number,patent] of patents) {
      const code = assignments[number];
      if (code !== 'outside' && !stageNames.has(code)) throw Error('缺少环节分类 '+number);
      patent.stages = [stageNames.get(code) || '待分类'];
      if (code === 'outside') patent.scopeNote = '疑似非汽车应用，待复核';
    }
  }
  companyPairs = ScienceCompanies.prepare(sample,patents,companyNode);
  records = [...papers,...patents.values()];
  for (const row of records) {
    row.timestamp = Date.parse(row.date);
    row.participants = [...row.authors,...row.bridges];
    row.linked = row.bridges.length>0 || row.authors.some(i=>i.candidates?.size);
    row.search = [row.name,row.doi,row.id,row.applicants,...row.participants.flatMap(i=>[i.name,i.alias,i.id])].join(' ').toLowerCase();
  }
  records.sort((a,b)=>a.timestamp-b.timestamp);
  allRecords = records;
  demoRecords = ScienceSample.select(allRecords);
  chooseDataset();
}

function updateTotals() {
  for (const option of byId('dataset').options) {
    const rows = option.value==='full' ? allRecords : demoRecords;
    const participants = rows.flatMap(work=>work.participants);
    const {links,byCompany} = ScienceCompanies.scope(showCompanies() ? companyPairs : [],rows);
    const count = rows.length+new Set([...participants,...byCompany.keys()]).size;
    option.textContent = (option.value==='full' ? '全量' : '演示')+' · '+count.toLocaleString('zh-CN')+' 节点';
    if (option.selected) graphTotal = graphSize(count,participants.length+links.length);
  }
}

function chooseDataset() {
  records = byId('dataset').value==='full' ? allRecords : demoRecords;
  const years = byId('year');
  const year = years.value;
  years.options.length = 1;
  updateTotals();
  for (const year of new Set(records.map(p=>p.date.slice(0,4)))) years.add(new Option(year,year));
  years.value = year;
  if (years.selectedIndex<0) years.selectedIndex=0;
}

let runningLayout;
let lastLayoutKey;
const layoutStatus = byId('layout-status');

function applyPositions(positions,worldWidth,worldHeight) {
  nodes.forEach((node,i)=>{
    node.radius = node.baseRadius*Math.min(width/worldWidth,height/worldHeight);
    node.position = [positions[2*i]*width/worldWidth,height/2+positions[2*i+1]*height/worldHeight];
  });
  index = d3.quadtree(nodes,n=>n.position[0],n=>n.position[1]);
  lens.selectAll('*').remove();
  tip.hidden = true;
  updateMini();
}

function solveLayout(keep) {
  const engine = byId('engine').value;
  // Allow dense samples enough collision space, then fit to the shared time scale.
  const worldWidth = Math.max(width,600,Math.sqrt(nodes.length)*20);
  const worldHeight = Math.max(height,320,Math.sqrt(nodes.length)*5.6);
  const key = JSON.stringify([engine,width,height,time.domain(),showCompanies(),nodes.map(n=>n.id)]);
  const same = key === lastLayoutKey;
  if (same) {
    refreshSelection(keep);
    return;
  }
  runningLayout?.terminate();
  runningLayout = null;
  lastLayoutKey = key;
  const initial = new Float32Array(nodes.length*2);
  const ids = new Map();
  const particles = nodes.map((node,i)=>{
    ids.set(node,i);
    const work = !!node.date;
    const side = node.kind==='company' || node.kind==='patent' ? -1 : 1;
    const anchor = time(node.timestamp)*worldWidth/width;
    const jitter = i*0.61803398875%1;
    const inset = side>0 ? 23 : 8;
    const y = side*(work ? inset+jitter*(worldHeight*0.20-inset) : worldHeight*(0.28+jitter*0.13));
    initial[i*2] = anchor;
    initial[i*2+1] = y;
    return {x:anchor,y,anchor,side,work,radius:node.baseRadius,
      degree:Math.max(1,work ? node.participants.length : node.works.length+(family.byCompany.get(node)?.length || 0))};
  });
  applyPositions(initial,worldWidth,worldHeight);
  refreshSelection(keep);
  overlay.call(zoom.transform,d3.zoomIdentity);
  if (!nodes.length) {
    layoutStatus.textContent = '无匹配数据';
    return;
  }
  const links = edges.map(e=>({
    source:ids.get(e.work ?? e.child),target:ids.get(e.actor ?? e.parent),cross:!!e.cross
  }));
  layoutStatus.textContent = '布局计算中…';
  const worker = new Worker('science-layout.js');
  runningLayout = worker;
  worker.onmessage = ({data})=>{
    if (runningLayout!==worker) return;
    worker.terminate();
    runningLayout = null;
    applyPositions(data.positions,worldWidth,worldHeight);
    draw();
    layoutStatus.textContent = '布局计算 '+Math.round(data.elapsed)+' ms';
  };
  worker.onerror = () => {
    if (runningLayout!==worker) return;
    worker.terminate();
    runningLayout = null;
    lastLayoutKey = null;
    layoutStatus.textContent = '布局失败，显示初始位置';
  };
  worker.postMessage({nodes:particles,links,engine,width:worldWidth,height:worldHeight});
}

const stages = new Set();
const regions = new Set();
// Keep country-level evidence separate from mapped province-level counts.
const provinceNames = new Set();
function locateParticipants(china,sample,works,institutionProvinces) {
  for (const {properties} of china.features) {
    if (properties.name) provinceNames.add(properties.name);
  }
  const addresses = new Map();
  for (const company of sample.companies) {
    if (!addresses.has(company.name)) addresses.set(company.name,new Set());
    const provinces = addresses.get(company.name);
    for (const raw of [company.address,...(company.address_variants || [])]) {
      if (!raw) continue;
      const address = raw.replace(/^\s*(?:\d{6}\s*)?/,'');
      provinces.add([...provinceNames].find(name=>address.startsWith(name)));
    }
  }
  const codes = new Map([['HK','香港特别行政区'],['MO','澳门特别行政区'],['TW','台湾省'],['CN','中国（省份未知）']]);
  for (const item of new Set(works.flatMap(row=>row.participants))) {
    if (item.kind==='company') {
      const provinces = addresses.get(item.name);
      item.region = (provinces?.size===1 && [...provinces][0]) || '企业地址未定位';
    } else if (item.country==='CN' && provinceNames.has(institutionProvinces[item.id])) {
      item.region = institutionProvinces[item.id];
    } else {
      item.region = codes.get(item.country) || (item.country ? '国外机构' : '机构地区未知');
    }
  }
}
const mapSvg = d3.select('#map');
const mapLayer = mapSvg.select('g');
const lens = d3.select('#excentric-lens');
const mini = d3.select('#minimap');
const mapZoom = d3.zoom().scaleExtent([1,24]).on('zoom',event => mapLayer.attr('transform',event.transform));
let highlighted, matched, primary = '时间线';

function toggle(group,key,multi) {
  const remove = group.has(key) && (multi || group.size === 1);
  if (!multi) group.clear();
  if (remove) group.delete(key);
  else if (key) group.add(key);
  layout();
}

let promote;
function setupViews(china) {
  const panels = [...document.querySelectorAll('[data-view]')];
  const menu = document.querySelector('.primary-modes');
  promote = mode => {
    primary = mode;
    for (const panel of panels) {
      const active = panel.dataset.view === mode;
      panel.classList.toggle('primary-view',active);
      panel.classList.toggle('secondary-view',!active);
      document.querySelector(active ? '.main-slot' : '.side-slot').append(panel);
      const button = panel.querySelector('.promote-view');
      button.disabled = active;
      button.textContent = active ? '当前主视图' : '设为主视图';
    }
    for (const button of menu.children) {
      const active = button.value === mode;
      button.classList.toggle('selected',active);
      button.setAttribute('aria-pressed',active);
    }
    layout(selected);
  };
  for (const panel of panels) {
    const button = textElement('button','设为主视图',panel.querySelector('.heading'));
    button.className = 'promote-view';
    button.onclick = () => promote(panel.dataset.view);
  }
  for (const mode of ['产业链','时间线','地域地图']) {
    const button = textElement('button',mode+'主视图',menu);
    button.value = mode;
    button.onclick = () => promote(mode);
  }
  const projection = d3.geoIdentity().reflectY(true).fitExtent([[6,6],[588,454]],china);
  mapLayer.selectAll('path').data(china.features).join('path')
    .attr('d',d3.geoPath(projection)).attr('stroke','white').attr('stroke-width',0.7)
    .attr('vector-effect','non-scaling-stroke');
  enableNavigation(mapSvg,mapZoom);
  byId('map-fit').onclick = () => mapSvg.call(mapZoom.transform,d3.zoomIdentity);
  byId('clear-region').onclick = () => toggle(regions,'');
  for (const [id,group] of [['map',regions],['industry-overview',stages]]) {
    byId(id).ondblclick = event => {if (event.target === byId(id)) toggle(group,'');};
  }
  for (const id of ['retain-region','retain-stage']) byId(id).onchange = () => layout();
  promote(primary);
}

function companions(base,stageMatch,regionMatch) {
  const industryBase = base.filter(regionMatch);
  const rows = NEV.stages.map(([,name]) => {
    const hits = industryBase.filter(p=>p.stages.includes(name));
    const papers = hits.filter(p=>p.kind==='paper');
    const patents = hits.filter(p=>p.kind==='patent');
    return {id:name,name,paper:papers.length,patent:patents.length,
      institution:new Set(papers.flatMap(p=>p.authors)).size,
      company:new Set(patents.flatMap(p=>p.authors)).size};
  });
  const series = Object.keys(colors).map(key=>({key,name:names[key],color:'rgb('+colors[key].join(',')+')'}));
  drawStageBars(rows,series,[...stages].join('|'),(id,multi)=>toggle(stages,id,multi),useLibra);
  const active = new Set(base.filter(stageMatch).flatMap(p=>p.participants));
  const groups = d3.group(active,i=>i.region);
  const mode = byId('map-mode').value;
  const counts = d3.rollup([...active].filter(i=>!mode || i.kind===mode),group=>group.length,i=>i.region);
  const scale = d3.scaleSequentialSqrt(d3.interpolateBlues).domain([0,d3.max(provinceNames,name=>counts.get(name))||1]);
  const label = code => {
    const group = groups.get(code)||[];
    const companies = group.filter(i=>i.kind==='company').length;
    return code+' · 企业 '+companies+' / 机构 '+(group.length-companies);
  };
  mapLayer.selectAll('path').each(function(feature) {
    const code = feature.properties.name;
    const shape = d3.select(this);
    shape.attr('fill',regions.has(code) ? '#d88a31' : counts.has(code) ? scale(counts.get(code)) : '#e5edf1')
      .style('cursor',counts.has(code) ? 'pointer' : null)
      .attr('data-region',counts.has(code) ? code : null)
      .on('click',!useLibra && counts.has(code) ? event=>toggle(regions,code,event.ctrlKey) : null);
    shape.selectAll('title').data(code ? [code] : []).join('title').text(label);
  });
  const codes = [...new Set([...regions,...counts.keys()])].sort((a,b)=>
    Number(provinceNames.has(b))-Number(provinceNames.has(a)) || (counts.get(b)||0)-(counts.get(a)||0));
  d3.select('#regions').selectAll('button').data(codes,code=>code).join('button')
    .attr('aria-pressed',code=>regions.has(code)).text(label)
    .on('click',(event,code)=>toggle(regions,code,event.ctrlKey));
}

function updateMini() {
  const sx = 280/width, sy = 100/height;
  mini.selectAll('path').data(Object.values(colors)).join('path')
    .attr('stroke',color=>'rgb('+color.join(',')+')').attr('opacity',0.55)
    .attr('d',color=>nodes.filter(n=>n.color===color).map(n=>'M'+(n.position[0]*sx).toFixed(1)+','+(n.position[1]*sy).toFixed(1)+'h1').join(''));
  mini.selectAll('rect').data([0]).join('rect').attr('stroke','#168a7e').attr('fill','#168a7e14');
}

function showLens(event) {
  const [mx,my] = d3.pointer(event,overlay.node());
  const [x,y] = transform.invert([mx,my]);
  const radius = Number(byId('radius').value);
  const range = radius/transform.k;
  const hits = [];
  index.visit((cell,left,top,right,bottom)=>{
    if (left>x+range || right<x-range || top>y+range || bottom<y-range) return true;
    if (!cell.length) {
      for (let leaf=cell;leaf;leaf=leaf.next) {
        const n = leaf.data;
        if (!event.ctrlKey && n.dim) continue;
        const distance = Math.hypot(n.position[0]-x,n.position[1]-y);
        if (distance<=range) hits.push({n,distance,point:transform.apply(n.position)});
      }
    }
    return false;
  });
  const right = mx<width/2;
  const anchor = mx+(right ? 1 : -1)*(radius+12);
  const limit = Math.max(5,Math.floor(((right ? width-anchor : anchor)-12)/8));
  const shown = hits.sort((a,b)=>a.distance-b.distance).slice(0,Math.min(12,Math.floor((height-32)/20)));
  shown.sort((a,b)=>a.point[1]-b.point[1]);
  const start = Math.max(22,Math.min(height-20*shown.length,my-shown.length*10));
  lens.selectAll('*').remove();
  lens.append('circle').attr('cx',mx).attr('cy',my).attr('r',radius).attr('fill','#218f8609').attr('stroke','#218f86');
  lens.append('text').attr('x',Math.min(width-100,mx)).attr('y',Math.max(14,my-radius-5)).text(shown.length+' / '+hits.length+' 个节点');
  shown.forEach(({n,point},i)=>{
    const row = start+i*20;
    const name = names[n.kind]+' · '+(n.alias || n.name);
    lens.append('line').attr('x1',point[0]).attr('y1',point[1]).attr('x2',anchor).attr('y2',row).attr('stroke','rgb('+n.color.join(',')+')');
    lens.append('text').attr('x',anchor).attr('y',row+4).attr('text-anchor',right?'start':'end')
      .attr('stroke','white').attr('stroke-width',4).attr('paint-order','stroke').text(name.length>limit?name.slice(0,limit)+'…':name);
  });
}

function layout(keep = null) {
  width = plot.clientWidth;
  height = plot.clientHeight;
  time.range([30,width-30]);
  const query = byId('query').value.trim().toLowerCase();
  const year = byId('year').value;

  const linked = byId('linked').checked;
  const scope = byId('scope').value;
  const includeCompanies = showCompanies();
  const base = records.filter(p => (p.search.includes(query) || (includeCompanies && p.companySearch?.includes(query))) && p.date.startsWith(year)
    && (!scope || scope===p.kind) && (!linked || p.linked));
  const stageMatch = p => !stages.size || p.stages.some(s=>stages.has(s));
  const regionMatch = p => !regions.size || p.participants.some(i=>regions.has(i.region));
  const visible = base.filter(p=>(byId('retain-stage').checked || stageMatch(p))
    && (byId('retain-region').checked || regionMatch(p)));
  matched = visible.filter(p=>stageMatch(p) && regionMatch(p));
  highlighted = new Set([...matched,...matched.flatMap(p=>p.participants)]);
  companions(base,stageMatch,regionMatch);
  const matchCount = matched.filter(p=>p.kind==='patent').length;
  byId('active').textContent = [...stages,...regions,
    '匹配 '+matchCount+' 件专利、'+(matched.length-matchCount)+' 篇论文'].join(' · ')+'　点击柱子或地域联动，Ctrl 多选';
  const active = new Set(visible.flatMap(p=>p.participants));
  family = ScienceCompanies.scope(includeCompanies ? companyPairs : [],visible);
  for (const link of family.links) {
    active.add(link.child);
    active.add(link.parent);
    link.highlight = link.evidence.some(e=>highlighted.has(e.patent));
    if (link.highlight) {
      highlighted.add(link.child);
      highlighted.add(link.parent);
    }
  }
  for (const i of active) i.works = [];
  edges = [];
  for (const work of visible) {
    work.baseRadius = visible.length > 4000 ? 1.32 : 1.95;
    work.color = colors[work.kind];
    for (const actor of work.participants) {
      actor.works.push(work);
      edges.push({work,actor,cross:work.bridges.includes(actor)});
    }
  }
  edges.push(...family.links);
  for (const actor of active) {
    const direct = actor.works.filter(w=>!w.bridges.includes(actor));
    const anchors = direct.length ? direct : actor.works.length ? actor.works :
      [...new Set(family.byCompany.get(actor).flatMap(link=>link.evidence.map(e=>e.patent)))];
    actor.timestamp = d3.median(anchors,w=>w.timestamp);
    actor.baseRadius = (active.size > 1700 ? 1.65 : 2.4) + Math.sqrt(direct.length)*0.49;
    actor.color = colors[actor.kind];
  }
  const actors = [...active].sort((a,b)=>a.timestamp-b.timestamp);
  const companies = actors.filter(i=>i.kind==='company');
  const institutions = actors.filter(i=>i.kind==='institution');
  const patents = visible.filter(w=>w.kind==='patent');
  const papers = visible.filter(w=>w.kind==='paper');
  const first = year ? Number(year) : 2002;
  const last = year ? first : 2026;
  time.domain([Date.UTC(first,0,1),Date.UTC(last+1,0,1)]);
  nodes = [...visible,...actors];

  const current = visible.length===records.length ? '' : '　当前图 '+graphSize(nodes.length,edges.length);
  byId('company-count').textContent = includeCompanies ? family.links.length+' 条' : '';
  byId('stats').textContent = '全图 '+graphTotal+current+'\n'+companies.length+' 家企业 · '+patents.length+' 件专利 · '+papers.length+' 篇论文 · '+institutions.length+' 家机构';
  byId('cross-count').textContent = edges.filter(e=>e.cross).length+' 条高校联合申请候选';
  solveLayout(keep);
}

// A selected work can lead to a second actor. Once both actors are
// selected, use their full shared portfolio, not just that first work.
function commonLinks(selection) {
  const actors = selection.filter(n=>n.works);
  const works = selection.filter(n=>n.participants);
  if (actors.length >= 2) {
    const shared = actors[0].works.filter(w=>actors.every(a=>w.participants.includes(a)));
    return {actors:new Set(actors), works:new Set(shared), count:shared.length, unit:'项共同成果'};
  }
  if (actors.length === 1) {
    const linked = works.filter(w=>w.participants.includes(actors[0]));
    return {actors:new Set(linked.flatMap(w=>w.participants)), works:new Set(linked),
      count:linked.length, unit:'项关联成果'};
  }
  const shared = works[0].participants.filter(a=>works.every(w=>w.participants.includes(a)));
  return {actors:new Set(shared), works:new Set(works), count:shared.length, unit:'个共同参与方'};
}

function draw(common = commonOnly && selectedNodes.size>1 ? commonLinks([...selectedNodes]) : null) {
  const related = new Set(selectedNodes);
  const lines = edges.map(edge => {
    if (edge.child) {
      // Corporate links never count as shared patent applications.
      const {child,parent,highlight} = edge;
      const hit = !common && (selectedNodes.has(child) || selectedNodes.has(parent));
      if (hit) {
        related.add(child);
        related.add(parent);
      }
      const opacity = common ? 0 : hit ? 245 : selected || !highlight ? 3 : 112;
      return {source:child.position,target:parent.position,
        color:[20,101,192,opacity],width:hit ? 2 : 1.15};
    }
    const {work,actor,cross} = edge;
    const hit = common ? common.works.has(work) && common.actors.has(actor)
      : selectedNodes.has(work) || selectedNodes.has(actor);
    if (hit) {
      related.add(work);
      related.add(actor);
    }
    const muted = selected || !highlighted.has(work);
    const color = cross ? [205,63,96] : colors[actor.kind];
    const opacity = hit ? 210 : common ? 0 : muted ? 2 : cross ? 66 : 18;
    return {source:actor.position,target:work.position,
      color:[...color,opacity],width:hit ? 1.6 : cross ? 1.1 : 0.75};
  });
  for (const n of nodes) n.dim = selected ? !related.has(n) : !highlighted.has(n);
  const points = nodes.map(n => ({
    position:n.position, radius:n.radius, stroke:selectedNodes.has(n) ? 2 : 0.45,
    border:selectedNodes.has(n) ? [16,43,61,255] : [255,255,255,140],
    fill:[...n.color,n.dim ? 32 : 255]
  }));
  // Paint selected nodes last so dense neighbours cannot cover their outlines.
  if (!selected) return renderer.draw(points,lines);
  const top = [];
  const rest = points.filter((point,i)=>{
    if (!selectedNodes.has(nodes[i])) return true;
    top.push(point);
    return false;
  });
  renderer.draw(rest.concat(top),lines);
}

function textElement(tag, value, parent=detail) {
  const element = document.createElement(tag);
  element.textContent = value;
  parent.append(element);
  return element;
}

function list(items) {
  let offset = 0;
  function more() {
    for (const item of items.slice(offset,offset+40)) {
      const button = textElement('button',item.alias || item.name);
      const caption = names[item.kind]+' · '+(item.date ? item.date :
        [item.alias && item.name,item.country,item.works.length+' 项成果',
          family.byCompany.has(item) && family.byCompany.get(item).length+' 条母子公司关系'].filter(Boolean).join(' · '));
      textElement('small',caption,button);
      button.onclick = event => select(item,event.ctrlKey);
    }
    offset += 40;
    if (offset < items.length) {
      const button = textElement('button','显示更多（剩余 '+(items.length-offset)+'）');
      button.onclick = () => {button.remove();more();};
    }
  }
  more();
}

function showCompanyLinks(item) {
  const links = family.byCompany.get(item);
  if (!links) return;
  if (!item.works.length) textElement('p','当前仅有企业关系记录，未关联申请专利。');
  for (const [side,title] of [['parent','关联上市公司'],['child','子公司']]) {
    const rows = links.filter(link=>link[side]!==item);
    if (!rows.length) continue;
    textElement('h4',title+' · '+rows.length);
    for (const link of rows) {
      list([link[side]]);
      const info = textElement('details','');
      info.className = 'company-source';
      textElement('summary',[link.stock,'来源记录 '+link.evidence.length+' 条'].filter(Boolean).join(' · '),info);
      for (const {patent,source} of link.evidence) {
        const button = textElement('button',patent.id,info);
        textElement('small',source,button);
        button.onclick = event => select(patent,event.ctrlKey);
      }
    }
  }
  textElement('small','按专利明细中的子公司标注，未核实直接持股或有效期。');
}

function source(label,url) {
  if (!url || !/^https:\/\/(openalex\.org|doi\.org)\//i.test(url)) return;
  const link = textElement('a',label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
}

function select(item,multi=false,shared=false) {
  if (!multi) selectedNodes.clear();
  if (item) {
    if (selectedNodes.has(item)) selectedNodes.delete(item);
    else selectedNodes.add(item);
  }
  commonOnly = shared && selectedNodes.size>1;
  showSelection();
}

function refreshSelection(keep) {
  if (!keep) selectedNodes.clear();
  else {
    const available = new Set(nodes);
    for (const n of selectedNodes) if (!available.has(n)) selectedNodes.delete(n);
  }
  showSelection();
}

function showSelection() {
  const selection = [...selectedNodes];
  if (selection.length<2) commonOnly = false;
  const common = commonOnly ? commonLinks(selection) : null;
  byId('common-count').textContent = common ? '共同关联 · '+common.count+' '+common.unit : '';
  const item = selected = selection.at(-1);
  const contributors = selection.flatMap(n=>n.participants || [n]);
  const selectedRegions = new Set(contributors.map(i=>i.region));
  const topics = new Set(common ? [...common.works].flatMap(w=>w.stages)
    : selection.flatMap(n=>n.stages || n.works.flatMap(p=>p.stages)));
  mapLayer.selectAll('path').attr('stroke',d=>selectedRegions.has(d.properties.name) ? '#d56d12' : 'white')
    .attr('stroke-width',d=>selectedRegions.has(d.properties.name) ? 2 : 0.7);
  d3.selectAll('.industry-bar').attr('stroke',d=>topics.has(d.row.name) ? '#d56d12' : 'none').attr('stroke-width',2);
  lens.selectAll('*').remove();
  tip.hidden = true;
  draw(common);
  detail.replaceChildren();
  detail.scrollTop = 0;
  byId('back').hidden = !item;
  if (selection.length>1) {
    byId('heading').textContent = '已选 '+selection.length+' 个节点';
    textElement('p',common ? (common.count ? '仅显示共同关联。' : '当前范围内没有共同关联。')+'Ctrl + 右键增减节点，单击查看详情。'
      : '高亮显示所选节点及其直接关联。点击名称查看详情，Ctrl 点击移出选择。');
    return list(selection);
  }
  byId('heading').textContent = item ? names[item.kind]+'详情' : '关联证据';
  if (!item) {
    if (!nodes.length) return textElement('p','没有匹配记录，请调整筛选条件。');
    textElement('p','优先展示参与联合申请的机构，点击名称查看当前论文、专利和来源。');
    const actors = nodes.filter(n=>n.works && highlighted.has(n));
    if (!actors.length) return textElement('p','当前条件下没有匹配的企业或机构。');
    list(actors.sort((a,b)=>Number(!!b.candidates?.size)-Number(!!a.candidates?.size)||b.works.length-a.works.length));
    return;
  }
  textElement('h3',item.alias || item.name);
  if (item.alias) textElement('small',item.name);
  if (item.kind==='institution' || item.kind==='paper') source('OpenAlex ↗',item.id);
  if (item.kind==='patent') {
    textElement('p',[item.id,'申请日 '+item.date,item.ipc,...item.stages,item.scopeNote].filter(Boolean).join(' · '));
    if (item.applicants) textElement('p','申请人原文 · '+item.applicants);
    textElement('small','来源记录 · '+item.sources.join('、'));
    for (const [company,sources] of item.evidence) {
      textElement('small',company.name+' · '+sources.join('、'));
    }
    if (!item.authors.length) textElement('p','未能精确匹配企业申请人。');
    if (item.bridges.length) {
      textElement('h4','高校联合申请候选 · 按独立申请人名称匹配');
      list(item.bridges);
    }
    textElement('h4','企业申请人 · '+item.authors.length);
    list(item.authors);
    return;
  }
  if (item.kind==='paper') {
    source('DOI ↗',item.doi);
    textElement('p','发表日 '+item.date+' · '+item.stages.join('、'));
    textElement('h4','署名机构 · '+item.authors.length);
    list(item.authors);
    return;
  }
  textElement('p',[item.country,item.type].filter(Boolean).join(' · '));
  if (item.kind==='company') showCompanyLinks(item);
  for (const kind of ['patent','paper']) {
    const works = item.works.filter(w=>w.kind===kind).reverse();
    if (!works.length) continue;
    const title = kind==='paper' ? '署名论文' : item.kind==='company' ? '申请专利' : '联合申请候选专利';
    textElement('h4',title+' · '+works.length);
    list(works);
  }
}

function pick(event) {
  const [x,y] = transform.invert(d3.pointer(event,overlay.node()));
  for (const n of selectedNodes) {
    if (Math.hypot(n.position[0]-x,n.position[1]-y) <= n.radius) return n;
  }
  const node = index.find(x,y);
  if (node && Math.hypot(node.position[0]-x,node.position[1]-y) <= node.radius+3/transform.k) return node;
  return null;
}

const zoom = d3.zoom().scaleExtent([1,48]).on('zoom',event => {
  transform = event.transform;
  tip.hidden = true;
  lens.selectAll('*').remove();
  const [x,y] = transform.invert([0,0]);
  byId('minimap').classList.toggle('overview',transform.k===1 && !byId('year').value && !byId('scope').value);
  mini.select('rect').attr('x',x*280/width).attr('y',y*100/height)
    .attr('width',280/transform.k).attr('height',100/transform.k);
  renderer.move({x,y,w:width/transform.k,h:height/transform.k},width,height);
  const scale = transform.rescaleX(time);
  const count = Math.max(2,Math.floor(width/95));
  const ticks = scale.ticks(count).filter(date => +date >= +time.domain()[0] && +date < +time.domain()[1]);
  const interval = (ticks[1]-ticks[0])/86400000;
  const format = d3.utcFormat(interval >= 365 ? '%Y' : interval >= 28 ? '%Y-%m' : '%Y-%m-%d');
  const axisY = Math.max(8,Math.min(height-24,transform.applyY(height/2)));
  overlay.select('g').attr('transform','translate(0,'+axisY+')')
    .call(d3.axisBottom(scale).tickValues(ticks).tickFormat(format));
});

function enableNavigation(svg,behavior) {
  svg.call(behavior).on('dblclick.zoom',null);
  // Keep the D3 transform API and multi-touch gestures. Libra owns mouse/pen input.
  if (useLibra) svg.on('mousedown.zoom wheel.zoom',null);
}

function clearHover() {
  tip.hidden = true;
  lens.selectAll('*').remove();
}

function hoverNode(event,hit) {
  overlay.style('cursor',hit ? 'pointer' : 'grab');
  tip.hidden = !hit;
  if (!hit) return;
  tip.textContent = (hit.alias || hit.name)+' · '+(hit.date || hit.works.length+' 项成果')+
    (family.byCompany.has(hit) ? ' · '+family.byCompany.get(hit).length+' 条母子公司关系' : '');
  const [x,y] = d3.pointer(event,overlay.node());
  tip.style.left = Math.min(x+12,width-tip.offsetWidth-6)+'px';
  tip.style.top = Math.max(4,y-tip.offsetHeight-10)+'px';
}

function lensEnabled() {
  return primary==='时间线' && byId('lens').checked;
}

function navigateMini(event) {
  const [x,y] = d3.pointer(event,mini.node());
  overlay.call(zoom.translateTo,x*width/280,y*height/100);
}

// Keep navigation independent of selection and filter history.
function enableHistory(settle) {
  // Restore the relation mode before rebuilding dataset totals and year choices.
  const controls = ['subsidiaries','dataset','query','year','scope','linked','engine','map-mode',
    'retain-stage','retain-region','lens','radius'].map(byId);
  const key = n => n.kind+':'+n.id;
  const lookup = new Map();
  for (const {child,parent} of companyPairs) {
    lookup.set(key(child),child);
    lookup.set(key(parent),parent);
  }
  for (const work of allRecords) {
    lookup.set(key(work),work);
    for (const actor of work.participants) lookup.set(key(actor),actor);
  }
  const field = control => control.type==='checkbox' ? 'checked' : 'value';
  function capture() {
    return {
      settings:Object.fromEntries(controls.map(c=>[c.id,c[field(c)]])),
      primary, commonOnly, stages:[...stages], regions:[...regions], selection:[...selectedNodes].map(key)
    };
  }
  function restore(state) {
    const currentView = transform;
    const datasetChanged = byId('dataset').value!==state.settings.dataset ||
      showCompanies()!==state.settings.subsidiaries;
    for (const control of controls) {
      control[field(control)] = state.settings[control.id];
      if (control.id==='dataset' && datasetChanged) chooseDataset();
    }
    stages.clear();
    regions.clear();
    selectedNodes.clear();
    state.stages.forEach(s=>stages.add(s));
    state.regions.forEach(r=>regions.add(r));
    state.selection.forEach(id=>selectedNodes.add(lookup.get(id)));
    commonOnly = state.commonOnly;
    selected = [...selectedNodes].at(-1);
    if (primary!==state.primary) promote(state.primary);
    else layout(selected);
    // Rebuilding the layout can reset the timeline to identity.
    if (transform!==currentView) overlay.call(zoom.transform,currentView);
  }
  ScienceHistory.create({capture,restore,settle,undoButton:byId('undo'),redoButton:byId('redo')});
}

async function start() {
  if (useLibra) {
    document.title = 'Libra+ · '+document.title;
    document.querySelector('header .tag').textContent = '科产双链 · Libra+';
    byId('interaction-version').href = 'science.html?interaction=classic';
    byId('interaction-version').textContent = '原版 ↗';
  }
  const [science,china,sample,bridge,extra,supplement,institutionProvinces] = await Promise.all([
    d3.json('science.json'),d3.json('china-provinces.json'),d3.json('data-3000.json'),d3.json('bridge.json'),
    d3.json('patent-extra.json'),d3.json('paper-extension.json'),d3.json('science-provinces.json')
  ]);
  science.papers.push(...supplement.papers);
  science.institutions.push(...supplement.institutions);
  const versionURL = new URL(location.href);
  const legacy = versionURL.searchParams.get('classification') === 'legacy';
  versionURL.searchParams.set('classification',legacy ? 'v3' : 'legacy');
  byId('switch-classification').href = versionURL.href;
  byId('switch-classification').textContent = legacy ? '当前为原分类，切换至新版' : '当前为新版分类，切换至原版';
  prepare(science,sample,bridge,extra,legacy ? null : await d3.json('science-stages.json'));
  locateParticipants(china,sample,allRecords,institutionProvinces);
  byId('dataset').onchange = () => {
    chooseDataset();
    layout();
  };
  byId('engine').onchange = () => layout(selected);
  byId('subsidiaries').onchange = () => {
    updateTotals();
    layout(selected);
  };
  byId('map-mode').onchange = () => layout(selected);
  renderer = GreenTimeline.create(byId('surface'),plot.clientWidth,plot.clientHeight);
  enableNavigation(overlay,zoom);
  if (useLibra) {
    const {mount} = await import('./science-libra.js');
    mount({
      d3, overlay, zoom, mapSvg, mapZoom, mini, industry:byId('industry-overview'),
      pick, select, hoverNode, clearHover, lensEnabled, showLens, navigateMini,
      stage:(id,multi)=>toggle(stages,id,multi),
      region:(id,multi)=>toggle(regions,id,multi)
    });
  } else {
    overlay.on('click',event => select(pick(event),event.ctrlKey))
      .on('pointerleave',clearHover)
      .on('pointermove',event => {
        const hit = event.buttons ? null : pick(event);
        if (!event.buttons && lensEnabled()) {
          hoverNode(event,null);
          overlay.style('cursor',hit ? 'pointer' : 'grab');
          showLens(event);
        } else hoverNode(event,hit);
      });
    mini.on('click',navigateMini);
  }
  // Handle the gesture once, independent of when the browser opens its menu.
  overlay.on('pointerdown.common',event=>{
    if (!event.ctrlKey || event.button!==2) return;
    const item = pick(event);
    if (!item) return;
    event.preventDefault();
    select(item,true,true);
  },{capture:true}).on('contextmenu.common',event=>{
    if (event.ctrlKey && event.button===2 && pick(event)) event.preventDefault();
  },{capture:true});
  byId('lens').onchange = clearHover;
  byId('readable').onclick = () => overlay.call(zoom.transform,d3.zoomIdentity.translate(-width*1.5,-height*1.5).scale(4));
  byId('plus').onclick = () => overlay.call(zoom.scaleBy,1.5);
  byId('minus').onclick = () => overlay.call(zoom.scaleBy,1/1.5);
  byId('fit').onclick = () => overlay.call(zoom.transform,d3.zoomIdentity);
  byId('back').onclick = () => select(null);
  let pending;
  function settle() {
    if (!pending) return;
    clearTimeout(pending);
    pending = null;
    layout();
  }
  byId('filters').oninput = event => {
    clearTimeout(pending);
    pending = null;
    if (event.target.id==='query') pending = setTimeout(settle,120);
    else layout();
  };
  byId('filters').onreset = () => {
    clearTimeout(pending);
    pending = null;
    byId('map-mode').value = '';
    stages.clear();
    regions.clear();
    byId('retain-stage').checked = byId('retain-region').checked = true;
    // A user-triggered reset can run microtasks before the form restores defaults.
    setTimeout(()=>layout(),0);
  };
  byId('filters').onsubmit = event => event.preventDefault();
  setupViews(china);
  enableHistory(settle);
  new ResizeObserver(() => {
    if (width !== plot.clientWidth || height !== plot.clientHeight) layout(selected);
  }).observe(plot);
}

start().catch(error => {
  byId('stats').textContent = '加载失败 · '+error.message;
  console.error(error);
});
