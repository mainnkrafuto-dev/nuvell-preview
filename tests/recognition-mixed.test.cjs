const assert=require('node:assert/strict');require('../recognition-mixed.js');
const {ORDER,plan,recognize}=NuvellRecognitionMixed;
function e(element,badge=element,score=.95){return {badge,images:ORDER.map((x,i)=>({element:x,dexNo:100+i,score:x===element?score:.3}))}}
(async()=>{
 const input=[e('火'),e('火',null,.78),e('火'),e('水',null),e('木'),e('光'),e('闇'),null,e('闇')];
 const p=plan(input);assert.equal(p.consistent,true);
 assert.deepEqual(p.slots.map(x=>x.element),['火','火','火',null,'木','光','闇',null,'闇']);
 assert.deepEqual(p.slots[3].possible,['火','水','木']);
 assert.equal(p.slots[1].reason,'order_supported_image_winner');
 // No assumption that each attribute exists or that transitions land on a row boundary.
 assert.deepEqual(plan([e('火'),e('木'),e('闇')]).slots.map(x=>x.element),['火','木','闇']);
 assert.equal(plan([e('水'),e('火')]).consistent,false);
 assert.ok(plan([e('水'),e('火')]).slots.every(x=>x.element===null));
 assert.equal(plan([e('火'),e('水','火'),e('火')]).slots[1].element,null);
 assert.equal(plan([e('木'),e('火',null),e('木')]).slots[1].reason,'attribute_evidence_conflict');
 assert.throws(()=>plan([{badge:'火',images:[]}]));
 const calls=[];
 const r=await recognize({evidence:input,revision:'r',runGroup:async(element,indices)=>{
  calls.push([element,indices]);const n=100+ORDER.indexOf(element);
  return {status:'experimental_review_only',autoRegister:false,terminalRevision:'r',expectedElement:element,results:indices.map((_,slot)=>({slot,stage1:{candidate:{dexNo:n,element}},passesExperimentalDoubleCheck:true})),registrationReview:{slots:indices.map((_,slot)=>({slot,sourceDexNo:n,decision:'registration_preview',mappingDecision:'exact_active',autoRegister:false}))}};
 }});
 assert.deepEqual(calls,[['火',[0,1,2]],['木',[4]],['光',[5]],['闇',[6,8]]]);
 assert.deepEqual(r.results.map(x=>x.slot),input.map((_,i)=>i));
 assert.equal(r.registrationReview.slots.length,input.length);
 assert.equal(r.registrationReview.counts.recognition_review,2);
 assert.equal(r.autoRegister,false);
 await assert.rejects(recognize({evidence:[e('火')],revision:'r',runGroup:async()=>({})}));
 console.log('mixed attribute fixed-order regression passed');
})().catch(e=>{console.error(e);process.exitCode=1});
