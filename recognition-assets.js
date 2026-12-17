/* Revision-bound public reference assets. Only local fixtures or the dedicated preview asset branch. No player data requests. */
(function(root){'use strict';
const elements={'火':'fire','水':'water','木':'wood','光':'light','闇':'dark'};
const validId=n=>Number.isSafeInteger(n)&&n>0;
const rawRoot='https://raw.githubusercontent.com/mainnkrafuto-dev/nuvell-preview/';
const sha=/^[0-9a-f]{64}$/,commit=/^[0-9a-f]{40}$/;
const remoteBase=b=>b.origin==='https://raw.githubusercontent.com'&&/^\/mainnkrafuto-dev\/nuvell-preview\/[0-9a-f]{40}\/$/.test(b.pathname)&&!b.search&&!b.hash;
const permitted=b=>b.origin===location.origin||remoteBase(b);
const opts={credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'};
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}
async function release(revision,localBase){
 if(!sha.test(revision)&&location.hostname==='mainnkrafuto-dev.github.io')throw Error('invalid catalog revision');
 if(location.hostname!=='mainnkrafuto-dev.github.io'||!location.pathname.startsWith('/nuvell-preview/'))return {base:localBase,manifest:null,runtime:null};
 const response=await fetch(rawRoot+'recognition-assets/release.json',{...opts,cache:'no-store'});
 if(!response.ok)throw Error('認識データはまだ配布されていません');
 const p=await response.json();
 if(p.schema!==1||p.revision!==revision||!commit.test(p.commit)||p.manifest?.path!=='manifest.json'||p.runtime?.js?.path!=='opencv.js'||!Array.isArray(p.runtime.wasm)||p.runtime.wasm.some(x=>!/^[-a-zA-Z0-9_.]+\.wasm$/.test(x.path)))throw Error('認識データとカタログの版が一致しません');
 const base=new URL(rawRoot+p.commit+'/');
 const manifest=parse(await verified(base,p.manifest));
 if(manifest.terminalRevision!==revision||manifest.index?.terminalRevision!==revision)throw Error('recognition revision mismatch');
 return {base,manifest,runtime:p.runtime};
}
function url(base,name){
 if(typeof name!=='string'||!/^[a-zA-Z0-9_.-]+$/.test(name)||name==='.'||name==='..')throw Error('invalid asset path');
 return new URL(name,base);
}
// Separate, disposable public-asset database. IndexedDB is supported in
// dedicated WebKit workers where CacheStorage persistence may be unavailable.
// No ownership data, settings, screenshots or scores enter this database.
const dbName='nuvell-preview-recognition-public-v2',diskBudget=256*1024*1024,diskLimit=512;
let diskPromise=null;
function disk(){
 if(!diskPromise)diskPromise=new Promise(resolve=>{
  let settled=false;const finish=db=>{if(settled){db?.close();return}settled=true;clearTimeout(timer);resolve(db)};
  const timer=setTimeout(()=>finish(null),3000);
  try{
   const q=root.indexedDB.open(dbName,1);
   q.onupgradeneeded=()=>{q.result.createObjectStore('bytes');q.result.createObjectStore('meta',{keyPath:'hash'})};
   q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>{db.close();diskPromise=null};finish(db)};
   q.onerror=q.onblocked=()=>finish(null);
  }catch(e){finish(null)}
 });
 return diskPromise;
}
function request(q){return new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
function completed(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('asset cache transaction failed'))})}
async function cached(info,metrics){
 try{
  const db=await disk();if(!db)return null;
  const bytes=await request(db.transaction('bytes').objectStore('bytes').get(info.sha256));
  if(bytes===undefined)return null;
  if(bytes instanceof Uint8Array&&bytes.length===info.bytes&&await digest(bytes)===info.sha256){if(metrics){metrics.persistentHits++;metrics.persistentHitBytes+=bytes.length}return bytes}
  if(metrics)metrics.persistentCorrupt++;
  const tx=db.transaction(['bytes','meta'],'readwrite'),done=completed(tx);tx.objectStore('bytes').delete(info.sha256);tx.objectStore('meta').delete(info.sha256);await done;
 }catch(e){if(metrics)metrics.persistentFailures++}
 return null;
}
async function store(info,bytes,metrics){
 try{
  const db=await disk();if(!db)return;
  const tx=db.transaction(['bytes','meta'],'readwrite'),done=completed(tx),meta=tx.objectStore('meta'),payload=tx.objectStore('bytes');
  // All eviction/accounting and writes occur in one serialized transaction,
  // including across tabs. Read metadata only, never load every asset body.
  const q=meta.getAll();
  q.onsuccess=()=>{
   try{
    const entries=q.result.filter(x=>x.hash!==info.sha256).sort((a,b)=>a.time-b.time||a.hash.localeCompare(b.hash));
    let total=entries.reduce((n,x)=>n+x.size,0);
    while(entries.length&&(total+bytes.length>diskBudget||entries.length>=diskLimit)){
     const x=entries.shift();total-=x.size;meta.delete(x.hash);payload.delete(x.hash);
    }
    payload.put(bytes,info.sha256);meta.put({hash:info.sha256,size:bytes.length,time:Date.now()});
   }catch(e){tx.abort()}
  };
  await done;if(metrics)metrics.persistentWrites++;
 }catch(e){if(metrics)metrics.persistentFailures++}
}
async function verified(base,info,metrics=null){
 if(!permitted(base)||!info||!Number.isSafeInteger(info.bytes)||info.bytes<1||info.bytes>64*1024*1024||!/^[0-9a-f]{64}$/.test(info.sha256))throw Error('invalid asset descriptor');
 const address=url(base,info.path),remote=remoteBase(base);
 if(remote){const hit=await cached(info,metrics);if(hit)return hit;if(metrics)metrics.persistentMisses++}
 // Immutable commit URLs can reuse the browser's HTTP cache. Still validate
 // every response byte; a stale/corrupt cached body gets one reload.
 for(let attempt=0;attempt<(remoteBase(base)?2:1);attempt++){
  const response=await fetch(address,{...opts,...(remoteBase(base)?{cache:attempt?'reload':'force-cache'}:{})});
  if(!response.ok)throw Error('asset HTTP '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length===info.bytes&&await digest(bytes)===info.sha256){if(remote)await store(info,bytes,metrics);return bytes}
  if(attempt||!remoteBase(base))throw Error(bytes.length!==info.bytes?'asset size mismatch':'asset checksum mismatch')
 }
 throw Error('asset checksum mismatch');
}
const parse=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
function decodeRGB(encoded,b){
 if(b.codec==='rgb-raw-v1'||!b.codec){if(encoded.length!==b.rawBytes)throw Error('raw reference size mismatch');return encoded}
 if(b.codec!=='rgb-predict-v1'||encoded.length!==b.dexNos.length*120*361)throw Error('invalid predictor encoding');
 const raw=new Uint8Array(b.rawBytes);
 for(let i=0;i<b.dexNos.length;i++)for(let y=0;y<120;y++){
  const src=(i*120+y)*361,dst=(i*120+y)*360,mode=encoded[src];
  if(mode>2)throw Error('invalid RGB predictor');
  for(let x=0;x<360;x++){
   const v=mode===1&&x>=3?raw[dst+x-3]:mode===2&&y>0?raw[dst+x-360]:0;
   raw[dst+x]=encoded[src+1+x]+v;
  }
 }
 return raw;
}
// One recognition batch shares verified metadata, small features and a
// bounded decoded-reference LRU. Never persist player data or cache scores.
function session(base,revision,manifest){
 if(!permitted(base)||!revision)throw Error('invalid asset session');
 const small=new Map(),blocks=new Map(),groups=new Map(),budget=48*1024*1024,groupBudget=8*1024*1024,groupLimit=2;
 const stats={assetReads:0,assetBodyBytes:0,assetReadMs:0,persistentHits:0,persistentHitBytes:0,persistentMisses:0,persistentWrites:0,persistentCorrupt:0,persistentFailures:0,smallHits:0,blockHits:0,blockMisses:0,blockEvictions:0,decodedBytes:0,peakDecodedBytes:0,decodeMs:0,groupLoads:0,groupLoadMs:0,groupBuilds:0,groupHits:0,groupEvictions:0,groupVectorBytes:0,peakGroupVectorBytes:0};
 const read=async info=>{const t=performance.now(),b=await verified(base,info,stats);stats.assetReads++;stats.assetBodyBytes+=b.length;stats.assetReadMs+=performance.now()-t;return b};
 function smallAsset(info,asJSON=false){
  const k=info.path+':'+info.sha256+':'+asJSON;
  if(small.has(k)){stats.smallHits++;return small.get(k)}
  const p=read(info).then(b=>asJSON?parse(b):b);small.set(k,p);p.catch(()=>small.delete(k));return p;
 }
 async function blockAsset(b,decode){
  const k=b.path+':'+b.sha256;
  if(blocks.has(k)){const e=blocks.get(k);blocks.delete(k);blocks.set(k,e);stats.blockHits++;return e.promise}
  stats.blockMisses++;
  // Actual engine scores references serially. Eviction also handles pending
  // blocks conservatively by reserving their full decoded size.
  while(blocks.size&&stats.decodedBytes+b.rawBytes>budget){const [old,e]=blocks.entries().next().value;blocks.delete(old);stats.decodedBytes-=e.size;stats.blockEvictions++}
  if(b.rawBytes>budget)throw Error('reference block exceeds cache budget');
  const e={size:b.rawBytes,promise:null};
  stats.decodedBytes+=e.size;stats.peakDecodedBytes=Math.max(stats.peakDecodedBytes,stats.decodedBytes);
  e.promise=(async()=>{const packed=await read(b),t=performance.now(),raw=await decode(packed);stats.decodeMs+=performance.now()-t;return raw})();
  blocks.set(k,e);e.promise.catch(()=>{if(blocks.get(k)===e){blocks.delete(k);stats.decodedBytes-=e.size}});
  return e.promise;
 }
 // The group owns immutable verified feature vectors and lookup tables,
 // not decoded RGB blocks. Keep at most two groups, with an independent
 // byte cap on the vector payload (JS object overhead is not included).
 // No cross-session sharing or bypass of initial checksum validation.
 async function loadGroup(element){
  const t=performance.now();stats.groupLoads++;
  try{
   if(groups.has(element)){const e=groups.get(element);groups.delete(element);groups.set(element,e);stats.groupHits++;return e.value}
   const value=await load(base,element,revision,manifest,shared);stats.groupBuilds++;
   let bytes=0;for(const r of value.gallery.refs)for(const v of [r.main,r.inner])bytes+=v.raw.byteLength+v.normalized.byteLength;
   if(bytes<=groupBudget){
    while(groups.size&&(groups.size>=groupLimit||stats.groupVectorBytes+bytes>groupBudget)){const [old,e]=groups.entries().next().value;groups.delete(old);stats.groupVectorBytes-=e.bytes;stats.groupEvictions++}
    // A caller may have concurrently loaded this same group. The engine
    // normally loads serially, but account for replacement explicitly.
    if(groups.has(element)){stats.groupVectorBytes-=groups.get(element).bytes;groups.delete(element)}
    groups.set(element,{value,bytes});stats.groupVectorBytes+=bytes;stats.peakGroupVectorBytes=Math.max(stats.peakGroupVectorBytes,stats.groupVectorBytes);
   }
   return value;
  }finally{stats.groupLoadMs+=performance.now()-t}
 }
 const shared={base,revision,manifest,smallAsset,blockAsset,stats,load:loadGroup};
 return shared;
}
async function load(base,element,revision,manifest=null,shared=null){
 if(!permitted(base)||!elements[element]||typeof revision!=='string'||!revision)throw Error('invalid asset request');
 if(!manifest&&remoteBase(base))throw Error('remote manifest must be verified');
 let m=manifest;
 if(!m){const res=await fetch(url(base,'manifest.json'),{...opts,cache:'no-store'});if(!res.ok)throw Error('manifest unavailable');m=await res.json()}
 const key=elements[element]+'-gacha';
 if(m.schema!==1||m.terminalRevision!==revision||m.index?.terminalRevision!==revision)throw Error('recognition revision mismatch');
 const shard=m.shards?.find(s=>s.key===key),blocks=m.blocks?.[key];
 if(!shard||!Array.isArray(blocks)||!blocks.length)throw Error('missing attribute pack');
 const small=(info,json=false)=>shared?shared.smallAsset(info,json):verified(base,info).then(b=>json?parse(b):b);
 const [rows,pairs,features]=await Promise.all([small(m.metadata,true),small(m.risk,true),small({path:shard.features,sha256:shard.sha256,bytes:shard.count*1296})]);
 if(!Array.isArray(rows)||rows.some(r=>!validId(r.dexNo)))throw Error('invalid metadata');
 const byDex=new Map(rows.map(r=>[r.dexNo,r]));
 if(byDex.size!==rows.length)throw Error('duplicate catalog identity');
 const eligible=rows.filter(r=>r.element===element&&r.acquisition==='gacha'),ids=new Set(eligible.map(r=>r.dexNo));
 if(shard.rows.length!==ids.size||new Set(shard.rows.map(r=>r.dexNo)).size!==ids.size||shard.rows.some(r=>!ids.has(r.dexNo)))throw Error('gallery coverage mismatch');
 // Use authenticated metadata, not duplicate manifest row fields.
 const ordered=shard.rows.map((r,i)=>({...byDex.get(r.dexNo),offset:i*1296}));
 const gallery=await root.NuvellRecognitionCoarse.verifiedGallery(m.index,element,ordered,features);
 const lookup=new Map();
 for(const b of blocks){
  if(!Array.isArray(b.dexNos)||!b.dexNos.length||b.dexNos.length>64||b.rawBytes!==b.dexNos.length*43200||!['rgb-raw-v1','rgb-predict-v1'].includes(b.codec)||b.encodedBytes!==(b.codec==='rgb-predict-v1'?b.dexNos.length*120*361:b.rawBytes)||!/^[0-9a-f]{64}$/.test(b.rawSha256))throw Error('invalid reference block');
  b.dexNos.forEach((n,i)=>{if(!ids.has(n)||lookup.has(n))throw Error('invalid reference coverage');lookup.set(n,{block:b,index:i})});
 }
 if(lookup.size!==ids.size)throw Error('incomplete reference coverage');
 if(!Array.isArray(pairs))throw Error('invalid risk graph');
 const neighbors=Object.create(null);
 for(const pair of pairs){if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||pair.some(n=>!byDex.has(n)))throw Error('invalid risk pair');
  if(pair.every(n=>ids.has(n))){for(const [a,b] of [pair,[pair[1],pair[0]]]){(neighbors[a]??=[]).push(b)}}}
 // One attribute at a time; cache decompressed blocks for the current worker session.
 const cache=new Map();
 async function getReference(n){
  const entry=lookup.get(n);if(!entry)throw Error('reference outside gallery');
  const b=entry.block;
  const decode=async packed=>{
    const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader=stream.getReader(),out=new Uint8Array(b.encodedBytes);let offset=0;
    try{for(;;){const r=await reader.read();if(r.done)break;if(offset+r.value.length>out.length)throw Error('reference block overflow');out.set(r.value,offset);offset+=r.value.length}}
    finally{await reader.cancel().catch(()=>{})}
    if(offset!==out.length)throw Error('reference block size mismatch');const raw=decodeRGB(out,b);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==b.rawSha256)throw Error('decoded reference checksum mismatch');return raw};
  let raw;
  if(shared)raw=await shared.blockAsset(b,decode);
  else{if(!cache.has(b.path)){const pending=verified(base,b).then(decode);cache.set(b.path,pending);pending.catch(()=>cache.delete(b.path))}raw=await cache.get(b.path)}
  return raw.subarray(entry.index*43200,(entry.index+1)*43200);
 }
 return {gallery,rows,neighbors,getReference};
}
root.NuvellRecognitionAssets=Object.freeze({load,release,verified,session});
})(globalThis);
