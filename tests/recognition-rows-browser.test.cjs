const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
require('../recognition-rows.js');
(async()=>{
 const mod=require('@techstark/opencv-js');let cv;
 if(mod instanceof Promise)cv=await mod;else if(mod.Mat)cv=mod;else{await new Promise(resolve=>{mod.onRuntimeInitialized=resolve});cv=mod}
 const base=process.argv[2],f=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'))),images=[0,1].map(i=>({width:f.width,height:f.height,rgb:new Uint8Array(fs.readFileSync(path.join(base,'frame'+i+'.rgb')))}));
 const r=NuvellRecognitionRows.select(cv,images,f.geometry,f.count,f.occlusions);
 assert.equal(r.crops.length,f.count);assert.deepEqual(r.held,f.held);assert.equal(r.observationCount,f.observationCount);
 assert.deepEqual(r.provenance,f.provenance);
 for(let i=0;i<r.crops.length;i++)if(r.crops[i])assert.deepEqual(r.crops[i],new Uint8Array(fs.readFileSync(path.join(base,'crop'+i+'.rgb'))));
 assert.equal(r.held.includes(1),true);
 assert.throws(()=>NuvellRecognitionRows.select(cv,[images[0]],f.geometry,f.count,[[]]),/coverage/);
 const blank={...images[1],rgb:new Uint8Array(images[1].rgb.length)};
 assert.throws(()=>NuvellRecognitionRows.select(cv,[images[0],blank],f.geometry,f.count,[[],[]]),/phase|overlap/);
 assert.equal(r.autoRegister,false);
 console.log('Row alignment Python/WASM parity:',r.crops.length,'physical slots,',r.observationCount,'observations,',r.held.length,'held');
})().catch(e=>{console.error(e);process.exitCode=1});
