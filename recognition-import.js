/* Local-only BOX snapshot import. No writes or network. */
(function(root){'use strict';
function targets(report,review,manifest,rows){
 if(report?.expectedElement!=='mixed'||report.expectedAcquisition!=='gacha'||report.capture?.provenance?.length!==report.results?.length||!Array.isArray(rows)||!Array.isArray(review?.slots)||review.revision!==manifest?.contentRevision)throw Error('BOX認識結果が不正です');
 const byDex=new Map(rows.map(r=>[r.dexNo,r]));if(byDex.size!==rows.length)throw Error('図鑑データが不正です');
 const fresh=root.NuvellRecognitionOrdered.registration(report.results,byDex);
 const original=report.registrationReview?.slots;
 if(!Array.isArray(original)||original.length!==fresh.slots.length||fresh.slots.some((x,j)=>['slot','sourceDexNo','suggestedDexNo','mappingDecision','decision','targetCandidates','mappingReasons'].some(k=>JSON.stringify(x[k])!==JSON.stringify(original[j][k]))))throw Error('登録先の再検証に失敗しました');
 const base=root.NuvellRecognitionReview.prepare({...report,registrationReview:fresh},manifest);
 if(base.slots.length!==review.slots.length)throw Error('個体数が一致しません');
 const counts={},missing=new Set(report.missingReferenceImages||[]);
 for(const [j,x] of base.slots.entries()){
  const r=review.slots[j],target=byDex.get(r?.target),source=byDex.get(x.sourceDexNo);
  if(r?.slot!==x.slot||r.sourceDexNo!==x.sourceDexNo||r.confirmed!==true||r.excluded!==false)throw Error('未確認または登録できない個体があります');
  if(r.manualTarget!==undefined){
   if(r.manualTarget!==r.target||!Number.isSafeInteger(r.target)||!manifest.activeDexNos.includes(r.target)||target?.acquisition!=='gacha'||target.mappingStatus!=='active'||target.terminalCandidates?.length!==1||target.terminalCandidates[0]!==r.target||r.choices?.length!==1||r.choices[0]!==r.target)throw Error('手動修正した登録先が不正です');
   counts[r.target]=(counts[r.target]||0)+1;continue;
  }
  if(!x.choices.includes(r.target)||target?.acquisition!=='gacha'||target.mappingStatus!=='active'||source?.acquisition!=='gacha'||(!x.recognitionAudited&&(missing.has(x.sourceDexNo)||missing.has(r.target)))||(!x.confirmed&&missing.has(r.target)))throw Error('未確認または登録できない個体があります');
  if(x.confirmed&&r.target!==x.target)throw Error('確定済みの登録先が変更されています');
  counts[r.target]=(counts[r.target]||0)+1;
 }
 return counts;
}
// A pre-evolution slot must not create a second individual merely by choosing another branch.
function assertBranchBalance(state,accountId,counts,report,plan){
 const original=new Map(report.registrationReview.slots.map(x=>[x.slot,x]));
 for(const r of plan.slots){
  const candidates=original.get(r.slot)?.targetCandidates||[];
  if(candidates.length<2||!candidates.includes(r.target))continue;
  const target=r.target,needed=(counts[target]||0)-(state.owned[accountId+':'+target]||0);
  if(needed<=0)continue;
  const alternatives=candidates.filter(n=>n!==target&&(state.owned[accountId+':'+n]||0)>(counts[n]||0));
  if(alternatives.length)throw Error('進化先の所持数が一致しません。登録済みの進化先（No. '+alternatives.join(' / ')+ '）を確認してください。');
 }
}
function difference(state,accountId,counts,active){
 root.NuvellIndividuals.assertState(state);
 if(accountId==='all'||!state.ids.includes(accountId)||!counts||!Object.keys(counts).length)throw Error('登録先アカウントを選択してください');
 const rows=[];let total=0,add=0,existing=0;
 for(const [key,n] of Object.entries(counts)){
  const dexNo=Number(key);if(!Number.isSafeInteger(dexNo)||String(dexNo)!==key||!active.has(dexNo)||!Number.isSafeInteger(n)||n<1)throw Error('登録個体が不正です');
  const old=state.owned[accountId+':'+dexNo]||0,delta=Math.max(0,n-old);
  rows.push({dexNo,recognized:n,existing:old,add:delta});total+=n;add+=delta;existing+=Math.min(old,n);
 }
 if(total>2000)throw Error('一度に登録できるのは2000体までです');
 return {accountId,total,add,existing,rows};
}
function build(state,accountId,counts,active,newId){
 const diff=difference(state,accountId,counts,active),next={...state,owned:{...state.owned},individuals:{...state.individuals}},added=[];
 for(const r of diff.rows)for(let j=0;j<r.add;j++){
  const id=newId();if(typeof id!=='string'||!id||Object.prototype.hasOwnProperty.call(next.individuals,id))throw Error('個体IDが重複しています');
  const x={id,accountId,dexNo:r.dexNo,slotCount:null,fruits:null,goals:null,tags:[]};next.individuals[id]=x;added.push(id);
  const key=accountId+':'+r.dexNo;next.owned[key]=(next.owned[key]||0)+1;
 }
 root.NuvellIndividuals.assertState(next);return {next,added,diff};
}
// The receipt is created by the app only after a successful save. Never
// restore an old whole-state snapshot: unrelated changes must survive.
function receipt(result){
 return {accountId:result.diff.accountId,added:result.added.map(id=>JSON.parse(JSON.stringify(result.next.individuals[id])))};
}
function undo(state,record){
 root.NuvellIndividuals.assertState(state);
 if(!record||record.accountId==='all'||!state.ids.includes(record.accountId)||!Array.isArray(record.added)||!record.added.length||record.added.length>2000)throw Error('取り消せる登録がありません');
 const ids=new Set(record.added.map(x=>x?.id));
 if(ids.size!==record.added.length||ids.has(undefined))throw Error('登録履歴が不正です');
 const references=v=>typeof v==='string'?ids.has(v):v&&typeof v==='object'?Object.values(v).some(references):false;
 if(references(state.teamPresets||[]))throw Error('追加した個体が編成に使われているため、取り消せません');
 const next={...state,owned:{...state.owned},individuals:{...state.individuals}};
 for(const x of record.added){
  const current=state.individuals[x.id];
  if(!current||x.accountId!==record.accountId||current.accountId!==record.accountId||JSON.stringify(current)!==JSON.stringify(x)||current.slotCount!==null||current.fruits!==null||current.goals!==null||current.tags.length)throw Error('追加した個体が変更されているため、一括取り消しはできません');
  const k=current.accountId+':'+current.dexNo;
  if(!Number.isSafeInteger(next.owned[k])||next.owned[k]<1)throw Error('所持数が不正です');
  delete next.individuals[x.id];if(--next.owned[k]===0)delete next.owned[k];
 }
 root.NuvellIndividuals.assertState(next);return {next,removed:record.added.length};
}
root.NuvellRecognitionImport=Object.freeze({targets,difference,build,receipt,undo,assertBranchBalance});
})(globalThis);
