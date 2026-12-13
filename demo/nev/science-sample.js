'use strict';

(function(root) {
  // Stable ID ranking keeps the demo reproducible across reloads and input orders.
  function rank(id) {
    let hash = 2166136261;
    for (let i=0; i<id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i),16777619);
    return hash >>> 0;
  }

  function sampleKind(rows,linkedInstitutions) {
    const chosen = new Set(rows.filter(row=>row.bridges.length));
    const ranked = rows.map(row=>({row,score:rank(row.id)}))
      .sort((a,b)=>a.score-b.score || (a.row.id<b.row.id ? -1 : a.row.id>b.row.id ? 1 : 0));
    // Keep a paper for each participating institution whenever one is available.
    const missing = new Set(linkedInstitutions);
    for (const {row} of ranked) {
      if (row.kind==='paper' && row.authors.some(author=>missing.has(author.id))) {
        chosen.add(row);
        for (const author of row.authors) missing.delete(author.id);
      }
    }

    const years = new Map();
    for (const {row} of ranked) {
      const year = row.date.slice(0,4);
      if (!years.has(year)) years.set(year,{total:0,count:0,remaining:[]});
      const bin = years.get(year);
      bin.total++;
      if (chosen.has(row)) bin.count++;
      else bin.remaining.push(row);
    }
    // Cover sparse years first, then distribute slots proportionally, counting
    // mandatory records against their own year's quota. Red edges take priority.
    const target = Math.round(rows.length/3);
    while (chosen.size<target) {
      let best;
      for (const bin of years.values()) {
        if (bin.count===bin.total) continue;
        if (!best || bin.count*best.total < best.count*bin.total) best = bin;
      }
      chosen.add(best.remaining.shift());
      best.count++;
    }
    return chosen;
  }

  function select(records) {
    const institutions = new Set(records.flatMap(row=>row.bridges.map(actor=>actor.id)));
    const patents = sampleKind(records.filter(row=>row.kind==='patent'),institutions);
    const papers = sampleKind(records.filter(row=>row.kind==='paper'),institutions);
    return records.filter(row=>patents.has(row) || papers.has(row));
  }

  const api = {select};
  if (typeof module!=='undefined' && module.exports) module.exports = api;
  else root.ScienceSample = api;
})(globalThis);
