/* Isolated experimental registration review. No storage, network or mutations. */
(function(root){'use strict';
const id=n=>Number.isSafeInteger(n)&&n>0;
const decisions=new Set(['registration_preview','recognition_review','mapping_review','mapping_unresolved']);
function prepare(report,manifest){
 if(report?.status!=='experimental_review_only'||report.autoRegister!==false||!report.terminalRevision||report.terminalRevision!==manifest?.contentRevision||manifest.schema!==1||!Array.isArray(manifest.activeDexNos))throw Error('認識データと現在のカタログが一致しません');
 const active=new Set(manifest.activeDexNos);
 if(active.size!==manifest.activeDexNos.length||[...active].some(n=>!id(n)))throw Error('カタログが不正です');
 const source=report.registrationReview;
 if(source?.autoRegister!==false||!Array.isArray(source.slots)||!Array.isArray(report.results)||!source.slots.length||source.slots.length!==report.results.length)throw Error('認識結果が不正です');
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
  const clean=validTargets.length===x.targetCandidates.length&&!x.mappingReasons?.length;
  const single=x.mappingDecision==='single_target_review'&&x.targetCandidates.length===1&&validTargets[0]===x.suggestedDexNo;
  const ready=audited&&clean&&((x.decision==='registration_preview'&&(exact||successor))||(x.decision==='mapping_review'&&single));
  const choices=clean&&x.mappingDecision!=='unresolved'?validTargets:[];
  return {slot:x.slot,sourceDexNo:x.sourceDexNo,sourceName:r.stage1?.candidate?.name||'',choices,recognitionAudited:audited,decision:ready?'ready':!audited?'recognition_review':choices.length>1?'choose_target':'mapping_unresolved',target:ready?x.suggestedDexNo:choices.length===1?choices[0]:null,confirmed:ready,excluded:false};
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
function summary(plan){
 const included=plan.slots.filter(x=>!x.excluded),ready=included.filter(x=>x.confirmed&&x.choices.includes(x.target));
 const counts={};for(const x of ready)counts[x.target]=(counts[x.target]||0)+1;
 return {total:plan.slots.length,ready:ready.length,pending:included.length-ready.length,excluded:plan.slots.length-included.length,counts,canProceed:ready.length>0&&ready.length===included.length};
}
root.NuvellRecognitionReview=Object.freeze({prepare,change,summary});
})(globalThis);
