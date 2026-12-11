const greenOverlay = document.getElementById('graph');
const greenTitle = document.createElementNS('http://www.w3.org/2000/svg','title');
const greenHost = document.createElement('div');
greenHost.id = 'green-host';
greenHost.hidden = true;
greenOverlay.before(greenHost);
let greenRenderer;
let greenDisabled = new URLSearchParams(location.search).get('renderer') === 'svg';
let spatialIndex;
let maxRadius = 0;

function hideGreen() {
  greenHost.hidden = true;
  spatialIndex = null;
  greenTitle.remove();
  greenOverlay.style.cursor = '';
  greenOverlay.dataset.renderer = 'svg';
}

function greenColor(hex, opacity) {
  const {r,g,b} = d3.rgb(hex);
  return [r,g,b,Math.round(255 * opacity)];
}

function drawGreen(pm, cm, ps, cs) {
  hideGreen();
  if (greenDisabled || !scene.patents.length) return false;
  try {
    const graph = document.getElementById('graph');
    const {width,height} = graph.getBoundingClientRect();
    if (!width || !height) return false;
    if (!greenRenderer) {
      greenRenderer = GreenTimeline.create(greenHost, width, height);
      greenHost.querySelector('canvas').addEventListener('webglcontextlost', () => {
        greenDisabled = true;
        if (spatialIndex) drawGraph();
        greenRenderer.dispose();
      }, {once:true});
    }
    const dim = (retainIndustry && state.stage) || (retainMap && state.region);
    const patents = dim && new Set(matchedView.patents.map(p => p.patent_id));
    const companies = dim && new Set(matchedView.companies.map(c => c.company_id));
    const nodes = [];
    maxRadius = 0;
    function addNode(item, kind, id, color, radius, stroke, active, matches, title) {
      const opacity = dim && !matches ? 0.1 : active ? 1 : 0.15;
      const border = item.subsidiaryCount ? '#263a45' : '#fff';
      maxRadius = Math.max(maxRadius, radius + stroke / 2);
      nodes.push({kind, id, title, color, radius, stroke, opacity, order:nodes.length,
        position:[item.x,item.y], name:item.name || item.title,
        fill:greenColor(color,opacity), border:greenColor(border,opacity)});
    }
    for (const p of scene.patents) {
      addNode(p,'patent',p.patent_id,regionColor(cm.get(p.company_ids[0])),5,1,
        !selection || ps.has(p.patent_id),dim && patents.has(p.patent_id),
        p.title + '\n申请日：' + (p.application_date || '缺失'));
    }
    for (const c of scene.companies) {
      addNode(c,'company',c.company_id,regionColor(c),NEV.companyRadius(c),NEV.companyStroke(c),
        !selection || cs.has(c.company_id),dim && companies.has(c.company_id),
        c.name + ' · ' + c.degree + ' 条专利 · 数据内 ' + (c.subsidiaryCount || 0) + ' 家子公司');
    }
    const edges = view.edges.map(e => {
      const c = cm.get(e.company_id), p = pm.get(e.patent_id);
      const active = ps.has(e.patent_id) && cs.has(e.company_id);
      let opacity = selection ? (active ? 0.8 : 0.08) : 0.16;
      if (dim && !patents.has(e.patent_id)) opacity = 0.035;
      return {source:[c.x,c.y],target:[p.x,p.y],width:selection && active ? 2 : 1,
        color:greenColor(active ? regionColor(c) : '#dbe5e8',opacity)};
    });
    greenHost.hidden = false;
    greenRenderer.draw(nodes, edges);
    greenRenderer.move(camera,width,height);
    spatialIndex = d3.quadtree(nodes, n => n.position[0], n => n.position[1]);
    graph.dataset.renderer = 'green';
    return true;
  } catch (error) {
    console.warn('Green 初始化失败，使用 SVG',error);
    greenDisabled = true;
    hideGreen();
    return false;
  }
}

// Keep coincident points in the lens, including those hidden behind another point.
function visitGreen(x, y, radius, visit) {
  spatialIndex.visit((cell,left,top,right,bottom) => {
    if (left > x+radius || right < x-radius || top > y+radius || bottom < y-radius) return true;
    if (!cell.length) {
      for (let leaf = cell; leaf; leaf = leaf.next) {
        const [nx,ny] = leaf.data.position;
        const distance = Math.hypot(nx-x,ny-y);
        if (distance <= radius) visit(leaf.data,distance);
      }
    }
    return false;
  });
}

function greenTarget(event) {
  if (!spatialIndex || drag?.moved) return null;
  const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(greenOverlay.getScreenCTM().inverse());
  let hit = null;
  visitGreen(point.x,point.y,maxRadius,(node,distance) => {
    if (distance <= node.radius + node.stroke/2 && (!hit || node.order > hit.order)) hit = node;
  });
  return hit;
}

greenOverlay.addEventListener('click', event => {
  const hit = greenTarget(event);
  if (!hit) return;
  selection = {kind:hit.kind,id:hit.id};
  drawGraph();
  drawMap();
  showDetail();
});
greenOverlay.addEventListener('pointermove', event => {
  if (!spatialIndex) return;
  const hit = greenTarget(event);
  greenOverlay.style.cursor = hit ? 'pointer' : '';
  if (!hit) {
    greenTitle.remove();
    return;
  }
  if (greenTitle.textContent !== hit.title) greenTitle.textContent = hit.title;
  if (!greenTitle.isConnected) greenOverlay.prepend(greenTitle);
});
