// Compare actual shipped coarse SIMD, scalar oracle and candidate across
// every public fixture and complete attribute gallery. No player data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
require('../recognition-coarse.js');const api=globalThis.NuvellRecognitionCoarse;
const root=process.argv[2],manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),tests=JSON.parse(fs.readFileSync(path.join(root,'browser-parity.json')));
const elements={'火':'fire','水':'water','木':'wood','光':'light','闇':'dark'};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nuvell-coarse-seed-'));
 try{
 const file=path.join(dir,'candidate.wasm');
 cp.execFileSync('clang',['--target=wasm32','-O3','-nostdlib','-ffp-contract=off','-fno-fast-math','-msimd128','-DUSE_SIMD','-DNUVELL_SEEDED_SCREEN','-Wl,--no-entry','-Wl,--export=refs_ptr','-Wl,--export=queries_ptr','-Wl,--export=ref_meta_ptr','-Wl,--export=query_meta_ptr','-Wl,--export=out_ptr','-Wl,--export=rank','-Wl,--initial-memory=5242880','-Wl,--max-memory=5242880','-Wl,--strip-all','tools/recognition-coarse-screen.c','-o',file],{stdio:'inherit'});
 const bytes=fs.readFileSync(file),digest=crypto.createHash('sha256').update(bytes).digest('hex');
 const source=fs.readFileSync('recognition-coarse.js','utf8'),hash='5681a2947388399f0834bfc7ed4609aec463cfbc405a7aeb01edc91052244507';assert.equal(source.split(hash).length,2);
 const isolated={crypto:globalThis.crypto};new Function('globalThis',source.replace(hash,digest))(isolated);
 const old=await api.createScreening(fs.readFileSync('recognition-coarse-screen.wasm')),next=await isolated.NuvellRecognitionCoarse.createScreening(bytes);
 const shippedBytes=fs.readFileSync('recognition-coarse-seeded.wasm');assert.equal(crypto.createHash('sha256').update(shippedBytes).digest('hex'),'c02af5c5f69f214466ff951e1ddf5eb033c28ce710e548d5713710f360185f6f');const shipped=await api.createScreening(shippedBytes,'simd-seeded');
 let count=0,queries=0;const timings=[[],[],[]];
 let seed=789;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24};
 for(const t of tests){
  const shard=manifest.shards.find(s=>s.key===elements[t.element]+'-gacha'),rows=JSON.parse(fs.readFileSync(path.join(root,shard.metadata))),g=await api.verifiedGallery(manifest,t.element,rows,new Uint8Array(fs.readFileSync(path.join(root,shard.features))));
  const features=t.features.map(x=>Uint8Array.from(x)),modified=features[0].slice();modified[0]^=1;
  const cases=[features,features.slice().reverse(),[features[0],features[0].slice(),modified],[new Uint8Array(432),new Uint8Array(432).fill(255)],Array.from({length:150},()=>Uint8Array.from({length:432},rng))];
  const expected=cases.map(q=>api.rankFeatures(g,q,g.refs.length));
  for(const [i,screen] of [old,next,shipped].entries()){
   api.beginBatch(null,screen);try{
    for(let j=0;j<cases.length;j++){const start=screen.stats.kernelMs;assert.deepEqual(api.rankFeatures(g,cases[j],g.refs.length),expected[j]);if(j<2)timings[i].push(screen.stats.kernelMs-start);count+=g.refs.length;queries++}
   }finally{api.endBatch()}
  }
 }
 assert.equal(old.stats.scalarFallbacks,0);assert.equal(next.stats.scalarFallbacks,0);assert.equal(shipped.stats.scalarFallbacks,0);assert.ok(shipped.stats.parityChecks>0);assert.ok(next.stats.parityChecks>0);
 const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
 fs.copyFileSync(file,path.join(root,'coarse-seeded-candidate.wasm'));
 console.log('Seeded coarse exact scores',JSON.stringify({count,queries,medianMs:timings.map(median),sha256:digest,bytes:bytes.length}));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
