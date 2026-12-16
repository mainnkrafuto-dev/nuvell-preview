const assert=require('node:assert/strict');require('../recognition-review.js');const api=globalThis.NuvellRecognitionReview;
const manifest={schema:1,contentRevision:'test',activeDexNos:[10,11,12],retiredTo:{1:10}};
function result(slot,n,pass=true){return {slot,stage1:{candidate:{dexNo:n}},proposal:{dexNo:n},passesExperimentalDoubleCheck:pass,headTail:{head:true,tail:true}}}
function slot(slot,n,ids,suggested,mappingDecision,decision){return {slot,sourceDexNo:n,targetCandidates:ids,suggestedDexNo:suggested,mappingDecision,decision,mappingReasons:[],autoRegister:false}}
const report={status:'experimental_review_only',autoRegister:false,terminalRevision:'test',results:[result(0,10),result(1,10),result(2,2),result(3,11,false),result(4,1)],registrationReview:{autoRegister:false,slots:[slot(0,10,[10],10,'exact_active','registration_preview'),slot(1,10,[10],10,'exact_active','registration_preview'),slot(2,2,[11,12],null,'choose_target','mapping_review'),slot(3,11,[11],11,'exact_active','recognition_review'),slot(4,1,[10],10,'approved_successor','registration_preview')]}};
const original=JSON.stringify(report);let p=api.prepare(report,manifest);assert.equal(api.summary(p).ready,3);assert.equal(api.summary(p).counts[10],3);assert.equal(api.summary(p).pending,2);assert.equal(api.summary(p).canProceed,false);
assert.throws(()=>api.change(p,2,'select',999));assert.throws(()=>api.change(p,2,'confirm'));p=api.change(p,2,'select',12);assert.equal(api.summary(p).pending,2);p=api.change(p,2,'confirm');p=api.change(p,3,'exclude',true);assert.equal(api.summary(p).canProceed,true);assert.equal(api.summary(p).excluded,1);assert.equal(api.summary(p).ready,4);
p=api.change(p,2,'select',11);assert.equal(api.summary(p).canProceed,false);
assert.equal(JSON.stringify(report),original);
assert.throws(()=>api.prepare({...report,terminalRevision:'stale'},manifest));
const bad=structuredClone(report);bad.registrationReview.slots[1].slot=0;assert.throws(()=>api.prepare(bad,manifest));
const forged=structuredClone(report);forged.registrationReview.slots[3].decision='registration_preview';assert.equal(api.prepare(forged,manifest).slots[3].confirmed,false);
const stale=structuredClone(report);stale.registrationReview.slots[2].targetCandidates.push(999);assert.equal(api.prepare(stale,manifest).slots[2].choices.length,0);
const single=structuredClone(report);single.registrationReview.slots[2]=slot(2,2,[12],12,'single_target_review','mapping_review');
const auto=api.prepare(single,manifest);assert.equal(auto.slots[2].confirmed,true);assert.equal(auto.slots[2].target,12);assert.equal(auto.slots[3].target,11);assert.equal(auto.slots[3].confirmed,false);
const weakSingle=structuredClone(single);weakSingle.results[2].passesExperimentalDoubleCheck=false;assert.equal(api.prepare(weakSingle,manifest).slots[2].confirmed,false);
const choice=api.change(api.prepare(report,manifest),2,'choose',12);assert.equal(choice.slots[2].confirmed,true);
for(const modify of [
 x=>{x.registrationReview.slots[3].targetCandidates=[12];x.registrationReview.slots[3].suggestedDexNo=12},
 x=>{x.registrationReview.slots[3].mappingDecision='unknown'},
 x=>{x.registrationReview.slots[3].mappingReasons=null},
 x=>{x.registrationReview.slots[4].targetCandidates=[12];x.registrationReview.slots[4].suggestedDexNo=12},
 x=>{x.registrationReview.slots[3].mappingDecision='choose_target';x.registrationReview.slots[3].targetCandidates=[11,12];x.registrationReview.slots[3].suggestedDexNo=null},
 x=>{x.results[3].stage1.candidate=null;x.registrationReview.slots[3].sourceDexNo=null}
]){
 const bad=structuredClone(report);modify(bad);const index=bad.registrationReview.slots[4].targetCandidates[0]===12?4:3;
 const p=api.prepare(bad,manifest);assert.equal(p.slots[index].confirmed,false);assert.deepEqual(p.slots[index].choices,[]);assert.throws(()=>api.change(p,index,'confirm'));
}
console.log('recognition review regression passed');
