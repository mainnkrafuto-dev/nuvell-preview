const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../recognition-precision.js');
(async()=>{
 const mod=require('@techstark/opencv-js');let cv;
 if(mod instanceof Promise)cv=await mod;
 else if(mod.Mat)cv=mod;
 else{await new Promise(resolve=>{mod.onRuntimeInitialized=resolve});cv=mod}
 const fixtures=JSON.parse(fs.readFileSync(path.join(process.argv[2],'precision-parity.json')));
 // Exact arithmetic regression against the previous channel-by-channel loop.
 const vm=require('node:vm'),src=fs.readFileSync(path.join(__dirname,'../recognition-precision.js'),'utf8');
 const ctx=vm.createContext({});vm.runInContext(src.replace('Object.freeze({score,','Object.freeze({corr,corrPair,visible,held,heldFlags,retry,retryHeld,retryHeldFlags,score,'),ctx);
 const fast=ctx.NuvellRecognitionPrecision.corr;
 function original(a,b,indices,valid,min){
  let n=0,s=0,t=0,ss=0,tt=0,st=0,d=0;
  for(const i of indices)if(valid[i]){
   for(let c=0;c<3;c++){const u=a[3*i+c],v=b[3*i+c];n++;s+=u;t+=v;ss+=u*u;tt+=v*v;st+=u*v;d+=(u-v)**2}
  }
  if(n<3*min)return null;
  return [(st-s*t/n)/(Math.sqrt(Math.max(0,ss-s*s/n)*Math.max(0,tt-t*t/n))+1e-6),Math.sqrt(d/n)];
 }
 let seed=91837;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24};
 const indices=Array.from({length:5500},(_,i)=>i+1000);let checks=0;
 for(let j=0;j<48;j++){
  const q=Uint8Array.from({length:33708},rand),r=Uint8Array.from({length:33708},rand),valid=Uint8Array.from({length:11236},()=>rand()>35?1:0);
  const masks=Array.from({length:20},(_,k)=>Array.from({length:324},(_,i)=>(k%5*18+12+i%18)+(10+Math.floor(k/5)*18+Math.floor(i/18))*106));masks.push(indices);
  for(const m of masks){assert.equal(JSON.stringify(fast(q,r,m,valid,130)),JSON.stringify(original(q,r,m,valid,130)));checks++}
 }
 const flat=new Uint8Array(33708).fill(255),zero=new Uint8Array(33708),valid=new Uint8Array(11236).fill(1);
 for(const b of [flat,zero])for(const min of [1,6000])assert.equal(JSON.stringify(fast(flat,b,indices,valid,min)),JSON.stringify(original(flat,b,indices,valid,min)));
 console.log('Exact RGB correlation parity:',checks,'random mask comparisons');
 const internals=ctx.NuvellRecognitionPrecision;let pairChecks=0;
 for(let i=0;i<100;i++){
  const q=Uint8Array.from({length:33708},rand),r=Uint8Array.from({length:33708},rand),v=Uint8Array.from({length:11236},()=>rand()>(i%4)*75?1:0);
  for(const [all,subset,flags,min] of [[internals.visible,internals.held,internals.heldFlags,700],[internals.retry,internals.retryHeld,internals.retryHeldFlags,500]]){
   assert.equal(JSON.stringify(internals.corrPair(q,r,all,flags,v,min)),JSON.stringify([original(q,r,subset,v,min),original(q,r,all,v,1)]));pairChecks++;
  }
 }
 for(const r of [flat,zero])for(const [all,subset,flags,min] of [[internals.visible,internals.held,internals.heldFlags,700],[internals.retry,internals.retryHeld,internals.retryHeldFlags,500]]){assert.equal(JSON.stringify(internals.corrPair(flat,r,all,flags,valid,min)),JSON.stringify([original(flat,r,subset,valid,min),original(flat,r,all,valid,1)]));pairChecks++}
 console.log('Fused held/full exact parity:',pairChecks);

 let max=0,compared=0;
 for(const f of fixtures){
  const q=Uint8Array.from(f.query),scores=[];
  for(const r of f.references){
   const ref=Uint8Array.from(r.rgb),row={dexNo:r.dexNo};
   for(const mode of ['tile','verify','retry']){
    row[mode]=NuvellRecognitionPrecision.score(cv,q,ref,mode);
    const e=Math.abs(row[mode]-r[mode]);max=Math.max(max,e);compared++;
    assert.ok(e<=.015,mode+' score drift '+e+' dex '+r.dexNo);
   }
   scores.push(row);
  }
  for(const mode of ['tile','verify','retry']){
   const expected=[...f.references].sort((a,b)=>b[mode]-a[mode])[0],actual=[...scores].sort((a,b)=>b[mode]-a[mode])[0];
   assert.equal(actual.dexNo,expected.dexNo,'precision winner drift');
   assert.equal(actual[mode]>=.85,expected[mode]>=.85,'strict score threshold drift');
  }
 }
 // Synthetic opaque reference: large near-white region at the inner frame
 // edge can be ignored, a small white highlight / isolated region cannot.
 const ref=new Uint8Array(120*120*3).fill(80);
 for(let y=12;y<90;y++)for(let x=10;x<24;x++)ref.fill(255,(y*120+x)*3,(y*120+x)*3+3);
 for(let y=48;y<56;y++)for(let x=52;x<60;x++)ref.fill(255,(y*120+x)*3,(y*120+x)*3+3);
 const mask=NuvellRecognitionPrecision.backgroundMask(ref);
 assert.ok(mask);assert.equal(mask[30*120+15],1);assert.equal(mask[50*120+55],0);
 assert.equal(NuvellRecognitionPrecision.backgroundMask(new Uint8Array(43200).fill(255)),null);
 const fringe=NuvellRecognitionPrecision.expandMask(mask);assert.equal(fringe[30*120+9],1);assert.equal(fringe[30*120+8],0);assert.equal(fringe[50*120+55],0);assert.equal(mask[30*120+9],0);
 const sample=fixtures[0],q=Uint8Array.from(sample.query),publicRef=Uint8Array.from(sample.references[0].rgb);
 const b=NuvellRecognitionPrecision.backgroundMask(publicRef);
 if(b){for(const mode of ['tile','verify']){const value=NuvellRecognitionPrecision.scoreBackground(cv,q,publicRef,mode,b);assert.ok(value===null||Number.isFinite(value))}}
 // Batch reuse must reproduce the uncached score exactly, including masked
 // recovery. Switching queries releases the old WASM patch matrices.
 const probes=fixtures.slice(0,2).map(f=>({q:Uint8Array.from(f.query),refs:f.references.slice(0,3).map(r=>Uint8Array.from(r.rgb))}));
 const modes=['tile','verify','retry'],baseline=probes.map(({q,refs})=>refs.map(r=>modes.map(mode=>NuvellRecognitionPrecision.score(cv,q,r,mode))));
 const cacheStats=NuvellRecognitionPrecision.beginBatch(cv);
 try{for(let i=0;i<probes.length;i++){
  const {q,refs}=probes[i];
  for(let pass=0;pass<2;pass++)for(let j=0;j<refs.length;j++)for(let k=0;k<modes.length;k++)assert.equal(NuvellRecognitionPrecision.score(cv,q,refs[j],modes[k]),baseline[i][j][k]);
  for(const r of refs){const mask=NuvellRecognitionPrecision.backgroundMask(r);if(mask){const one=NuvellRecognitionPrecision.scoreBackground(cv,q,r,'verify',mask),two=NuvellRecognitionPrecision.scoreBackground(cv,q,r,'verify',mask);assert.equal(one,two)}}
 }}finally{NuvellRecognitionPrecision.endBatch()}
 assert.ok(cacheStats.patchHits>0&&cacheStats.alignmentHits>0);assert.ok(cacheStats.packedReferenceCopies>0&&cacheStats.packedCanvasCopies>0);assert.equal(cacheStats.patchBuilds,probes.length*3);assert.ok(cacheStats.templateReusedAcrossModes>0);assert.ok(cacheStats.patchByteMatches>0);assert.ok(cacheStats.preferredBand.verify.comparisons>0);
 console.log('Batch precision exact parity:',JSON.stringify(cacheStats));
 const dupStats=NuvellRecognitionPrecision.beginBatch(cv,new WeakSet([probes[0].q]));
 try{for(let pass=0;pass<2;pass++)for(let j=0;j<probes[0].refs.length;j++)for(let k=0;k<modes.length;k++)assert.equal(NuvellRecognitionPrecision.score(cv,probes[0].q,probes[0].refs[j],modes[k]),baseline[0][j][k]);assert.equal(dupStats.scoreCacheHits,probes[0].refs.length*modes.length)}finally{NuvellRecognitionPrecision.endBatch()}
 // Reverse mode ordering and cross-query isolation: same exact score as
 // uncached full search. Byte equivalence, never merely scale equality.
 const reverseStats=NuvellRecognitionPrecision.beginBatch(cv);
 try{for(const {q,refs} of probes)for(const ref of refs){
   const i=probes.findIndex(p=>p.q===q),j=refs.indexOf(ref);
   for(const mode of ['retry','verify','tile'])assert.equal(NuvellRecognitionPrecision.score(cv,q,ref,mode),baseline[i][j][modes.indexOf(mode)]);
 }}finally{NuvellRecognitionPrecision.endBatch()}
 assert.ok(reverseStats.templateReusedAcrossModes>0);
 console.log('Cross-mode exact reuse:',JSON.stringify({forward:cacheStats.templateReusedAcrossModes,reverse:reverseStats.templateReusedAcrossModes,band:cacheStats.preferredBand}));
 // Return to an earlier query after another query has released its
 // matrices; immutable numeric alignment hypotheses remain reusable.
 const retained=NuvellRecognitionPrecision.beginBatch(cv);
 try{for(const i of [0,1,0])for(let j=0;j<probes[i].refs.length;j++)for(const mode of modes)assert.equal(NuvellRecognitionPrecision.score(cv,probes[i].q,probes[i].refs[j],mode),baseline[i][j][modes.indexOf(mode)]);
 assert.ok(retained.crossQueryAlignmentHits>=probes[0].refs.length*3);assert.ok(retained.alignmentCacheBytes>0&&retained.alignmentCacheBytes<=8*1024*1024);
 assert.equal(retained.alignmentBuilds,probes.reduce((n,p)=>n+p.refs.length*3,0));
 }finally{NuvellRecognitionPrecision.endBatch()}
 console.log('Interleaved alignment reuse:',retained.crossQueryAlignmentHits);
 // Actual WASM refinement: a public source-derived query and a wrong
 // reference must both produce finite deterministic scores.
 const fineStats=NuvellRecognitionPrecision.beginBatch(cv);
 try{for(const f of fixtures.slice(0,2)){const q=Uint8Array.from(f.query);for(const r of f.references.slice(0,2)){const rgb=Uint8Array.from(r.rgb),a=NuvellRecognitionPrecision.fineScore(cv,q,rgb),b=NuvellRecognitionPrecision.fineScore(cv,q,rgb);assert.ok(Number.isFinite(a));assert.equal(a,b)}}}finally{NuvellRecognitionPrecision.endBatch()}
 assert.equal(fineStats.fine.calls,8);assert.ok(fineStats.fine.transforms>0);console.log('Fine precision WASM determinism:',JSON.stringify(fineStats.fine));
 // Direct map-level oracle for the actual deployed binary. The previous
 // scorer-only check could be masked by fallback. Test a unique translated
 // patch, every output finite, correct peak, and independently computed NCC
 // at both the correct and incorrect translations.
 const deployedBytes=fs.readFileSync(path.join(__dirname,'../recognition-ncc-experiment.wasm'));
 assert.equal(require('node:crypto').createHash('sha256').update(deployedBytes).digest('hex'),'34458733f25aa05b0a4a5e736af6455741145ea8a1671e8256e755e803784ebe');
 const {instance:deployed}=await WebAssembly.instantiate(deployedBytes),e=deployed.exports;e.init();
 const rgb=new Uint8Array(e.memory.buffer,e.ref_ptr(),104*104*3);
 let rnd=1;for(let i=0;i<rgb.length;i++){rnd=(Math.imul(rnd,1664525)+1013904223)>>>0;rgb[i]=rnd>>>24}
 const qw=48,qh=45,patch=new Uint8Array(e.memory.buffer,e.tpl_ptr(),qw*qh*3);
 for(let y=0;y<qh;y++)patch.set(rgb.subarray(((y+17)*104+23)*3,((y+17)*104+23+qw)*3),y*qw*3);
 e.prepare_ref();assert.equal(e.prepare_tpl(0,qw,qh),1);
 const n=e.match(0),map=new Float32Array(e.memory.buffer,e.out_ptr(),n),width=105-qw;
 assert.equal(n,width*(105-qh));assert.ok(map.every(Number.isFinite));
 let peak=0;for(let i=1;i<n;i++)if(map[i]>map[peak])peak=i;
 assert.equal(peak,17*width+23);assert.ok(map[peak]>.9999);
 for(const [dx,dy] of [[0,0],[23,17],[56,59],[13,21]]){
  let num=0,rv=0,tv=0;
  for(let c=0;c<3;c++){let a=0,b=0,aa=0,bb=0,ab=0;
   for(let y=0;y<qh;y++)for(let x=0;x<qw;x++){const u=rgb[((dy+y)*104+dx+x)*3+c],v=patch[(y*qw+x)*3+c];a+=u;b+=v;aa+=u*u;bb+=v*v;ab+=u*v}
   const count=qw*qh;num+=ab-a*b/count;rv+=aa-a*a/count;tv+=bb-b*b/count;
  }
  assert.ok(Math.abs(map[dy*width+dx]-num/Math.sqrt(rv*tv))<.00005,'deployed binary NCC oracle');
 }
 console.log('Deployed FFT binary oracle passed:',n,'translations; peak',map[peak]);
 require('../recognition-fft-experiment.js');
 const fft=await NuvellRecognitionFFT.create(fs.readFileSync(path.join(__dirname,'../recognition-ncc-experiment.wasm')));
 const fftBaseline=fixtures.map(f=>{const q=Uint8Array.from(f.query);return f.references.map(r=>modes.map(mode=>NuvellRecognitionPrecision.score(cv,q,Uint8Array.from(r.rgb),mode)))});
 NuvellRecognitionPrecision.beginBatch(cv,null,fft);
 try{for(let i=0;i<fixtures.length;i++){const f=fixtures[i],q=Uint8Array.from(f.query);for(let j=0;j<f.references.length;j++){const ref=Uint8Array.from(f.references[j].rgb);for(let k=0;k<modes.length;k++){const actual=NuvellRecognitionPrecision.score(cv,q,ref,modes[k]),base=fftBaseline[i][j][k];assert.ok(Math.abs(actual-base)<.0001,'deployed FFT score difference');assert.equal(actual>=.85,base>=.85)}}}}finally{NuvellRecognitionPrecision.endBatch()}
 console.log('Deployed FFT experimental parity:',JSON.stringify(fft.stats));assert.ok(fft.stats.accepted>0);
 await require('./recognition-ncc-shadow.cjs')(cv,fixtures);
 console.log('Precision parity:',fixtures.length,'pairs x modes:',compared,'max score error:',max);
})().catch(e=>{console.error(e);process.exitCode=1});
