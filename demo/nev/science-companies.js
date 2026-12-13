'use strict';

(function(root) {
  // Use the source company IDs and patent IDs, never other co-applicants.
  function prepare(sample, patents, company) {
    const companies = new Map(sample.companies.map(c=>[c.company_id,c]));
    const works = new Map(sample.patents.map(p=>[String(p.patent_id),patents.get(p.application_number)]));
    const pairs = new Map();
    for (const row of sample.company_relations || []) {
      if (row.relation !== 'subsidiary_of') continue;
      const from = companies.get(row.source_company_id);
      const to = companies.get(row.target_company_id);
      if (!from || !to || from.name===to.name) continue;
      for (const record of row.evidence || []) {
        const patent = works.get(String(record.patent_id));
        if (!patent) continue;
        const key = JSON.stringify([from.name,to.name]);
        if (!pairs.has(key)) {
          const child = company(from.name), parent = company(to.name);
          pairs.set(key,{child,parent,stock:to.stock_code,evidence:[]});
        }
        const pair = pairs.get(key);
        pair.evidence.push({patent,source:record.source_record_id});
        patent.companySearch = [patent.companySearch,from.name,to.name,to.stock_code]
          .filter(Boolean).join(' ').toLowerCase();
      }
    }
    return [...pairs.values()];
  }

  function scope(pairs, works) {
    const visible = new Set(works);
    const links = [], byCompany = new Map();
    for (const pair of pairs) {
      const evidence = pair.evidence.filter(e=>visible.has(e.patent));
      if (!evidence.length) continue;
      const link = {...pair,evidence};
      links.push(link);
      for (const actor of [link.child,link.parent]) {
        if (!byCompany.has(actor)) byCompany.set(actor,[]);
        byCompany.get(actor).push(link);
      }
    }
    return {links,byCompany};
  }

  const api = {prepare,scope};
  if (typeof module!=='undefined' && module.exports) module.exports = api;
  else root.ScienceCompanies = api;
})(globalThis);
