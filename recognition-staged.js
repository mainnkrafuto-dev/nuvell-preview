/* Attribute-first experimental recognition. The exhaustive five-gallery
 * path remains available for comparison. Never write ownership. */
(function(root){'use strict';
const order=root.NuvellRecognitionMixed.ORDER,valid=e=>order.includes(e);
const key=r=>[order.indexOf(r.element),-r.dexNo],cmp=(a,b)=>a[0]-b[0]||a[1]-b[1];
const inside=(r,b)=>cmp(b[0],key(r))<=0&&cmp(key(r),b[1])<=0;
const rank=a=>[...a].sort((x,y)=>y.score-x.score||x.dexNo-y.dexNo);
const strong=a=>a.length>=2&&a[0].score>=.85&&a[0].score-a[1].score>=.12;
async function runRGB({crops,observations,revision,loadGroup,cv,onProgress=()=>{},finalPolicy='full',initialPolicy='full',boundaryAudit=false}){
 if(!Array.isArray(crops)||!crops.length||!revision||typeof loadGroup!=='function')throw Error('invalid staged inputs');
 if(observations!==undefined&&(!Array.isArray(observations)||observations.length!==crops.length))throw Error('invalid observations');
 if(!['full','adaptive'].includes(initialPolicy)||initialPolicy==='adaptive'&&finalPolicy!=='selective')throw Error('invalid initial policy');
 const badge=crops.map((q,i)=>{
  if(q===null)return null;
  if(!(q instanceof Uint8Array)||q.length!==106*106*3)throw Error('invalid normalized crop');
  const b=root.NuvellRecognitionBadge.combine(observations?.[i]??[q]);
  return {badge:b.element,badgeConflict:b.conflict,badgeEvidence:b.evidence};
 });
 const hints=root.NuvellRecognitionMixed.badgeBounds(badge),memo=new Map(),retained=root.NuvellRecognitionMixed.evidenceCache();
 // Coarse ranking is computed over the entire selected gallery even when
 // only the first 30 are requested. Preserve the exact full ranking once.
 // Bound the retained ranking arrays; do not keep cross-attribute galleries.
 const rankBudget=24*1024*1024,rankingsByCrop=new WeakMap();
 const stats={initialTile:0,boundaryTile:0,boundaryVerify:0,boundaryRetry:0,initialRank:0,boundaryRank:0,rankCachedBytes:0,rankShared:0,rankReused:0,assignedBeforeBoundary:0,boundaryJobs:0,fallback:null};
 const slots=badge.map((b,i)=>({slot:i,element:null,possible:hints[i].possible,reason:b?'attribute_ambiguous':'occluded_capture',evidence:b,badgeBounds:hints[i]}));
 const guessed=badge.map((b,i)=>b&&!b.badgeConflict?(b.badge??hints[i].suggested):null);
 const fallback=async(reason,priorReport=null)=>{
  stats.fallback=reason;onProgress({phase:'fallback',reason});
  const r=await root.NuvellRecognitionMixed.runRGB({crops,observations,revision,loadGroup,cv,onProgress,reuseInitial:memo,retained,finalPolicy});
  if(priorReport){
   const conflicts=priorReport.results.filter(x=>x.reasons?.some(v=>v==='mixed_dex_order_conflict'||v==='boundary_identity_conflict')).map(x=>x.slot);
   const before=new Map(priorReport.results.map(x=>[x.slot,x]));
   let changedIdentity=0,changedDecision=0,outsideConflicts=0;
   const conflictSet=new Set(conflicts);
   for(const item of r.results){
    const old=before.get(item.slot);if(!old)throw Error('fallback slot mismatch');
    const identity=old.stage1?.candidate?.dexNo!==item.stage1?.candidate?.dexNo,decision=old.passesExperimentalDoubleCheck!==item.passesExperimentalDoubleCheck;
    if(identity)changedIdentity++;if(decision)changedDecision++;if((identity||decision)&&!conflictSet.has(item.slot))outsideConflicts++;
   }
   stats.fallbackComparison={conflictSlots:conflicts.length,changedIdentity,changedDecision,outsideConflicts};
  }
  return {...r,recognitionStrategy:'exhaustive_fallback',stagedStats:stats};
 };
 const seen=badge.map(b=>b&&!b.badgeConflict?b.badge:null).filter(Boolean);
 if(seen.some((e,i)=>i&&order.indexOf(seen[i-1])>order.indexOf(e)))return fallback('badge_order_conflict');
 async function group(element){
  const g=await loadGroup(element);
  if(g.gallery.element!==element||g.gallery.revision!==revision)throw Error('staged gallery revision mismatch');
  const ids=new Set(g.gallery.refs.map(r=>r.dexNo));
  if(!ids.size||ids.size!==g.gallery.refs.length)throw Error('invalid staged gallery');
  return {g,ids};
 }
 async function evaluate(g,ids,i,domain,phase,forceFull=false){
  const element=g.gallery.element,k=element+':'+i;
  let entry=memo.get(k);
  if(!entry){
   let byElement=rankingsByCrop.get(crops[i]),shared=byElement?.get(element);
   if(shared){entry={scores:new Map(),prior:shared.prior,ranking:shared.ranking};stats.rankShared++}
   else{
    const rough=root.NuvellRecognitionCoarse.rankRGB(g.gallery,crops[i],106,106,g.gallery.refs.length);
    if(rough.length!==ids.size||new Set(rough.map(r=>r.dexNo)).size!==ids.size||rough.some(r=>!ids.has(r.dexNo)||!Number.isFinite(r.coarse)))throw Error('invalid staged ranking');
    entry={scores:new Map(),prior:rough.slice(0,30).map(r=>r.dexNo)};stats[phase+'Rank']++;
    const bytes=rough.length*16;
    if(stats.rankCachedBytes+bytes<=rankBudget){
     entry.ranking={element,revision,dexNos:Float64Array.from(rough,r=>r.dexNo),scores:Float64Array.from(rough,r=>r.coarse)};
     stats.rankCachedBytes+=bytes;if(!byElement){byElement=new Map();rankingsByCrop.set(crops[i],byElement)}byElement.set(element,{prior:entry.prior,ranking:entry.ranking});
    }
   }
   memo.set(k,entry);
  }
  const expand=ns=>{const pool=new Set(ns);for(const n of [...pool])for(const m of g.neighbors[n]||[])if(ids.has(m))pool.add(m);return pool};
  const full=expand([...entry.prior,...entry.scores.keys(),...domain]);
  async function read(pool){
   for(const n of pool){
    if(!ids.has(n))throw Error('candidate outside gallery');
    if(entry.scores.has(n))continue;
    const v=root.NuvellRecognitionPrecision.score(cv,crops[i],await g.getReference(n),'tile');
    if(!Number.isFinite(v))throw Error('invalid staged tile score');
    entry.scores.set(n,v);stats[phase+'Tile']++;
   }
   return rank([...pool].map(dexNo=>({element,dexNo,score:entry.scores.get(dexNo)})));
  }
  // Keep the complete coarse ranking. Only high-confidence interior
  // badges may tentatively reduce the initial expensive comparisons.
  if(initialPolicy==='adaptive'&&!forceFull&&phase==='initial'&&[i-1,i,i+1].every(j=>badge[j]?.badge===element&&!badge[j]?.badgeConflict)){
   const small=expand(entry.prior.slice(0,5)),a=await read(small);
   const n=a[0]?.dexNo,risky=(g.neighbors[n]||[]).some(v=>ids.has(v))||Object.entries(g.neighbors).some(([k,ns])=>ids.has(Number(k))&&ns.includes(n));
   if(small.size<full.size&&strong(a)&&!risky){entry.shortlist=true;return a}
  }
  entry.shortlist=false;return read(full);
 }
 const initial=Array(crops.length).fill(null),initialScope=guessed.flatMap((v,j)=>v?[j]:[]),initialTotal=initialScope.length;let initialDone=0;
 for(const element of order){
  const indices=guessed.flatMap((e,i)=>e===element?[i]:[]);
  if(!indices.length)continue;
  const {g,ids}=await group(element);
  for(const i of indices){
   initial[i]=await evaluate(g,ids,i,[],'initial');
   onProgress({phase:'attribute-first',element,slot:i,frameScope:initialScope,framePass:'attribute-first',done:++initialDone,total:initialTotal,overall:.08+.34*initialDone/Math.max(1,initialTotal)});
  }
 }
 // Only strong image matches with independently observed badges anchor
 // the frozen global original-dex sequence. Inferred badges cannot anchor.
 const anchorList=()=>initial.flatMap((rs,i)=>rs&&strong(rs)&&badge[i].badge===rs[0].element?[{slot:i,...rs[0]}]:[]);
 if(initialPolicy==='adaptive'){
  // Uncertain slots must not use shortened candidates as their nearest
  // attribute-routing anchors. Restore those anchors to all 30 first.
  const provisional=anchorList(),trusted=new Set(provisional.map(a=>a.slot)),near=root.NuvellRecognitionMixed.neighbors(slots.length,provisional,a=>a.slot),restore=new Set();
  for(let i=0;i<slots.length;i++)if(!trusted.has(i))for(const a of near[i])if(a&&memo.get(a.element+':'+a.slot)?.shortlist)restore.add(a.slot);
  for(const element of order){
   const selected=[...restore].filter(i=>initial[i][0].element===element);if(!selected.length)continue;
   const {g,ids}=await group(element);
   for(const i of selected){const old=initial[i][0].dexNo;initial[i]=await evaluate(g,ids,i,[],'initial',true);if(!strong(initial[i])||initial[i][0].dexNo!==old)return fallback('shortlist_routing_anchor_changed')}
  }
  stats.initialShortlistSlots=[...memo.values()].filter(e=>e.shortlist).length;stats.initialShortlistRestored=restore.size;
 }
 const anchors=anchorList();
 if(!anchors.length)return fallback('no_trusted_dex_anchors');
 if(anchors.some((a,i)=>i&&cmp(key(anchors[i-1]),key(a))>0))return fallback('dex_anchor_conflict');
 const anchorSlots=new Set(anchors.map(a=>a.slot)),jobs=new Map(),neighbors=root.NuvellRecognitionMixed.neighbors(slots.length,anchors,a=>a.slot);
 for(const s of slots){
  const i=s.slot;if(!badge[i])continue;
  const [l,r]=neighbors[i];
  const bounds=[l?key(l):[-1,0],r?key(r):[5,0]];
  const possible=order.filter((e,k)=>k>=bounds[0][0]&&k<=bounds[1][0]);
  s.possible=possible;s.originalDexBounds=bounds;
  if(anchorSlots.has(i)){
   s.element=initial[i][0].element;s.reason='badge_image_agreement';
  }else if(possible.length===1&&!badge[i].badgeConflict&&(!badge[i].badge||badge[i].badge===possible[0])){
   // Unique attribute from trusted neighbors; character identity remains
   // subject to the unchanged attribute-specific recognition pipeline.
   s.element=possible[0];s.reason='order_supported_attribute';
  }else if(initial[i]?.length>=2&&!badge[i].badgeConflict&&badge[i].badge===initial[i][0].element&&initial[i][0].score>=.75&&initial[i][0].score-initial[i][1].score>=.12&&inside(initial[i][0],bounds)&&[l,r].some(a=>a?.element===badge[i].badge)&&[l,r].every(a=>!a||a.element===badge[i].badge)){
   // At a single-attribute edge there is no opposite-side anchor. A clear
   // badge plus an independently separated same-attribute image leader
   // supports routing only; the original full ordered identity checks still apply.
   s.element=badge[i].badge;s.reason='badge_edge_supported_route';
  }else if(initial[i]&&strong(initial[i])&&!badge[i].badgeConflict&&badge[i].badge===initial[i][0].element&&inside(initial[i][0],bounds)){
   s.element=initial[i][0].element;s.reason='badge_image_agreement';
  }else{
   jobs.set(i,{bounds,possible,all:new Map(),domain:new Set(),verified:new Map()});
  }
  if(s.element)stats.assignedBeforeBoundary++;
 }
 stats.boundaryJobs=jobs.size;
 const boundaryTotal=[...jobs].reduce((s,[i,j])=>s+order.filter(e=>j.possible.includes(e)||memo.has(e+':'+i)).length,0);let boundaryDone=0;
 // Process only the deferred slots in their possible attribute ranges.
 // Preserve all previously compared competitors, even outside the interval.
 for(const element of order){
  const active=[...jobs].filter(([i,j])=>j.possible.includes(element)||memo.has(element+':'+i));
  if(!active.length)continue;
  const {g,ids}=await group(element),frameScope=active.map(([j])=>j);
  for(const [i,j] of active){
   const domain=g.gallery.refs.filter(r=>inside({element,dexNo:r.dexNo},j.bounds)).map(r=>r.dexNo);
   for(const n of domain)j.domain.add(n);
   const rs=await evaluate(g,ids,i,domain,'boundary');
   for(const r of rs){if(j.all.has(r.dexNo))throw Error('duplicate boundary identity');j.all.set(r.dexNo,r)}
   onProgress({phase:'boundary-range',element,slot:i,frameScope,done:++boundaryDone,total:boundaryTotal,overall:.42+.08*boundaryDone/Math.max(1,boundaryTotal)});
  }
 }
 const eligible=new Map(),strictEligible=new Set(),shadow=new Map(),shadowRisk=new Set(),runShadow=new Map(),runGroups=new Map();
 for(const [i,j] of jobs){
  const all=rank(j.all.values()),within=all.filter(r=>j.domain.has(r.dexNo)),candidate=within[0]??null;
  const d={bounds:j.bounds,rangeSize:j.domain.size,compared:all.length,candidate,rangeMargin:within.length>1?candidate.score-within[1].score:null,globalMargin:all.length>1?all[0].score-all[1].score:null,outsideTop:all.find(r=>!j.domain.has(r.dexNo))??null,passed:false,reason:'boundary_image_ambiguous'};
  slots[i].boundaryEvidence=d;
  if(candidate&&all[0].dexNo===candidate.dexNo&&strong(all)&&!badge[i].badgeConflict&&(!badge[i].badge||badge[i].badge===candidate.element)){eligible.set(i,j);strictEligible.add(i)}
  // A shadow cannot route a slot, become an anchor or replace any strict decision.
  // Require consecutive trusted anchors of neighboring attributes and retain
  // the full union of both ranges, top-30 competitors and known risk rivals.
  const [l,r]=neighbors[i];
  if(boundaryAudit&&l&&r&&r.slot-l.slot>=2&&r.slot-l.slot<=5&&order.indexOf(r.element)-order.indexOf(l.element)===1&&j.possible.length===2&&candidate&&all[0].dexNo===candidate.dexNo&&inside(candidate,j.bounds)&&candidate.score>=.75&&d.globalMargin>=.30&&(j.domain.size===1||d.rangeMargin>=.30)&&!badge[i].badgeConflict&&(!badge[i].badge||badge[i].badge===candidate.element)){
   const item={left:l.slot,right:r.slot,candidate,compared:all.length,firstMargin:d.globalMargin};
   if(r.slot-l.slot===2){shadow.set(i,item);eligible.set(i,j)}
   else if(badge[i].badge===candidate.element){runShadow.set(i,item)}
  }
 }
 // A contiguous run must qualify in its entirety before any additional verify work.
 for(const [i,a] of runShadow){
  if(i!==a.left+1)continue;
  const indices=Array.from({length:a.right-a.left-1},(_,k)=>a.left+k+1);
  if(!indices.every(n=>{const v=runShadow.get(n);return v&&v.left===a.left&&v.right===a.right&&jobs.has(n)})||indices.some((n,k)=>k&&cmp(key(runShadow.get(indices[k-1]).candidate),key(runShadow.get(n).candidate))>0))continue;
  runGroups.set(a.left,indices);
  for(const n of indices){shadow.set(n,runShadow.get(n));eligible.set(n,jobs.get(n))}
 }
 const verifyTotal=[...eligible.values()].reduce((s,j)=>s+new Set([...j.all.values()].map(r=>r.element)).size,0);let verifyDone=0;
 for(const element of order){
  const active=[...eligible].filter(([,j])=>[...j.all.values()].some(r=>r.element===element));
  if(!active.length)continue;
  const {g,ids}=await group(element),frameScope=active.map(([j])=>j);
  for(const [i,j] of active){
   for(const r of j.all.values())if(r.element===element){
    if(shadow.has(i)&&r.dexNo===shadow.get(i).candidate.dexNo&&((g.neighbors[r.dexNo]||[]).length||Object.values(g.neighbors).some(ns=>ns.includes(r.dexNo))))shadowRisk.add(i);
    if(!ids.has(r.dexNo))throw Error('boundary reference changed');
    const s=root.NuvellRecognitionPrecision.score(cv,crops[i],await g.getReference(r.dexNo),'verify');
    if(!Number.isFinite(s))throw Error('invalid boundary verify score');
    j.verified.set(r.dexNo,{...r,score:s});if(strictEligible.has(i)){const entry=memo.get(element+':'+i);retained.write(entry,r.dexNo,'verify',s);stats.boundaryVerify++}else stats.boundaryShadowVerify=(stats.boundaryShadowVerify??0)+1;
   }
   onProgress({phase:'boundary-verify',element,slot:i,frameScope,done:++verifyDone,total:verifyTotal,overall:.50+.05*verifyDone/Math.max(1,verifyTotal)});
  }
 }
 for(const [i,j] of eligible){
  if(j.verified.size!==j.all.size)throw Error('incomplete boundary verification');
  const all=rank(j.verified.values()),d=slots[i].boundaryEvidence;
  if(shadow.has(i)){
   const a=shadow.get(i),top=all[0],gap=all.length>1?top.score-all[1].score:null;
   d.boundedShadow={...a,secondImageTop:top,secondMargin:gap,verified:all.length,knownRisk:shadowRisk.has(i),imageEligible:top.dexNo===a.candidate.dexNo&&inside(top,j.bounds)&&top.score>=.70&&gap!==null&&gap>=.30&&!shadowRisk.has(i),passed:false,auditOnly:true};
  }
  if(!strictEligible.has(i))continue;
  d.secondImageTop=all[0];d.secondMargin=all.length>1?all[0].score-all[1].score:null;
  d.passed=strong(all)&&all[0].dexNo===d.candidate.dexNo&&inside(all[0],j.bounds);
  if(!d.passed){
   let current=null;
   const retry=await root.NuvellRecognitionMixed.boundaryRetry(d,j,async r=>{
    if(current?.g.gallery.element!==r.element)current=await group(r.element);
    if(!current.ids.has(r.dexNo))throw Error('boundary retry reference changed');
    const entry=memo.get(r.element+':'+i),prior=retained.read(entry,r.dexNo,'retry');if(prior!==undefined)return prior;
    const value=root.NuvellRecognitionPrecision.score(cv,crops[i],await current.g.getReference(r.dexNo),'retry');retained.write(entry,r.dexNo,'retry',value);stats.boundaryRetry++;return value
   });
   if(retry){d.retry=retry;if(retry.passed)d.passed=true}
  }
  d.reason=d.passed?'boundary_range_agreement':'boundary_final_disagreement';
  if(d.passed){slots[i].element=all[0].element;slots[i].reason=d.reason}
 }
 // Guard against multiple deferred solutions whose order conflicts.
 const assigned=slots.filter(s=>s.element);
 if(assigned.some((s,i)=>i&&order.indexOf(assigned[i-1].element)>order.indexOf(s.element)))return fallback('staged_attribute_order_conflict');
 const prepared={consistent:true,anchors,slots};let processed=0;const groupTotal=assigned.length;
 const report=await root.NuvellRecognitionMixed.recognize({evidence:badge,revision,prepared,runGroup:async(element,indices)=>{
  const {g}=await group(element);
  const initialEvidence=indices.map(i=>memo.get(element+':'+i));
  stats.rankReused+=initialEvidence.filter(e=>e?.ranking).length;
  const r=await root.NuvellRecognitionOrdered.runRGB({...g,cv,crops:indices.map(i=>crops[i]),observations:observations?indices.map(i=>observations[i]):undefined,initialEvidence,retained,finalPolicy,initialPolicy,onProgress:p=>{const stage={initial:0,range:1,final:2}[p.phase]??0;const fraction=(stage+(p.total?p.done/p.total:0))/3;onProgress({...p,element,slot:indices[p.done-1],frameScope:assigned.map(s=>s.slot),framePass:'ordered-all',frameStep:stage+1,overall:.55+.38*(processed+indices.length*fraction)/Math.max(1,groupTotal)})}});processed+=indices.length;return r;
 }});
 if(initialPolicy==='adaptive'&&report.results.some(r=>{
  const a=initial[r.slot]?.[0];return a&&memo.get(a.element+':'+r.slot)?.shortlist&&r.stage1?.candidate?.dexNo!==a.dexNo
 }))return fallback('shortlist_routing_identity_changed',report);
 // Any discovered sequence or identity contradiction must not be silently
 // accepted. The exhaustive strategy remains the fail-closed comparison path.
 if(report.results.some(r=>r.reasons?.includes('mixed_dex_order_conflict')||r.reasons?.includes('boundary_identity_conflict')))return fallback('staged_identity_order_conflict',report);
 if(boundaryAudit){
  const strict=(r,a)=>r?.passesExperimentalDoubleCheck===true&&r.stage1?.strictPass===true&&r.reasons?.length===0&&r.headTail?.head===true&&r.headTail?.tail===true&&r.stage1.candidate?.dexNo===a.dexNo&&r.proposal?.dexNo===a.dexNo&&r.stage1.candidate?.element===a.element;
  let considered=0,eligible=0;
  for(const [i,a] of shadow){
   const d=slots[i].boundaryEvidence.boundedShadow,[l,r]=neighbors[i];
   d.anchorsVerified=strict(report.results[l.slot],l)&&strict(report.results[r.slot],r);
   d.wouldPass=d.imageEligible&&d.anchorsVerified&&!slots[i].boundaryEvidence.passed&&report.results[i].reasons?.length===1&&report.results[i].reasons[0]==='attribute_ambiguous';
   considered++;
  }
  // Every member independently wins both image comparisons and the entire
  // run remains between the same two original strict anchors. No chaining.
  const runAudit=[];
  for(const [left,indices] of runGroups){
   const evidence=indices.map(i=>slots[i].boundaryEvidence.boundedShadow);
   const pass=evidence.every(d=>d.wouldPass)&&evidence.every((d,k)=>!k||cmp(key(evidence[k-1].secondImageTop),key(d.secondImageTop))<=0);
   for(const d of evidence){d.runLength=indices.length;d.runWouldPass=pass;d.wouldPass=pass}
   runAudit.push({left,right:left+indices.length+1,length:indices.length,wouldPass:pass});
  }
  eligible=[...shadow.keys()].filter(i=>slots[i].boundaryEvidence.boundedShadow.wouldPass).length;
  stats.boundaryShadow={considered,eligible,auditOnly:true,runAudit};
 }
 return {...report,recognitionStrategy:'attribute_first_experimental',stagedStats:stats,retainedEvidenceStats:retained.stats};
}
root.NuvellRecognitionStaged=Object.freeze({runRGB});
})(globalThis);
