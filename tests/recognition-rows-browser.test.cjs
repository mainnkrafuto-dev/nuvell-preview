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
 const g={xs:[10,40,70,100,130],patch:[5,5,20,20],pitch:30,icon_size:25,top:0,bottom:100},width=160,height=100;
 let seed=71;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24};
 const a={width,height,rgb:Uint8Array.from({length:width*height*3},rand)},b={width,height,rgb:new Uint8Array(width*height*3)};
 b.rgb.set(a.rgb.subarray(30*width*3),0);
 const first=NuvellRecognitionRows.phaseOverlap(a,b,0,g,15,0);
 assert.equal(first.offset,-30);assert.equal(first.matchedRows,2);
 for(let i=0;i<10;i++)assert.deepEqual(NuvellRecognitionRows.phaseOverlap(a,b,0,g,15,0),first);
 assert.throws(()=>NuvellRecognitionRows.phaseOverlap(a,{...b,rgb:new Uint8Array(b.rgb.length)},0,g,15,0),/overlap/);
 const corrupted={...b,rgb:Uint8Array.from(b.rgb)};
 // One column is unrecognizable even though the other four match.
 for(let y=0;y<height;y++)for(let x=130;x<155;x++)for(let c=0;c<3;c++)corrupted.rgb[(y*width+x)*3+c]=rand();
 const recovered=NuvellRecognitionRows.robustOverlap(a,corrupted,0,g,15,0);
 assert.equal(recovered.offset,-30);assert.equal(recovered.matchedRows,2);assert.equal(recovered.matchedColumns,4);
 for(let i=0;i<10;i++)assert.deepEqual(NuvellRecognitionRows.robustOverlap(a,corrupted,0,g,15,0),recovered);
 assert.throws(()=>NuvellRecognitionRows.robustOverlap(a,{...b,rgb:new Uint8Array(b.rgb.length)},0,g,15,0),/overlap/);
 console.log('Row alignment Python/WASM parity:',r.crops.length,'physical slots,',r.observationCount,'observations,',r.held.length,'held');
})().catch(e=>{console.error(e);process.exitCode=1});
