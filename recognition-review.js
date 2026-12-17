/* Isolated experimental registration review. No storage, network or mutations. */
(function(root){'use strict';
const id=n=>Number.isSafeInteger(n)&&n>0;
const decisions=new Set(['registration_preview','recognition_review','mapping_review','mapping_unresolved']);
function prepare(report,manifest){
 if(report?.status!=='experimental_review_only'||report.autoRegister!==false||!report.terminalRevision||report.terminalRevision!==manifest?.contentRevision||manifest.schema!==1||!Array.isArray(manifest.activeDexNos))throw Error('認識データと現在のカタログが一致しません');
 const active=new Set(manifest.activeDexNos);
 if(active.size!==manifest.activeDexNos.length||[...active].some(n=>!id(n)))throw Error('カタログが不正です');
 const source=report.registrationReview;
 if(source?.autoRegister!==false||!Array.isArray(source.slots)||!Array.isArray(report.results)||!source.slots.length||source.slots.length>2000||source.slots.length!==report.results.length)throw Error('認識結果が不正です');
 const rows=new Map();
 for(const r of report.results){if(!Number.isSafeInteger(r?.slot)||r.slot<0||rows.has(r.slot))throw Error('個体枠が不正です');rows.set(r.slot,r)}
 const seen=new Set();
 const slots=source.slots.map(x=>{
  const r=rows.get(x?.slot);
  if(!r||seen.has(x.slot)||x.autoRegister!==false||!decisions.has(x.decision)||!Array.isArray(x.targetCandidates))throw Error('確認データが不正です');
  seen.add(x.slot);
  if((r.stage1?.candidate?.dexNo??null)!==x.sourceDexNo||!(x.sourceDexNo===null||id(x.sourceDexNo)))throw Error('元の図鑑No.が一致しません');
  if(x.targetCandidates.some(n=>!id(n))||new Set(x.targetCandidates).size!==x.targetCandidates.length)throw Error('進化先が不正です');
  const validTargets=x.targetCandidates.filter(n=>active.has(n));
  const audited=!!(x.sourceDexNo&&r.proposal?.dexNo===x.sourceDexNo&&r.passesExperimentalDoubleCheck===true&&r.headTail?.head===true&&r.headTail?.tail===true);
  const exact=x.mappingDecision==='exact_active'&&x.targetCandidates.length===1&&validTargets[0]===x.sourceDexNo&&x.suggestedDexNo===x.sourceDexNo;
  const successor=x.mappingDecision==='approved_successor'&&x.targetCandidates.length===1&&validTargets[0]===x.suggestedDexNo&&manifest.retiredTo?.[x.sourceDexNo]===x.suggestedDexNo;
  const single=x.mappingDecision==='single_target_review'&&x.targetCandidates.length===1&&validTargets[0]===x.suggestedDexNo&&x.suggestedDexNo!==x.sourceDexNo;
  const branch=x.mappingDecision==='choose_target'&&validTargets.length>=2&&x.suggestedDexNo===null;
  // A manual image confirmation cannot repair an inconsistent evolution mapping.
  const coherent=x.sourceDexNo!==null&&(active.has(x.sourceDexNo)?exact:exact||successor||single||branch)&&(!manifest.retiredTo?.[x.sourceDexNo]||successor);
  const clean=coherent&&validTargets.length===x.targetCandidates.length&&Array.isArray(x.mappingReasons)&&x.mappingReasons.length===0;
  const ready=audited&&clean&&((x.decision==='registration_preview'&&(exact||successor))||(x.decision==='mapping_review'&&single));
  const choices=clean?validTargets:[];
  return {slot:x.slot,sourceDexNo:x.sourceDexNo,sourceName:r.stage1?.candidate?.name||'',choices,recognitionAudited:audited,decision:ready?'ready':!audited?'recognition_review':choices.length>1?'choose_target':'mapping_unresolved',target:ready?x.suggestedDexNo:choices.length===1?choices[0]:null,confirmed:ready,excluded:false,...(r.boundedAcceptance?.policy==='bounded-v1'?{boundedAcceptance:true}:{})};
 }).sort((a,b)=>a.slot-b.slot);
 if(slots.some((x,i)=>x.slot!==i))throw Error('連続した個体枠ではありません');
 return {revision:report.terminalRevision,slots};
}
function change(plan,slot,action,value){
 const old=plan.slots.find(x=>x.slot===slot);if(!old)throw Error('個体枠がありません');
 let next={...old};
 if(action==='select'){
  if(!old.choices.includes(value))throw Error('選べない進化先です');
  next.target=value;next.confirmed=false;next.excluded=false;
 }else if(action==='choose'){
  if(!old.recognitionAudited||old.choices.length<2||!old.choices.includes(value))throw Error('選べない進化先です');
  next.target=value;next.confirmed=true;next.excluded=false;
 }else if(action==='confirm'){
  if(!old.choices.includes(old.target)||old.excluded)throw Error('進化先を選んでください');
  next.confirmed=true;
 }else if(action==='exclude'){next.excluded=!!value;next.confirmed=false}
 else if(action==='restore'){next.excluded=false;next.confirmed=old.decision==='ready'&&old.choices.includes(old.target)}
 else throw Error('不明な操作です');
 return {...plan,slots:plan.slots.map(x=>x.slot===slot?next:x)};
}
// Explicit human choice of an active final form; never changes engine evidence.
function correct(plan,slot,target,allowed){
 if(!id(target)||!allowed.has(target)||!plan.slots.some(x=>x.slot===slot))throw Error('登録先を選んでください');
 return {...plan,slots:plan.slots.map(x=>x.slot===slot?{...x,choices:[target],target,manualTarget:target,confirmed:true,excluded:false}:x)};
}
function resetCorrection(plan,original,slot){
 if(plan.revision!==original.revision||!original.slots[slot]||original.slots[slot].slot!==slot||!plan.slots[slot]?.manualTarget)throw Error('修正を戻せません');
 return {...plan,slots:plan.slots.map(x=>x.slot===slot?original.slots[slot]:x)};
}
function summary(plan){
 const included=plan.slots.filter(x=>!x.excluded),ready=included.filter(x=>x.confirmed&&x.choices.includes(x.target));
 const counts={};for(const x of ready)counts[x.target]=(counts[x.target]||0)+1;
 return {total:plan.slots.length,ready:ready.length,pending:included.length-ready.length,excluded:plan.slots.length-included.length,counts,canProceed:ready.length>0&&ready.length===included.length};
}
root.NuvellRecognitionReview=Object.freeze({prepare,change,correct,resetCorrection,summary});
})(globalThis);
