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
const stats=api.beginBatch(new WeakSet([q]));try{assert.deepEqual(api.rankRGB(g,q,t.width,t.height,30),baseline.slice(0,30));assert.deepEqual(api.rankRGB(g,q,t.width,t.height,g.refs.length),baseline);assert.ok(stats.horizontalHits>0);if(t.width===106&&t.height===106)assert.equal(stats.rankCacheHits,1)}finally{api.endBatch()}
console.log('Browser coarse parity:',tests.length,'max direct score error:',max,'minimum RGB top30 overlap:',minOverlap);
})().catch(e=>{console.error(e);process.exitCode=1});
