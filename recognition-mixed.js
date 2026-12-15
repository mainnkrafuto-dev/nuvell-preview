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
 return {missing:false,badge,winner:a[0].element,strong,anchor:strong&&!slot.badgeConflict&&badge===a[0].element?a[0].element:null,images:a};
}
// Badge-only bounds are a provisional retrieval hint, not a trusted image anchor.
function badgeBounds(input){
 const anchors=input.map((x,i)=>x&&!x.badgeConflict&&valid(x.badge)?{i,e:x.badge}:null).filter(Boolean);
 const consistent=!anchors.some((a,i)=>i&&ORDER.indexOf(anchors[i-1].e)>ORDER.indexOf(a.e));
 return input.map((x,i)=>{
  if(!consistent)return {possible:ORDER.slice(),suggested:null};
  let l=0,h=4;
  for(const a of anchors){if(a.i<i)l=ORDER.indexOf(a.e);else if(a.i>i){h=ORDER.indexOf(a.e);break}}
  const possible=ORDER.slice(l,h+1);
  return {possible,suggested:x&&!x.badgeConflict&&x.badge==null&&l===h?ORDER[l]:null};
 });
}
function plan(input){
 if(!Array.isArray(input)||!input.length)throw Error('empty mixed batch');
 const provisional=badgeBounds(input),ev=input.map(inspect),anchors=ev.map((r,i)=>r.anchor?{slot:i,element:r.anchor}:null).filter(Boolean);
 const consistent=!anchors.some((a,i)=>i&&ORDER.indexOf(anchors[i-1].element)>ORDER.indexOf(a.element));
 if(!consistent)return {consistent:false,anchors,slots:ev.map((r,slot)=>({slot,element:null,possible:ORDER.slice(),reason:r.missing?'occluded_capture':'attribute_anchor_conflict',evidence:r,badgeBounds:provisional[slot]}))};
 const slots=ev.map((r,i)=>{
  // Leave this slot out: it cannot use its own anchor to prove itself.
  let l=0,h=4;
  for(const a of anchors){if(a.slot<i)l=ORDER.indexOf(a.element);else if(a.slot>i){h=ORDER.indexOf(a.element);break}}
  const possible=ORDER.slice(l,h+1);
  let element=null,reason='attribute_ambiguous';
  if(r.missing)reason='occluded_capture';
  else if(input[i]?.badgeConflict||!possible.includes(r.winner)||(r.badge!==null&&!possible.includes(r.badge))||(r.badge!==null&&r.badge!==r.winner))reason='attribute_evidence_conflict';
  else if(r.anchor){element=r.anchor;reason='badge_image_agreement'}
  else if(possible.length===1){element=possible[0];reason='order_supported_image_winner'}
  // For an uncertain boundary, require strong image separation AND badge
  // agreement before assigning. Missing/covered badge may remain unresolved.
  // No requirement that all five elements occur, and same row may span them.
  return {slot:i,element,possible,reason,evidence:r,badgeBounds:provisional[i]};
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
// Experimental complete cross-attribute probe; sequential loading avoids
// retaining all five decompressed reference galleries at once.
async function probe({crops,observations,revision,loadGroup,cv,onProgress=()=>{},memo=null}){
 if(!Array.isArray(crops)||!crops.length||typeof loadGroup!=='function'||!revision)throw Error('invalid mixed inputs');
 if(observations!==undefined&&(!Array.isArray(observations)||observations.length!==crops.length))throw Error('invalid badge observation count');
 const evidence=crops.map((q,i)=>{
  if(q===null)return null;
  const b=root.NuvellRecognitionBadge.combine(observations?.[i]??[q]);
  return {badge:b.element,badgeConflict:b.conflict,badgeEvidence:b.evidence,images:[]};
 });
 for(const element of ORDER){
  const g=await loadGroup(element);
  if(g.gallery.element!==element||g.gallery.revision!==revision)throw Error('mixed gallery revision mismatch');
  const ids=new Set(g.gallery.refs.map(r=>r.dexNo));
  for(let i=0;i<crops.length;i++){
   if(crops[i]===null)continue;
   const rough=root.NuvellRecognitionCoarse.rankRGB(g.gallery,crops[i],106,106,30);
   const pool=new Set(rough.map(r=>r.dexNo));
   // Retain only expensive tile scores, not all five full rankings.
   const cached={scores:new Map()};
   for(const n of [...pool])for(const m of g.neighbors[n]||[])if(ids.has(m))pool.add(m);
   let top=null;
   for(const n of pool){
    if(!ids.has(n))throw Error('cross attribute probe contamination');
    const score=root.NuvellRecognitionPrecision.score(cv,crops[i],await g.getReference(n),'tile');
    if(!Number.isFinite(score))throw Error('invalid attribute image score');
    if(memo)cached.scores.set(n,score);
    if(!top||score>top.score||score===top.score&&n<top.dexNo)top={element,dexNo:n,score};
   }
   if(!top)throw Error('empty attribute image evidence');
   evidence[i].images.push(top);
   if(memo)memo.set(element+':'+i,cached);
   onProgress({phase:'attribute-probe',element,done:i+1,total:crops.length});
  }
 }
 return evidence;
}
async function runRGB({crops,observations,revision,loadGroup,cv,onProgress=()=>{}}){
 const memo=new Map();
 const evidence=await probe({crops,observations,revision,loadGroup,cv,onProgress,memo});
 return recognize({evidence,revision,runGroup:async(element,indices)=>{
  const g=await loadGroup(element);
  return root.NuvellRecognitionOrdered.runRGB({...g,cv,crops:indices.map(i=>crops[i]),initialEvidence:indices.map(i=>memo.get(element+':'+i)),onProgress:p=>onProgress({...p,element})});
 }});
}
root.NuvellRecognitionMixed=Object.freeze({ORDER,badgeBounds,plan,recognize,probe,runRGB});
})(globalThis);
