'use strict';
importScripts('d3.min.js');

// Screen coordinates are converted to a minimum working area before simulation.
// Both solvers use identical starts, date anchors, half-planes and collision rules.
const config = {
  seed: 42, epochs: 60, negatives: 3, crossWeight: 0.12,
  datePull: 0.9, axisPull: 1.4, background: 0.16, distanceUnit: 18
};

function constrain(n, width) {
  const left = n.work ? Math.max(n.radius,n.anchor-9) : n.radius;
  const right = n.work ? Math.min(width-n.radius,n.anchor+9) : width-n.radius;
  n.x = Math.max(left,Math.min(right,n.x));
  n.y = n.side*Math.max(n.inner,Math.min(n.outer,n.side*n.y));
}

// Resolve residual clusters around hubs in descending radius order. Search near
// the solved position, preserving the date window and the side of the axis.
function separate(nodes,width) {
  const grid = new Map();
  const cell = 6;
  const stride = Math.ceil(width/cell)+20;
  const key = (x,y)=>Math.floor(y/cell)*stride+Math.floor(x/cell);
  function isFree(x,y,radius) {
    const bucket = grid.get(key(x,y));
    if (!bucket) return true;
    for (const other of bucket) {
      const dx = x-other.x, dy = y-other.y;
      if (dx*dx+dy*dy < (radius+other.radius+0.12)**2) return false;
    }
    return true;
  }
  for (let i=nodes.length-1;i>=0;i--) {
    const n = nodes[i];
    if (!isFree(n.x,n.y,n.radius)) {
      const limit = n.work ? n.outer-n.inner : 100;
      search: for (let r=1;r<limit;r+=1.5) {
        const count = Math.ceil(4*r);
        for (let j=0;j<count;j++) {
          const angle = 2*Math.PI*j/count;
          const x = n.x+r*Math.cos(angle);
          if (x<n.radius || x>width-n.radius || (n.work && Math.abs(x-n.anchor)>9)) continue;
          const y = n.y+r*Math.sin(angle);
          if (n.side*y<n.inner || n.side*y>n.outer) continue;
          if (isFree(x,y,n.radius)) {
            n.x = x;
            n.y = y;
            break search;
          }
        }
      }
    }
    const span = 2*n.radius+0.12;
    for (let row=Math.floor((n.y-span)/cell);row<=Math.floor((n.y+span)/cell);row++) {
      for (let col=Math.floor((n.x-span)/cell);col<=Math.floor((n.x+span)/cell);col++) {
        const id = row*stride+col;
        if (!grid.has(id)) grid.set(id,[]);
        grid.get(id).push(n);
      }
    }
  }
}

// Small circles enter the grid first, so the current diameter bounds the search.
function collisionPass(nodes,width) {
  const cells = new Map();
  const cell = 7;
  const stride = Math.ceil(width/cell)+20;
  for (const n of nodes) {
    const range = 2*n.radius+0.5;
    const right = Math.floor((n.x+range)/cell);
    const bottom = Math.floor((n.y+range)/cell);
    for (let row=Math.floor((n.y-range)/cell); row<=bottom; row++) {
      for (let col=Math.floor((n.x-range)/cell); col<=right; col++) {
        const bucket = cells.get(row*stride+col);
        if (!bucket) continue;
        for (const other of bucket) {
          let dx = n.x-other.x, dy = n.y-other.y;
          const gap = n.radius+other.radius+0.5;
          if (dx*dx+dy*dy >= gap*gap) continue;
          if (!dx && !dy) dx = 0.001;
          const distance = Math.sqrt(dx*dx+dy*dy);
          const push = (gap-distance)/(2*distance);
          n.x += dx*push;
          n.y += dy*push;
          other.x -= dx*push;
          other.y -= dy*push;
        }
      }
    }
    const key = Math.floor(n.y/cell)*stride+Math.floor(n.x/cell);
    if (!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(n);
  }
  for (const n of nodes) constrain(n,width);
}

function d3Solver(nodes,links,height) {
  const simulation = d3.forceSimulation(nodes).stop().randomSource(d3.randomLcg(config.seed))
    .alphaDecay(1-Math.pow(0.02,1/config.epochs))
    .force('date',d3.forceX(n=>n.anchor).strength(n=>n.work ? config.datePull : 0))
    .force('vertical',d3.forceY(n=>n.targetY).strength(n=>n.pull))
    .force('edges',d3.forceLink(links).distance(height*0.14)
      .strength(link=>0.055*(link.cross ? config.crossWeight : 1)))
    .force('charge',d3.forceManyBody().strength(n=>n.work ? -0.16 : -1.1).distanceMax(85));
  return () => simulation.tick();
}

// SNAP-tFDP, Algorithm 1: shuffle directed edges once, update both endpoints
// immediately, then sample k other vertices per source. Distances are in kernel
// units. Endpoint mobility and the anchor step adapt SGD to this timeline.
function snapSolver(nodes,links) {
  const random = d3.randomLcg(config.seed);
  const directed = [];
  for (const {source,target,cross} of links) {
    const weight = cross ? config.crossWeight : 1;
    directed.push([source,target,weight],[target,source,weight]);
  }
  d3.shuffler(random)(directed);
  const unit2 = config.distanceUnit**2;
  return epoch => {
    const step = 0.01+0.99*Math.pow(0.02,epoch/config.epochs);
    for (let e=0;e<directed.length;e++) {
      const edge = directed[e];
      const u = nodes[edge[0]], v = nodes[edge[1]];
      const dx = v.x-u.x, dy = v.y-u.y;
      const attraction = step*edge[2]*0.1*(1+8/(1+(dx*dx+dy*dy)/unit2));
      u.x += dx*attraction*u.mobility;
      u.y += dy*attraction*u.mobility;
      v.x -= dx*attraction*v.mobility;
      v.y -= dy*attraction*v.mobility;
      for (let k=0;k<config.negatives;k++) {
        let j = Math.floor(random()*(nodes.length-1));
        if (j>=edge[0]) j++;
        const other = nodes[j];
        const rx = other.x-u.x, ry = other.y-u.y;
        const kernel = 1/(1+(rx*rx+ry*ry)/unit2);
        const repulsion = step*kernel*kernel;
        u.x -= rx*repulsion*u.repulsionScale;
        u.y -= ry*repulsion*u.repulsionScale;
        other.x += rx*repulsion;
        other.y += ry*repulsion;
      }
    }
    for (const n of nodes) {
      if (n.work) n.x += (n.anchor-n.x)*step*config.datePull;
      n.y += (n.targetY-n.y)*Math.min(1,step*n.pull);
    }
  };
}

self.onmessage = ({data}) => {
  const {nodes,links,width,height,engine} = data;
  const start = performance.now();
  const band = height*0.205;
  for (const n of nodes) {
    n.inner = n.work ? (n.side>0 ? 22 : 6) : band+6+n.radius;
    n.outer = n.work ? band-n.radius : height/2-6-n.radius;
    // Spread the date anchors across the near-axis band, as in the patent layout.
    n.targetY = n.work ? n.y : n.side*height*0.43;
    n.pull = n.work ? config.axisPull : config.background/Math.sqrt(n.degree);
    // Temper repeated source updates at hubs while keeping every directed edge.
    n.repulsionScale = 1/Math.sqrt(n.degree);
    n.mobility = n.work ? 0.055/n.degree : 0.32/n.degree;
    constrain(n,width);
  }
  const sorted = nodes.slice().sort((a,b)=>a.radius-b.radius);
  const tick = engine==='snap' ? snapSolver(nodes,links) : d3Solver(nodes,links,height);
  for (let epoch=0;epoch<config.epochs;epoch++) {
    tick(epoch);
    for (const n of nodes) constrain(n,width);
    if (epoch%5===4) collisionPass(sorted,width);
  }
  for (let pass=0;pass<4;pass++) collisionPass(sorted,width);
  separate(sorted,width);
  const positions = new Float32Array(nodes.length*2);
  nodes.forEach((n,i)=>{
    positions[i*2] = n.x;
    positions[i*2+1] = n.y;
  });
  self.postMessage({positions,elapsed:performance.now()-start},[positions.buffer]);
};
