const {createHash}=require('node:crypto');
function createCache({ttl=600000,limit=24}={}){
 const cache=new Map(),pending=new Map();
 return async function run(identity,work){
  const key=createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  const hit=cache.get(key);
  if(hit&&hit.until>Date.now())return {...hit.value,cacheHit:true};
  if(pending.has(key))return {...await pending.get(key),sharedRequest:true};
  const task=(async()=>{const value=await work();cache.set(key,{value,until:Date.now()+ttl});while(cache.size>limit)cache.delete(cache.keys().next().value);return value;})();
  pending.set(key,task);try{return await task;}finally{pending.delete(key);}
 };
}
module.exports={createCache};
