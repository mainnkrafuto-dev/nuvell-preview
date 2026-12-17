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
 const obscured={...b,rgb:Uint8Array.from(b.rgb)};
 for(let y=0;y<height;y++)for(let x=100;x<155;x++)for(let c=0;c<3;c++)obscured.rgb[(y*width+x)*3+c]=rand();
 const three=NuvellRecognitionRows.robustOverlap(a,obscured,0,g,15,0);
 assert.equal(three.offset,-30);assert.equal(three.matchedColumns,3);
 assert.ok(three.columnEvidence.every(v=>JSON.stringify(v.columns)==='[1,2,3]'));
 for(let i=0;i<10;i++)assert.deepEqual(NuvellRecognitionRows.robustOverlap(a,obscured,0,g,15,0),three);
 const two={...obscured,rgb:Uint8Array.from(obscured.rgb)};
 for(let y=0;y<height;y++)for(let x=70;x<95;x++)for(let c=0;c<3;c++)two.rgb[(y*width+x)*3+c]=rand();
 assert.throws(()=>NuvellRecognitionRows.robustOverlap(a,two,0,g,15,0),/overlap/);
 const shifted={...b,rgb:new Uint8Array(b.rgb.length)};
 for(let y=0;y<height;y++)shifted.rgb.set(b.rgb.subarray(y*width*3,(y*width+width-30)*3),(y*width+30)*3);
 assert.throws(()=>NuvellRecognitionRows.robustOverlap(a,shifted,0,g,15,0),/overlap/);
 const geom={xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]};
 let state=12;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state>>>24};
 const icons=Array.from({length:227},()=>Uint8Array.from({length:106*106*3},random));
 function mkFrame(start,anchor,top){const rgb=new Uint8Array(707*1536*3);for(let y=top-67;y<=top-14;y++)rgb.fill(220,(y*707+48)*3,(y*707+350)*3);
  for(let k=0;k<8;k++){const y=Math.round(anchor+k*geom.pitch);for(let c=0;c<5;c++){const q=icons[(start+k)*5+c];if(!q)continue;for(let j=0;j<106&&y+j<1361;j++)rgb.set(q.subarray(j*318,(j+1)*318),((y+j)*707+geom.xs[c])*3)}}
  return {width:707,height:1536,rgb}}
 const starts=[0,6,12,18,24,30,36,40],anchors=[509,504,516,525,504,508,510,540];
 const frames=starts.map((v,i)=>mkFrame(v,anchors[i],492)),occ=frames.map(()=>[[450,1290,671,1337]]);
 const plan=NuvellRecognitionGrid.plan(frames,geom,227,occ);
 assert.deepEqual(plan.starts,starts);assert.ok(plan.phases.every(p=>p.top===492));
 const selected=NuvellRecognitionRows.select(null,frames,geom,227,occ);
 assert.equal(selected.crops.length,227);assert.equal(selected.held.length,0);
 assert.ok(selected.provenance.every(v=>v.selected&&Math.abs(v.selected.y-(anchors[v.selected.image]+(v.row-starts[v.selected.image])*geom.pitch))<=3));
 assert.deepEqual(NuvellRecognitionGrid.plan(frames,geom,227,occ),plan);
 // Uncertain OCR uses the conservative left edge 332. Column 3's
 // central patches can disappear, but its two left patches are visible.
 const conservative=frames.map(()=>[[332,1290,671,1337]]);
 const recoveredMask=NuvellRecognitionGrid.plan(frames,geom,227,conservative);
 assert.deepEqual(recoveredMask.starts,starts);
 assert.ok(recoveredMask.alignments.some(e=>e.columnEvidence.some(v=>v.sideColumns?.includes(3))));
 assert.equal(NuvellRecognitionRows.select(null,frames,geom,227,conservative).crops.length,227);

 // Single shared row, count label covers the center of column 3
 // and all of columns 4/5. Its lower left patch is different.
 const pair=[mkFrame(0,509,492),mkFrame(6,505,492)],pairMask=pair.map(()=>[[332,1290,671,1337]]);
 const altered=Uint8Array.from(pair[0].rgb),y=Math.round(509+6*geom.pitch);
 for(let j=y+47;j<y+60;j++)for(let x=312;x<330;x++)for(let ch=0;ch<3;ch++)altered[(j*707+x)*3+ch]=random();
 pair[0]={...pair[0],rgb:altered};
 const upperPlan=NuvellRecognitionGrid.plan(pair,geom,60,pairMask);
 assert.deepEqual(upperPlan.starts,[0,6]);
 assert.ok(upperPlan.alignments[0].columnEvidence.some(v=>v.upperSideColumns?.includes(3)));
 assert.equal(NuvellRecognitionRows.select(null,pair,geom,60,pairMask).held.length,0);
 const noThird=Uint8Array.from(altered);
 for(let j=y+20;j<y+60;j++)for(let x=312;x<330;x++)for(let ch=0;ch<3;ch++)noThird[(j*707+x)*3+ch]=random();
 assert.throws(()=>NuvellRecognitionGrid.plan([{...pair[0],rgb:noThird},pair[1]],geom,60,pairMask),/overlap|coverage/);

 const thumb=frames.map((im,i)=>{const rgb=Uint8Array.from(im.rgb),y=360+i*130;for(const [l,r] of [[y,y+32],[y+54,y+86]])for(let j=l;j<r;j++)rgb.fill(160,(j*707+685)*3,(j*707+698)*3);return {...im,rgb}});
 const shuffled=[...thumb];[shuffled[3],shuffled[4]]=[shuffled[4],shuffled[3]];
 const recoveredOrder=NuvellRecognitionGrid.plan(shuffled,geom,227,occ);
 assert.deepEqual(recoveredOrder.frameOrder,[0,1,2,4,3,5,6,7]);
 assert.deepEqual(recoveredOrder.starts,starts);
 const shuffledSelection=NuvellRecognitionRows.select(null,shuffled,geom,227,occ);
 assert.equal(shuffledSelection.crops.length,227);assert.equal(shuffledSelection.held.length,0);
 assert.ok(shuffledSelection.provenance.every(v=>v.selected&&Math.abs(v.selected.y-(anchors[recoveredOrder.frameOrder.indexOf(v.selected.image)]+(v.row-starts[recoveredOrder.frameOrder.indexOf(v.selected.image)])*geom.pitch))<=3));
 // A large BOX can move its scrollbar by fewer than eight normalized px.
 const close=frames.map((im,i)=>{const rgb=Uint8Array.from(im.rgb),y=360+i*4;for(const [l,r] of [[y,y+32],[y+54,y+86]])for(let j=l;j<r;j++)rgb.fill(160,(j*707+685)*3,(j*707+698)*3);return {...im,rgb}});
 const order=[0,1,2,4,3,5,6,7],closeShuffled=order.map(i=>close[i]),closePlan=NuvellRecognitionGrid.plan(closeShuffled,geom,227,occ);
 assert.deepEqual(closePlan.frameOrder,order);assert.deepEqual(closePlan.starts,starts);assert.equal(closePlan.orderStrategy,'scroll-verified');
 // Tied bars cannot tell which image is first: use directed overlap.
 const tied=frames.map((im,i)=>{const rgb=Uint8Array.from(im.rgb),y=360+(i===4?3:i)*4;for(const [l,r] of [[y,y+32],[y+54,y+86]])for(let j=l;j<r;j++)rgb.fill(160,(j*707+685)*3,(j*707+698)*3);return {...im,rgb}});
 const tiedShuffled=order.map(i=>tied[i]),tiedPlan=NuvellRecognitionGrid.plan(tiedShuffled,geom,227,occ);
 assert.deepEqual(tiedPlan.frameOrder,order);assert.deepEqual(tiedPlan.starts,starts);assert.equal(tiedPlan.orderStrategy,'scroll-overlap-search');
 assert.equal(NuvellRecognitionRows.select(null,tiedShuffled,geom,227,occ).crops.length,227);
 const partial=order.map(i=>i===3?frames[i]:thumb[i]),partialPlan=NuvellRecognitionGrid.plan(partial,geom,227,occ);assert.deepEqual(partialPlan.frameOrder,order);assert.deepEqual(partialPlan.starts,starts);assert.equal(partialPlan.orderStrategy,'partial-scroll-overlap-search');
 assert.throws(()=>NuvellRecognitionGrid.plan(frames.filter((_,i)=>i!==4),geom,227,occ.slice(1)),/overlap|coverage/);
 console.log('Close and tied scrollbar order: exact row coverage, directed overlap and unchanged thresholds passed');
 console.log('Row alignment Python/WASM parity:',r.crops.length,'physical slots,',r.observationCount,'observations,',r.held.length,'held');
})().catch(e=>{console.error(e);process.exitCode=1});
