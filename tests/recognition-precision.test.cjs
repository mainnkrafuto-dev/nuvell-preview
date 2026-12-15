const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../recognition-precision.js');
(async()=>{
 const mod=require('@techstark/opencv-js');let cv;
 if(mod instanceof Promise)cv=await mod;
 else if(mod.Mat)cv=mod;
 else{await new Promise(resolve=>{mod.onRuntimeInitialized=resolve});cv=mod}
 const fixtures=JSON.parse(fs.readFileSync(path.join(process.argv[2],'precision-parity.json')));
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
 assert.ok(cacheStats.patchHits>0&&cacheStats.alignmentHits>0);assert.equal(cacheStats.patchBuilds,probes.length*3);
 console.log('Batch precision exact parity:',JSON.stringify(cacheStats));
 console.log('Precision parity:',fixtures.length,'pairs x modes:',compared,'max score error:',max);
})().catch(e=>{console.error(e);process.exitCode=1});
