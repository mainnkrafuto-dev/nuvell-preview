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
 const sample=fixtures[0],q=Uint8Array.from(sample.query),publicRef=Uint8Array.from(sample.references[0].rgb);
 const b=NuvellRecognitionPrecision.backgroundMask(publicRef);
 if(b){for(const mode of ['tile','verify']){const value=NuvellRecognitionPrecision.scoreBackground(cv,q,publicRef,mode,b);assert.ok(value===null||Number.isFinite(value))}}
 console.log('Precision parity:',fixtures.length,'pairs x modes:',compared,'max score error:',max);
})().catch(e=>{console.error(e);process.exitCode=1});
