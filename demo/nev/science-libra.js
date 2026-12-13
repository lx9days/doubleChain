import {Libra, compileDSL} from './libra.bundle.js';

// The chart roots survive redraws. Green marks have no individual DOM elements.
class ChartLayer extends Libra.Layer {
  getGraphic() { return this.getContainerGraphic(); }
}

class GreenLayer extends ChartLayer {
  picking({x,y}) {
    const hit = this.pickNode({clientX:x,clientY:y});
    return hit ? [hit] : [];
  }
}

function rule(name,instrument,type,layer,priority=0) {
  return {name,instrument,trigger:{type,priority},target:{layer},feedback:{context:{action:name}}};
}

export const rules = [
  rule('selectNode','point-selection','click','timeline'),
  rule('inspectNode','point-selection','hover','timeline'),
  rule('labels','lens','hover','timeline'),
  rule('selectStage','point-selection','click','industry'),
  rule('selectRegion','point-selection','click','map'),
  rule('recenter','point-selection','click','mini'),
  ...['timeline','map'].flatMap(key=>[
    rule(key+'Pan','pan','pan',key,2),
    rule(key+'Zoom','zoom','zoom',key,2)
  ])
];

// Use SVG-local coordinates, including the map's viewBox scale. Programmatic
// D3 transforms keep the axis, minimap, WebGL camera and widget state in sync.
function navigation(d3,svg,behavior) {
  const root = svg.node();
  let drag, moved = false;
  return {
    suppressClick:event=>event.detail !== 0 && moved,
    pan(event) {
      if (event.pointerType==='touch') { moved=false; return; }
      if (event.type==='pointerdown') {
        if (event.button!==0 || !event.isPrimary) return;
        moved=false;
        drag={id:event.pointerId,origin:d3.pointer(event,root),
          x:event.clientX,y:event.clientY,transform:d3.zoomTransform(root)};
        return;
      }
      if (!drag || event.pointerId!==drag.id) return;
      if (event.type!=='pointermove' || !(event.buttons&1)) { drag=null; return; }
      if (!moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<3) return;
      if (!moved && root.hasPointerCapture(event.pointerId)===false) {
        try { root.setPointerCapture(event.pointerId); } catch { drag=null; return; }
      }
      moved=true;
      const [x,y]=d3.pointer(event,root);
      const t=drag.transform;
      svg.call(behavior.transform,t.translate((x-drag.origin[0])/t.k,(y-drag.origin[1])/t.k));
    },
    zoom(event) {
      const delta=-event.deltaY*(event.deltaMode===1 ? 0.05 : event.deltaMode ? 1 : 0.002);
      svg.call(behavior.scaleBy,2**(delta*(event.ctrlKey ? 10 : 1)),d3.pointer(event,root));
    }
  };
}

export function mount(api) {
  const {d3,overlay,mapSvg,mini,industry}=api;
  const timeline=new GreenLayer('GreenLayer',{container:overlay.node(),name:'timeline'});
  timeline.pickNode=api.pick;
  const layer=(name,container)=>new ChartLayer('ChartLayer',{name,container});
  const layersByName={timeline,industry:layer('industry',industry),
    map:layer('map',mapSvg.node()),mini:layer('mini',mini.node())};
  const nav={timeline:navigation(d3,overlay,api.zoom),map:navigation(d3,mapSvg,api.mapZoom)};
  const actions={
    selectNode(event,hit) {
      if (!nav.timeline.suppressClick(event)) api.select(hit,event.ctrlKey);
    },
    inspectNode(event) {
      if (event.type==='pointerleave' || event.buttons) { api.clearHover(); return; }
      const [hit]=timeline.picking({x:event.clientX,y:event.clientY});
      if (api.lensEnabled()) overlay.style('cursor',hit ? 'pointer' : 'grab');
      else api.hoverNode(event,hit);
    },
    labels(event) {
      if (!event.buttons && api.lensEnabled()) api.showLens(event);
    },
    selectStage(event) {
      const bar=event.target.closest('.industry-bar');
      if (bar) api.stage(d3.select(bar).datum().row.id,event.ctrlKey);
    },
    selectRegion(event) {
      const code=event.target.closest('[data-region]')?.dataset.region;
      if (code && !nav.map.suppressClick(event)) api.region(code,event.ctrlKey);
    },
    recenter:api.navigateMini
  };

  const events={
    click:['click'],hover:['pointermove','pointerleave'],lens:['pointermove'],
    pan:['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'],
    zoom:['wheel']
  };
  function build(plan) {
    const layer=plan.layers[0];
    const kind=plan.instrument==='lens' ? 'lens' : plan.trigger;
    const handler=nav[plan.rawSpec.target.layer]?.[kind] || actions[plan.buildContext.action];
    if (!layer || !handler || !events[kind]) throw Error('无法绑定交互 '+plan.name);
    const interactor=Libra.Interactor.initialize('DualChainInput',{
      state:'start',actions:[{action:kind,events:events[kind],transition:[['start','start']]}]
    });
    // Leave events may be outside the viewport. Only clicks require automatic picking.
    const needsHit=layer===timeline && kind==='click';
    return Libra.Instrument.initialize('DualChainInstrument',{
      name:plan.name,priority:plan.buildContext.priority,stopPropagation:plan.buildContext.stopPropagation,
      sharedVar:{dslInstrumentName:plan.name,modifierKey:plan.buildContext.modifierKey},
      layers:[{layer,options:{pointerEvents:needsHit ? 'viewport' : 'all'}}],
      interactors:[interactor],
      on:{[kind]:[({event,pickingResult})=>handler(event,pickingResult?.[0] || null)]}
    });
  }
  const result=compileDSL(rules,{layersByName},{execute:true,
    runtimeBuilders:{'point-selection':build,lens:build,pan:build,zoom:build}});
  if (result.executions.length!==rules.length || result.executions.some(x=>!x)) {
    throw Error('Libra+ 交互规则未完整加载');
  }
  document.documentElement.dataset.interactions='libra';
}
