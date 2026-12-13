const fs=require('node:fs'),path=require('node:path');
const out=path.resolve('_site');fs.mkdirSync(out,{recursive:true});
const target=path.join(out,'nev');fs.mkdirSync(target,{recursive:true});
for(const name of ['green.bundle.js','green.bundle.js.LICENSE.txt','green-view.js','graphs.html','graphs.js','graphs.css','index.html','style.css','model.js','d3.min.js','industry.js','app.js','china-provinces.json','interaction-recorder.js','interaction-ui.js']){
 let content=fs.readFileSync(path.join('demo/nev',name),'utf8');
 if(name==='index.html')content=content.replaceAll('/nev/','./').replace('<a href="/index.html">原始数据画布 ↗</a>','<span>静态演示版</span>');
 if(name==='app.js')content=content.replaceAll("fetch('/nev/","fetch('./");
 fs.writeFileSync(path.join(target,name==='index.html'?'patents.html':name),content);
}
for(const name of ['science.html','science.js','science.css','science-layout.js','science-provinces.json','science-stages.json','science-history.js','science-sample.js','science-companies.js','science-libra.js','libra.bundle.js']){
 fs.copyFileSync(path.join('demo/nev',name),path.join(target,name));
}
for(const alias of ['index.html','science-libra.html']){
 fs.copyFileSync(path.join(target,'science.html'),path.join(target,alias));
}
for(const name of ['science.json','paper-extension.json','bridge.json','patent-extra.json']){
 fs.copyFileSync(path.join('data-derived/nev/science-public',name),path.join(target,name));
}
fs.copyFileSync('data-derived/nev/demo-listed-3000-v1/demo-data.json',path.join(target,'data.json'));
for(const version of ['300','3000'])fs.copyFileSync(`data-derived/nev/demo-listed-${version}-v1/demo-data.json`,path.join(target,`data-${version}.json`));
fs.appendFileSync(path.join(target,'app.js'),`
// GitHub Pages has no Node API backend.
assistantPanel.innerHTML='<h2>静态演示版</h2><p>三个视图及本地筛选可用。AI 搜索、报告和交互意图分析需运行本地 Node 服务。</p>';
`);
// Omit the server-dependent interaction recording UI in this static build.
let html=fs.readFileSync(path.join(target,'patents.html'),'utf8').replace('<script src="./interaction-ui.js"></script>','');
fs.writeFileSync(path.join(target,'patents.html'),html);
fs.writeFileSync(path.join(out,'index.html'),'<meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./nev/"><a href="./nev/">打开双链观测台</a>');
fs.writeFileSync(path.join(out,'.nojekyll'),'');
// Check relative URLs on a project Pages site, including lazy imports and workers.
for(const file of ['index.html','science.html','science-libra.html','patents.html','science.js','science-libra.js','science-layout.js']){
 const source=fs.readFileSync(path.join(target,file),'utf8');
 for(const [,asset] of source.matchAll(/(?:src=|href=|d3\.json\(|new Worker\(|importScripts\(|import\(|from )['"]([^'"]+)['"]/g)){
  if(asset.startsWith('/') || !fs.existsSync(path.join(target,asset)))throw Error(file+' unresolved asset '+asset);
 }
}
console.log('Built GitHub Pages static demo');
