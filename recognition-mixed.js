/* Mixed-attribute capture: fixed game order, local evidence, fail closed.
 * A physical slot never disappears. A unique possible attribute is not proof
 * of character identity; the existing attribute-specific matcher must run. */
(function(root){'use strict';
const ORDER=Object.freeze(['火','水','木','光','闇']);
const valid=e=>ORDER.includes(e);
function inspect(slot){
 if(slot===null)return {missing:true,anchor:null,winner:null,badge:null};
 if(!slot||!Array.isArray(slot.images)||slot.images.length!==5||new Set(slot.images.map(x=>x.element)).size!==5||slot.images.some(x=>!valid(x.element)||!Number.isSafeInteger(x.dexNo)||x.dexNo<1||!Number.isFinite(x.score)))throw Error('complete five-element image evidence required');
 const badge=slot.badge??null;
 if(badge!==null&&!valid(badge))throw Error('invalid badge');
 const a=[...slot.images].sort((x,y)=>y.score-x.score||ORDER.indexOf(x.element)-ORDER.indexOf(y.element));
 const strong=a[0].score>=.85&&a[0].score-a[1].score>=.12;
 // A badge alone is not a trusted anchor; require independent image agreement.
 return {missing:false,badge,winner:a[0].element,strong,anchor:strong&&badge===a[0].element?a[0].element:null,images:a};
}
function plan(input){
 if(!Array.isArray(input)||!input.length)throw Error('empty mixed batch');
 const ev=input.map(inspect),anchors=ev.map((r,i)=>r.anchor?{slot:i,element:r.anchor}:null).filter(Boolean);
 const consistent=!anchors.some((a,i)=>i&&ORDER.indexOf(anchors[i-1].element)>ORDER.indexOf(a.element));
 if(!consistent)return {consistent:false,anchors,slots:ev.map((r,slot)=>({slot,element:null,possible:ORDER.slice(),reason:r.missing?'occluded_capture':'attribute_anchor_conflict',evidence:r}))};
 const slots=ev.map((r,i)=>{
  // Leave this slot out: it cannot use its own anchor to prove itself.
  let l=0,h=4;
  for(const a of anchors){if(a.slot<i)l=ORDER.indexOf(a.element);else if(a.slot>i){h=ORDER.indexOf(a.element);break}}
  const possible=ORDER.slice(l,h+1);
  let element=null,reason='attribute_ambiguous';
  if(r.missing)reason='occluded_capture';
  else if(!possible.includes(r.winner)||(r.badge!==null&&!possible.includes(r.badge))||(r.badge!==null&&r.badge!==r.winner))reason='attribute_evidence_conflict';
  else if(r.anchor){element=r.anchor;reason='badge_image_agreement'}
  else if(possible.length===1){element=possible[0];reason='order_supported_image_winner'}
  // For an uncertain boundary, require strong image separation AND badge
  // agreement before assigning. Missing/covered badge may remain unresolved.
  // No requirement that all five elements occur, and same row may span them.
  return {slot:i,element,possible,reason,evidence:r};
 });
 // Provisional non-anchor decisions must also respect the global hard order.
 // Reject conflicts, never repair them by silently changing an attribute.
 let previous=null;const conflicts=new Set();
 for(const s of slots){if(s.element===null)continue;if(previous&&ORDER.indexOf(previous.element)>ORDER.indexOf(s.element)){conflicts.add(previous.slot);conflicts.add(s.slot)}previous=s}
 for(const i of conflicts){slots[i].element=null;slots[i].reason='attribute_order_conflict'}
 return {consistent,anchors,slots};
}
async function recognize({evidence,runGroup,revision}){
 if(typeof runGroup!=='function'||!revision)throw Error('missing mixed recognition dependencies');
 const p=plan(evidence),results=Array(p.slots.length),mapping=Array(p.slots.length),groups=[];
 for(const element of ORDER){
  const indices=p.slots.filter(s=>s.element===element).map(s=>s.slot);
  if(!indices.length)continue;
  const r=await runGroup(element,indices);
  if(r?.status!=='experimental_review_only'||r.autoRegister!==false||r.terminalRevision!==revision||r.expectedElement!==element||r.results?.length!==indices.length||r.registrationReview?.slots?.length!==indices.length)throw Error('invalid attribute group result');
  r.results.forEach((x,j)=>{
   const slot=indices[j],m=r.registrationReview.slots[j];
   if(x.slot!==j||m.slot!==j||m.autoRegister!==false||(x.stage1?.candidate?.element??element)!==element||m.sourceDexNo!==(x.stage1?.candidate?.dexNo??null))throw Error('group slot mismatch');
   results[slot]={...x,slot,attributeEvidence:p.slots[slot]};mapping[slot]={...m,slot};
  });
  groups.push({element,count:indices.length,recognitionStages:r.recognitionStages});
 }
 for(const s of p.slots)if(!results[s.slot]){
  results[s.slot]={slot:s.slot,proposal:null,imageTop:null,stage1:{candidate:null,strictPass:false,rangeEvidence:null,reasons:[s.reason]},headTail:{head:false,tail:false},reasons:[s.reason],passesExperimentalDoubleCheck:false,autoRegister:false,attributeEvidence:s};
  mapping[s.slot]={slot:s.slot,sourceDexNo:null,targetCandidates:[],suggestedDexNo:null,mappingDecision:'unresolved',mappingReasons:[s.reason],decision:'recognition_review',autoRegister:false};
 }
 const counts={},mappingCounts={};for(const s of mapping){counts[s.decision]=(counts[s.decision]||0)+1;mappingCounts[s.mappingDecision]=(mappingCounts[s.mappingDecision]||0)+1}
 return {status:'experimental_review_only',autoRegister:false,expectedElement:'mixed',expectedAcquisition:'gacha',terminalRevision:revision,attributeOrder:ORDER.slice(),attributePlan:p,groups,results,registrationReview:{slots:mapping,counts,mappingCounts,autoRegister:false}};
}
root.NuvellRecognitionMixed=Object.freeze({ORDER,plan,recognize});
})(globalThis);
