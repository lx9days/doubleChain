const examples={
 dense:{title:'连线经过，还是实际连接？',sub:'04 / PATENT INNOVATION',description:'P49、P52、P56 位于同一直线上。中间专利 P52 是否连接了左右两件专利？将 EdgeLens 移到 P52 上，观察边是绕开它，还是终止于它。点击可固定透镜。',groups:['电池材料','热管理','电池控制'],colors:['#7dd3fc','#a5b4fc','#e9a8d6'],names:Array.from({length:24},(_,i)=>i===0?'P49 · 电池散热结构':i===6?'P52 · 温度监测方法':i===12?'P56 · 电池冷却系统':`P${70+i} · ${['电极材料','热交换','电池控制'][Math.floor(i/8)]}`)},
 research:{title:'科研星图',sub:'01 / CONSTELLATION',description:'作者、课题与实验室之间的协作关系。悬停节点，追踪它的一跳邻域。',groups:['研究者','课题','实验室'],colors:['#7de3ef','#b8a0ff','#ffc37c'],names:['林岚','陈宇','周明','沈禾','许远','苏青','陆川','叶宁','图学习','可视分析','科学计算','数据治理','机器学习','知识发现','交互设计','可信智能','星河实验室','远山实验室','海岚实验室','光谱实验室','矩阵实验室','云帆实验室','知行实验室','共创实验室']},
 industry:{title:'产业协作网络',sub:'02 / CONNECTED SYSTEMS',description:'机构、技术与应用构成的分层关系。框选一组节点，比较它们的连接范围。',groups:['机构','技术','应用'],colors:['#008977','#4279c0','#db9551'],names:['启辰研究院','澄海科技','云川能源','北辰制造','青禾材料','星桥电子','远航汽车','森源装备','电池管理','热管理','电驱控制','轻量材料','感知融合','能量回收','智能充电','循环利用','城市交通','物流运输','储能系统','制造产线','充电站','回收中心','智慧园区','测试平台']},
 culture:{title:'文化知识地图',sub:'03 / ATLAS OF IDEAS',description:'人物、作品与主题组成的环形图谱。开启 EdgeLens，移动鼠标分离局部交叉的边。',groups:['人物','作品','主题'],colors:['#a95839','#728367','#b38a43'],names:['旅人甲','诗人乙','画家丙','学者丁','作家戊','工匠己','乐师庚','编者辛','山间札记','海岸来信','城市之声','庭院图景','远行诗篇','星夜乐章','河流档案','春日手稿','自然','记忆','迁徙','城市','时间','手艺','声音','日常']}}
const key=new URLSearchParams(location.search).get('example');const kind=examples[key]?key:'research',config=examples[kind];document.body.className=kind;
for(const [id,text] of [['title',config.title],['eyebrow',config.sub],['description',config.description]])document.getElementById(id).textContent=text;
document.querySelector(`nav a[href="?example=${kind}"]`).classList.add('active');
document.getElementById('legend').innerHTML=config.groups.map((name,i)=>`<span><i style="background:${config.colors[i]}"></i>${name}</span>`).join('');
const nodes=config.names.map((name,i)=>({id:i,name,group:Math.floor(i/8)}));
const links=[];for(let i=0;i<24;i++){for(const delta of [8,11]){const j=(i+delta)%24;if(!links.some(e=>e.source===j&&e.target===i))links.push({source:i,target:j,type:i%2?'关联':'参与'});}}
if(kind==='dense'){
 links.length=0;
 // The middle patent is NOT an endpoint of the horizontal edge.
 for(const [source,target] of [[0,12],[0,1],[0,2],[0,3],[1,4],[2,5],[3,4],[4,5],[6,7],[6,8],[7,9],[8,10],[9,11],[10,11],[12,13],[12,14],[12,15],[13,16],[14,17],[15,16],[16,17],[18,19],[19,20],[20,21],[21,22],[22,23],[18,2],[23,14]])links.push({source,target,type:'技术关联'});
}

if(kind==='dense'){
 // Dense distractors, without introducing either ambiguous middle-node connection.
 for(let i=0;i<24;i++)for(let j=i+1;j<24;j++){
  if((i===0&&j===6)||(i===6&&j===12))continue;
  if((i*13+j*7)%3===0&&!links.some(e=>e.source===i&&e.target===j||e.source===j&&e.target===i))links.push({source:i,target:j,type:'技术关联'});
 }
}
if(kind==='research'){
 const simulation=d3.forceSimulation(nodes).randomSource(d3.randomLcg(.42)).force('link',d3.forceLink(links).id(n=>n.id).distance(125)).force('charge',d3.forceManyBody().strength(-650)).force('x',d3.forceX(600).strength(.06)).force('y',d3.forceY(340).strength(.1)).force('collide',d3.forceCollide(44)).stop();for(let i=0;i<300;i++)simulation.tick();nodes.forEach(n=>{n.x=Math.max(95,Math.min(1105,n.x));n.y=Math.max(65,Math.min(615,n.y));});
}else {nodes.forEach((n,i)=>{if(kind==='industry'){n.x=220+n.group*380;n.y=65+(i%8)*78;}else {const a=i/24*Math.PI*2-Math.PI/2;n.x=600+450*Math.cos(a);n.y=340+270*Math.sin(a);}});links.forEach(e=>{e.source=nodes[e.source];e.target=nodes[e.target];});}
if(kind==='dense'){
 const positions=[[210,310],[100,160],[260,100],[330,200],[120,70],[430,100],[600,310],[490,470],[700,470],[430,580],[760,580],[590,610],[990,310],[890,160],[1030,100],[1100,220],[870,65],[1130,85],[400,40],[530,55],[640,80],[740,45],[820,110],[950,40]];
 nodes.forEach((n,i)=>{[n.x,n.y]=positions[i];});
}
const svg=d3.select('#network'),edges=svg.append('g').attr('pointer-events','none'),nodeLayer=svg.append('g'),brushLayer=svg.append('g'),lensLayer=svg.append('g').attr('pointer-events','none');
const baseEdgeWidth=kind==='dense'?3:1.4,activeEdgeWidth=kind==='dense'?5:2.8;
const paths=edges.selectAll('path').data(links).join('path').attr('fill','none').attr('stroke','var(--line)').attr('stroke-width',baseEdgeWidth);
const circles=nodeLayer.selectAll('g').data(nodes).join('g').attr('class','node').attr('transform',n=>`translate(${n.x},${n.y})`);
if(kind==='industry')circles.append('rect').attr('x',-62).attr('y',-19).attr('width',124).attr('height',38).attr('rx',7).attr('fill',n=>config.colors[n.group]);
else circles.append('circle').attr('r',kind==='culture'?10:13).attr('fill',n=>config.colors[n.group]);
circles.append('text').attr('text-anchor','middle').attr('y',kind==='industry'?5:30).attr('font-size',16).attr('fill',kind==='industry'?'white':'var(--fg)').text(n=>n.name);
let frozen=false,lensPoint=null,answerVisible=false;
let mode='hover',selected=new Set(),hover=null;const status=document.getElementById('status'),tooltip=document.getElementById('tooltip');
function highlight(){const seeds=new Set(selected);if(hover!==null)seeds.add(hover);const related=new Set(seeds);links.forEach(e=>{if(seeds.has(e.source.id)||seeds.has(e.target.id)){related.add(e.source.id);related.add(e.target.id);}});paths.attr('opacity',e=>seeds.has(e.source.id)||seeds.has(e.target.id)?1:(kind==='dense'?.8:.5)).attr('stroke',e=>seeds.has(e.source.id)||seeds.has(e.target.id)?'var(--accent)':'var(--line)').attr('stroke-width',e=>seeds.has(e.source.id)||seeds.has(e.target.id)?activeEdgeWidth:baseEdgeWidth);circles.attr('opacity',1);circles.select('circle,rect').attr('stroke',n=>seeds.has(n.id)?'var(--fg)':'none').attr('stroke-width',3);status.textContent=hover!==null?`${nodes[hover].name} · ${related.size-1} 个直接关联节点`:selected.size?`已保留 ${selected.size} 个节点高亮 · 高亮关联边与邻居`:'悬停查看关联；点击节点保留高亮，再次点击取消；点击空白处固定透镜。';}
circles.on('click',(event,n)=>{event.stopPropagation();if(mode==='brush')return;selected.has(n.id)?selected.delete(n.id):selected.add(n.id);hover=null;tooltip.hidden=true;highlight();}).on('pointerenter',(event,n)=>{if(mode==='brush')return;hover=n.id;highlight();tooltip.textContent=`${n.name} · ${config.groups[n.group]}`;tooltip.hidden=false;}).on('pointermove',event=>{const rect=svg.node().parentElement.getBoundingClientRect();tooltip.style.left=Math.min(rect.width-180,event.clientX-rect.left+16)+'px';tooltip.style.top=(event.clientY-rect.top+16)+'px';}).on('pointerleave',()=>{hover=null;tooltip.hidden=true;highlight();});
function renderEdges(point){lensPoint=point;let affected=0;const radius=Number(document.getElementById('radius').value);paths.attr('d',e=>{const a=e.source,b=e.target;if(!point)return `M${a.x},${a.y}L${b.x},${b.y}`;const dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy,t=Math.max(0,Math.min(1,((point[0]-a.x)*dx+(point[1]-a.y)*dy)/l2)),qx=a.x+t*dx,qy=a.y+t*dy,dist=Math.hypot(qx-point[0],qy-point[1]);if(dist>=radius||t<.03||t>.97)return `M${a.x},${a.y}L${b.x},${b.y}`;affected++;const len=Math.sqrt(l2),side=((qx-point[0])*(-dy)+(qy-point[1])*dx)>=0?1:-1,shift=(radius-dist)*(kind==='dense'?2.6+((e.source.id*7+e.target.id*3)%9)/5:1.8)*side,cx=qx-dy/len*shift,cy=qy+dx/len*shift;return `M${a.x},${a.y}Q${cx},${cy} ${b.x},${b.y}`;});lensLayer.selectAll('circle').data(point?[point]:[]).join('circle').attr('cx',d=>d[0]).attr('cy',d=>d[1]).attr('r',radius).attr('fill','none').attr('stroke','var(--accent)').attr('stroke-dasharray','5 5');if(kind==='dense'&&answerVisible){paths.filter(e=>e.source.id===0&&e.target.id===12).raise().attr('stroke','#fbbf24').attr('stroke-width',4).attr('opacity',1);}
 if(point&&hover===null&&!selected.size)status.textContent=`EdgeLens · 局部弯曲 ${affected} 条边 · 节点保持原位`;}
const brush=d3.brush().extent([[0,0],[1200,680]]).on('start brush end',event=>{if(!event.sourceEvent)return;const b=event.selection;selected=new Set(b?nodes.filter(n=>n.x>=b[0][0]&&n.x<=b[1][0]&&n.y>=b[0][1]&&n.y<=b[1][1]).map(n=>n.id):[]);highlight();});
function setMode(){frozen=false;mode=document.getElementById('mode').value;hover=null;tooltip.hidden=true;brushLayer.selectAll('*').remove();if(mode==='brush')brushLayer.call(brush);document.getElementById('radius-control').hidden=mode!=='lens';renderEdges(null);highlight();}
svg.on('pointermove',event=>{if(mode==='lens'&&!frozen)renderEdges(d3.pointer(event,svg.node()));else if(mode==='lens'&&frozen&&kind==='dense'&&hover===null&&!selected.size)traceEdge(d3.pointer(event,svg.node()));}).on('pointerleave',()=>{if(!frozen){renderEdges(null);highlight();}}).on('click',event=>{if(kind==='dense'&&mode==='lens'){frozen=!frozen;renderEdges(d3.pointer(event,svg.node()));status.textContent+=frozen?' · 已固定（再次点击解除）':'';}});document.getElementById('mode').onchange=setMode;document.getElementById('clear').onclick=()=>{selected.clear();hover=null;if(mode==='brush')brushLayer.call(brush.move,null);highlight();};document.getElementById('mode').value=kind==='industry'?'brush':['culture','dense'].includes(kind)?'lens':'hover';setMode();

if(kind==='dense'){
 circles.filter(n=>n.id===0||n.id===6||n.id===12).select('circle').attr('r',19).attr('fill','#fbbf24');
 circles.filter(n=>n.id===0||n.id===6||n.id===12).select('text').attr('font-size',22).attr('font-weight',700).attr('fill','#fbbf24');
 const check=document.createElement('button');check.textContent='核对答案';document.querySelector('.tools').append(check);
 check.onclick=()=>{answerVisible=!answerVisible;highlight();renderEdges(lensPoint);check.textContent=answerVisible?'隐藏答案':'核对答案';status.textContent=answerVisible?'答案：P49 与 P56 直接相连；P52 与这两点均无直接边。横线只经过 P52；P52 真正的连接通向下方节点。':'答案已隐藏；移动透镜观察原始连接。';};
 status.textContent=`${links.length} 条技术关联边 · 三件专利严格共线 · EdgeLens 与节点悬停高亮可同时使用 · 黄色只标记待观察节点，不表示连接关系`;
}

function traceEdge(point){
 let best=null,distance=9;
 paths.each(function(edge){const length=this.getTotalLength();for(let i=0;i<=80;i++){const p=this.getPointAtLength(length*i/80),d=Math.hypot(p.x-point[0],p.y-point[1]);if(d<distance){distance=d;best=edge;}}});
 paths.attr('stroke',e=>e===best?'#ffffff':answerVisible&&e.source.id===0&&e.target.id===12?'#fbbf24':'var(--line)').attr('stroke-width',e=>e===best?activeEdgeWidth:baseEdgeWidth).attr('opacity',e=>e===best?1:(kind==='dense'?.8:.5));
 if(best){paths.filter(e=>e===best).raise();status.textContent=`正在追踪：${best.source.name} ↔ ${best.target.name} · 这是一条直接连接的边（透镜已固定）`;}
 else status.textContent='透镜已固定 · 将鼠标移到展开的曲线上追踪端点 · 再次点击解除固定';
}
