const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');require('../recognition-coarse.js');
const api=globalThis.NuvellRecognitionCoarse;
const root=process.argv[2],manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),tests=JSON.parse(fs.readFileSync(path.join(root,'browser-parity.json')));
const elements={'火':'fire','水':'water','木':'wood','光':'light','闇':'dark'};
(async()=>{
let max=0,minOverlap=30;
for(const t of tests){
 const shard=manifest.shards.find(s=>s.key===elements[t.element]+'-gacha');
 const rows=JSON.parse(fs.readFileSync(path.join(root,shard.metadata))),bytes=new Uint8Array(fs.readFileSync(path.join(root,shard.features)));
 const g=await api.verifiedGallery(manifest,t.element,rows,bytes);
 const direct=api.rankFeatures(g,t.features),rgb=api.rankRGB(g,Uint8Array.from(t.rgb),t.width,t.height);
 const scores=new Map(direct.map(x=>[x.dexNo,x.coarse]));
 assert.equal(direct[0].dexNo,t.ranked[0].dexNo);
 for(const x of t.ranked)if(scores.has(x.dexNo)){const e=Math.abs(scores.get(x.dexNo)-x.coarse);max=Math.max(max,e);assert.ok(e<.0002,'feature score drift '+e)}
 const expected=new Set(t.ranked.map(x=>x.dexNo)),overlap=rgb.filter(x=>expected.has(x.dexNo)).length;minOverlap=Math.min(minOverlap,overlap);
 assert.equal(rgb[0].dexNo,t.ranked[0].dexNo);assert.ok(overlap>=27,'RGB ranking drift '+overlap);
 assert.ok(rgb.every(x=>rows.some(r=>r.dexNo===x.dexNo)));
 const bad=bytes.slice();bad[0]^=1;await assert.rejects(api.verifiedGallery(manifest,t.element,rows,bad));
}
const t=tests[0],shard=manifest.shards.find(s=>s.key===elements[t.element]+'-gacha'),rows=JSON.parse(fs.readFileSync(path.join(root,shard.metadata))),bytes=new Uint8Array(fs.readFileSync(path.join(root,shard.features))),g=await api.verifiedGallery(manifest,t.element,rows,bytes),q=Uint8Array.from(t.rgb);
const baseline=api.rankFeatures(g,api.variants(g.rect).map(rect=>api.resizeCrop(q,t.width,t.height,rect)),g.refs.length);
// Independent scalar accumulation oracle for the complete gallery, not
// just the first 30. Every score and sort order must remain identical.
const source=fs.readFileSync(path.join(__dirname,'../recognition-coarse.js'),'utf8');
const signature="function dot(a,b){let s=0,i=0;";
const start=source.indexOf(signature),end=source.indexOf("\nfunction createGallery(",start);
assert.ok(start>=0&&end>start);
const scalarSource=source.slice(0,start)+"function dot(a,b){let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s}"+source.slice(end);
const isolated={};new Function("globalThis",scalarSource)(isolated);
assert.deepEqual(baseline,isolated.NuvellRecognitionCoarse.rankFeatures(g,api.variants(g.rect).map(rect=>api.resizeCrop(q,t.width,t.height,rect)),g.refs.length));
console.log('Unrolled coarse accumulation exact full-gallery parity:',g.refs.length);
const stats=api.beginBatch(new WeakSet([q]));try{assert.deepEqual(api.rankRGB(g,q,t.width,t.height,30),baseline.slice(0,30));assert.deepEqual(api.rankRGB(g,q,t.width,t.height,g.refs.length),baseline);assert.ok(stats.horizontalHits>0);if(t.width===106&&t.height===106)assert.equal(stats.rankCacheHits,1)}finally{api.endBatch()}
// Independent original separable interpolation implementation. No
// packed coefficients or shared horizontal buffers in the oracle.
function legacyWeights(start,end,size){
 const scale=(end-start)/size,support=Math.max(1,scale),out=[];
 for(let i=0;i<size;i++){const center=start+(i+.5)*scale;let sum=0;const a=[];
  for(let j=Math.max(start,Math.floor(center-support+.5));j<Math.min(end,Math.floor(center+support+.5));j++){const v=Math.max(0,1-Math.abs(j+.5-center)/support);if(v){a.push([j,v]);sum+=v}}
  out.push(a.map(([j,v])=>[j,v/sum]));
 }return out
}
function legacy(q,width,height,rect){
 const round=x=>{const f=Math.floor(x);return x-f===.5?f+(f%2):Math.round(x)};
 const [x0,y0,x1,y1]=rect.map((x,i)=>round(x*(i%2?height:width))),wx=legacyWeights(x0,x1,12),wy=legacyWeights(y0,y1,12);
 const tmp=new Uint8Array((y1-y0)*36),out=new Uint8Array(432);
 for(let y=y0;y<y1;y++)for(let x=0;x<12;x++)for(let c=0;c<3;c++){let v=0;for(const [j,a] of wx[x])v+=q[(y*width+j)*3+c]*a;tmp[(y-y0)*36+x*3+c]=Math.round(v)}
 for(let y=0;y<12;y++)for(let x=0;x<36;x++){let v=0;for(const [j,a] of wy[y])v+=tmp[(j-y0)*36+x]*a;out[y*36+x]=Math.round(v)}
 return out
}
let seed=1234,checks=0;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24};
for(const [width,height] of [[106,106],[64,64],[81,95],[120,120],[707,106]])for(let i=0;i<3;i++){
 const rgb=Uint8Array.from({length:width*height*3},rng),cache=new Map();
 for(const rect of api.variants(g.rect)){const expected=legacy(rgb,width,height,rect);assert.deepEqual(api.resizeCrop(rgb,width,height,rect),expected);assert.deepEqual(api.resizeCrop(rgb,width,height,rect,cache),expected);checks+=2}
}
console.log('Packed interpolation exact feature parity:',checks);
// Full-gallery exact SIMD parity, including the actual catalog fixture,
// all variants, constant crops and near-tied/duplicate features.
const screen=await api.createScreening(fs.readFileSync(path.join(__dirname,'../recognition-coarse-screen.wasm')));
let exactQueries=0;
for(const item of tests){
 const shard=manifest.shards.find(s=>s.key===elements[item.element]+'-gacha'),rows=JSON.parse(fs.readFileSync(path.join(root,shard.metadata))),bytes=new Uint8Array(fs.readFileSync(path.join(root,shard.features))),gallery=await api.verifiedGallery(manifest,item.element,rows,bytes);
 const rgb=Uint8Array.from(item.rgb),features=api.variants(gallery.rect).map(rect=>api.resizeCrop(rgb,item.width,item.height,rect));
 const modified=features[0].slice();modified[0]=Math.min(255,modified[0]+1);
 const cases=[features,[features[0],features[0].slice(),modified],[new Uint8Array(432),new Uint8Array(432).fill(255)],features.slice().reverse()];
 for(const q of cases){
  const expected=api.rankFeatures(gallery,q,gallery.refs.length);
  api.beginBatch(null,screen);try{assert.deepEqual(api.rankFeatures(gallery,q,gallery.refs.length),expected);exactQueries++}finally{api.endBatch()}
 }
}
assert.equal(screen.stats.scalarFallbacks,0);
assert.ok(screen.stats.parityChecks>0);
console.log('Coarse SIMD complete-gallery exact score and order parity:',exactQueries,'queries',screen.stats);
console.log('Browser coarse parity:',tests.length,'max direct score error:',max,'minimum RGB top30 overlap:',minOverlap);
})().catch(e=>{console.error(e);process.exitCode=1});
