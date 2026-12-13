'use strict';
// Rebuild with node scripts/build-science-provinces.cjs from the local OpenAlex archives.
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const source = path.resolve(__dirname,'../data-derived/nev/science-v1');
const target = path.resolve(__dirname,'../demo/nev/science-provinces.json');
const places = new Map();
for (const line of [
  '北京市 beijing','天津市 tianjin','上海市 shanghai','重庆市 chongqing',
  '河北省 hebei shijiazhuang baoding tangshan','山西省 shanxi taiyuan',
  '内蒙古自治区 inner-mongolia hohhot','辽宁省 liaoning shenyang dalian',
  '吉林省 jilin changchun','黑龙江省 heilongjiang harbin',
  '江苏省 jiangsu nanjing wuxi changzhou xuzhou nantong yangzhou',
  '浙江省 zhejiang hangzhou ningbo wenzhou jiaxing','安徽省 anhui hefei wuhu',
  '福建省 fujian xiamen','江西省 jiangxi nanchang',
  '山东省 shandong jinan qingdao yantai','河南省 henan zhengzhou luoyang',
  '湖北省 hubei wuhan','湖南省 hunan changsha zhuzhou',
  '广东省 guangdong guangzhou shenzhen zhuhai dongguan foshan',
  '广西壮族自治区 guangxi nanning guilin','海南省 hainan haikou',
  '四川省 sichuan chengdu mianyang','贵州省 guizhou guiyang',
  '云南省 yunnan kunming','西藏自治区 tibet lhasa','陕西省 shaanxi xian',
  '甘肃省 gansu lanzhou','青海省 qinghai xining','宁夏回族自治区 ningxia yinchuan',
  '新疆维吾尔自治区 xinjiang urumqi'
]) {
  const [name,...keys] = line.split(' ');
  for (const key of keys) places.set(key.replace('-',' '),name);
}

function inferProvinces(raw) {
  // Require a separate country field and whole address fields. Never match a university name.
  const fields = raw.toLowerCase().replace(/[’']/g,'').split(/[,，]/).map(s=>s.trim());
  if (!/^(?:p\.?\s*r\.?\s*|peoples republic of )?china\.?$/.test(fields.pop())) return [];
  const result = [];
  for (const field of fields) {
    const key = field.replace(/\b\d{6}\b/g,'').trim().replace(/ (?:city|province|municipality)$/,'');
    if (places.has(key)) result.push(places.get(key));
  }
  return result;
}

function build() {
  const evidence = new Map();
  const works = new Set();
  for (const file of ['science.json','paper-extension.json']) {
    const data = JSON.parse(fs.readFileSync(path.join(source,file)));
    for (const row of data.institutions) {
      if (row.country_code==='CN') evidence.set(row.id,new Set());
    }
    for (const paper of data.papers) works.add(paper.id);
  }
  for (const dir of ['source','extended-source']) {
    for (const file of fs.readdirSync(path.join(source,dir)).filter(f=>f.endsWith('.json.gz'))) {
      const archive = JSON.parse(gunzipSync(fs.readFileSync(path.join(source,dir,file))));
      for (const paper of archive.results) {
        if (!works.has(paper.id)) continue;
        for (const author of paper.authorships) {
          for (const affiliation of author.affiliations || []) {
            const ids = affiliation.institution_ids || [];
            if (ids.length!==1 || !evidence.has(ids[0])) continue;
            for (const province of inferProvinces(affiliation.raw_affiliation_string || '')) {
              evidence.get(ids[0]).add(province);
            }
          }
        }
      }
    }
  }
  const rows = [...evidence].filter(([,values])=>values.size===1)
    .map(([id,values])=>[id,[...values][0]]).sort();
  fs.writeFileSync(target,JSON.stringify(Object.fromEntries(rows),null,2)+'\n');
  console.log({located:rows.length,conflicts:[...evidence.values()].filter(s=>s.size>1).length,total:evidence.size});
}
if (require.main===module) build();
module.exports = {inferProvinces};
