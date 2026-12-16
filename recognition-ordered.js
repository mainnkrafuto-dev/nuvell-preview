/* Experimental ordered recognition pipeline. Pure orchestration; pixel scorers
 * and reference provider are injected. No storage, ownership, or network writes. */
(function(root){'use strict';
const elements=['火','水','木','光','闇'],ranked=rs=>rs.filter(r=>Number.isFinite(r.precise)).sort((a,b)=>b.precise-a.precise||a.dexNo-b.dexNo);
const valid=r=>!!r&&elements.includes(r.element),key=r=>[elements.indexOf(r.element),-r.dexNo];
const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1],lo0=[-1,0],hi0=[5,0],inside=(r,[lo,hi])=>valid(r)&&cmp(lo,key(r))<=0&&cmp(key(r),hi)<=0;
const invalid=rs=>rs.some(r=>!Number.isFinite(r.precise)),nums=s=>[...s].sort((a,b)=>a-b);
// Exclusive neighbors: never allow an anchor to validate its own slot.
function neighborBounds(values){const out=Array(values.length);let l=null,r=null;
 for(let i=0;i<values.length;i++){out[i]=[l?key(l):lo0,hi0];if(values[i])l=values[i]}
 for(let i=values.length-1;i>=0;i--){out[i][1]=r?key(r):hi0;if(values[i])r=values[i]}
 return out}
function windows(results){
 const anchors=[];
 results.forEach((rs,i)=>{const a=ranked(rs);if(a.length>=2&&valid(a[0])&&!invalid(rs)&&a[0].precise>=.85&&a[0].precise-a[1].precise>=.12)anchors.push([i,a[0]])});
 const consistent=!anchors.some((a,i)=>i&&cmp(key(anchors[i-1][1]),key(a[1]))>0);
 if(!consistent)return {consistent,all:new Map(),weak:new Set()};
 const all=new Map(),weak=new Set(),values=Array(results.length).fill(null);for(const [i,r] of anchors)values[i]=r;
 const bounds=neighborBounds(values);for(let i=0;i<results.length;i++){all.set(i,bounds[i]);if(!values[i])weak.add(i)}
 return {consistent,all,weak};
}
function proposals(results){
 const lists=results.map(ranked),keys=[...new Map(lists.flat().filter(r=>valid(r)&&r.precise>.75).map(r=>[key(r).join(','),key(r)])).values()].sort(cmp);
 const pos=new Map(keys.map((k,i)=>[k.join(','),i+1])),tree=Array.from({length:keys.length+1},()=>[0,-1]),nodes=[];
 function query(k){let best=[0,-1];while(k){if(tree[k][0]>best[0])best=tree[k];k-=k&-k}return best}
 function update(k,v){while(k<tree.length){if(v[0]>tree[k][0])tree[k]=v;k+=k&-k}}
 lists.forEach((rs,i)=>{const updates=[];for(const r of rs){if(!valid(r)||r.precise<=.75)continue;const k=pos.get(key(r).join(',')),[prior,parent]=query(k),idx=nodes.length;nodes.push([i,r,parent]);updates.push([k,[prior+r.precise-.75,idx]])}for(const [k,v] of updates)update(k,v)});
 let idx=query(keys.length)[1];const selected=new Map();while(idx>=0){const [i,r,parent]=nodes[idx];selected.set(i,r);idx=parent}
 return lists.map((rs,i)=>{const r=selected.get(i)||null,top=rs[0]||null,reasons=[];
  if(invalid(results[i]))reasons.push('invalid_image_score');if(top&&!valid(top))reasons.push('unknown_image_attribute');
  if(!r)reasons.push('sequence_gap');else if(top.dexNo!==r.dexNo)reasons.push('order_conflicts_with_image');
  if(!top||top.precise<.85)reasons.push('weak_image');if(rs.length<2||top.precise-rs[1].precise<.12)reasons.push('ambiguous_image');
  return {slot:i,proposal:r,imageTop:top,reasons,autoRegister:false}
 });
}
function evidence(rs,ids,bounds){
 const set=new Set(ids),scores=ranked(rs),within=scores.filter(r=>set.has(r.dexNo)),outside=scores.filter(r=>!set.has(r.dexNo));
 const present=new Set(rs.map(r=>r.dexNo));if(ids.some(n=>!present.has(n)))throw Error('incomplete range comparison');
 if(invalid(rs)||within.length!==set.size)return {rangeSize:set.size,rangeWinnerAgrees:false,invalidScores:true,rangeMargin:null,singleCandidate:false,rangeSeparated:false};
 const top=scores[0]||null,winner=within[0]||null,gap=within.length>1?winner.precise-within[1].precise:null;
 const agrees=!!(top&&winner&&top.dexNo===winner.dexNo&&inside(winner,bounds));
 return {rangeSize:set.size,bounds,bothAnchors:cmp(bounds[0],lo0)!==0&&cmp(bounds[1],hi0)!==0,imageTop:top,rangeTop:winner,rangeRunnerUp:within[1]||null,outsideTop:outside[0]||null,rangeMargin:gap,globalMargin:scores.length>1?top.precise-scores[1].precise:null,rangeWinnerAgrees:agrees,singleCandidate:set.size===1,rangeSeparated:agrees&&(set.size===1||gap!==null&&gap>=.12),invalidScores:false};
}
function recovery(primary,alternate,bounds,ids){
 const a=ranked(primary),b=ranked(alternate),pool=new Set(alternate.map(r=>r.dexNo));
 if([...primary.map(r=>r.dexNo),...ids].some(n=>!pool.has(n)))throw Error('incomplete range recovery pool');
 return a.length>=2&&b.length>=2&&!invalid(primary)&&!invalid(alternate)&&valid(a[0])&&inside(b[0],bounds)&&a[0].precise<.85&&a[0].precise-a[1].precise>=.12&&a[0].dexNo===b[0].dexNo&&ids.includes(b[0].dexNo)&&b[0].precise>=.85&&b[0].precise-b[1].precise>=.12;
}
function directions(candidates){
 const out=candidates.map(()=>({head:false,tail:false,previousDexNo:null,nextDexNo:null}));
 for(const reverse of [false,true]){let prev=null;for(let k=0;k<candidates.length;k++){const i=reverse?candidates.length-1-k:k,r=candidates[i];out[i][reverse?'nextDexNo':'previousDexNo']=prev?.dexNo??null;
  if(!valid(r))continue;out[i][reverse?'tail':'head']=!prev||(reverse?cmp(key(r),key(prev))<=0:cmp(key(prev),key(r))<=0);prev=r}}
 return out;
}
function finalBounds(ps){
 const a=ps.map(p=>p.proposal).filter(Boolean);if(a.some((r,i)=>i&&cmp(key(a[i-1]),key(r))>0))throw Error('unordered provisional sequence');
 return neighborBounds(ps.map(p=>p.proposal));
}
function recheck(p,rs,bounds,element){
 const a=ranked(rs),top=a[0]||null,reasons=[...p.reasons];
 if(!p.proposal||!top||p.proposal.dexNo!==top.dexNo)reasons.push('second_image_disagreement');
 if(invalid(rs))reasons.push('second_invalid_image_score');
 if(top&&!valid(top))reasons.push('second_unknown_image_attribute');
 if(!inside(top,bounds))reasons.push('second_order_conflict');
 if(!top||top.element!==element)reasons.push('attribute_conflict');
 if(!top||top.precise<.85)reasons.push('second_weak_image');
 const gap=a.length>1?top.precise-a[1].precise:null;
 if(gap===null||gap<.12)reasons.push('second_ambiguous_image');
 return {slot:p.slot,proposal:p.proposal,imageTop:p.imageTop,secondImageTop:top,secondMargin:gap,bounds,reasons,passesExperimentalDoubleCheck:!reasons.length,autoRegister:false};
}
const formation={'進化前':0,'未進化':0,'獣神化前':0,'真獣神化前':0,'進化':1,'神化':1,'獣神化':2,'獣神化・改':3,'獣神化改':3,'真獣神化':4};
function initialPoolShadow(results,topIds,expand,domain,fullWindows){
 const strong=rs=>rs.length>=2&&valid(rs[0])&&!invalid(rs)&&rs[0].precise>=.85&&rs[0].precise-rs[1].precise>=.12;
 const full=results.map(ranked),base=proposals(full),out={};
 for(const k of [5,10,15]){
  const small=full.map((rs,i)=>{const keep=expand(topIds[i].slice(0,k));return rs.filter(r=>keep.has(r.dexNo))});
  const adaptive=small.map((rs,i)=>strong(rs)?rs:full[i]);
  for(const [name,trial] of [['fixed',small],['adaptive',adaptive]]){
   const win=windows(trial),ps=proposals(trial);
   const a={slots:0,full:0,compared:0,expandedToFull:0,winnerChanges:0,runnerUpChanges:0,newStrong:0,lostStrong:0,proposalChanges:0,initialDecisionChanges:0,anchorConsistencyChanges:Number(win.consistent!==fullWindows.consistent),boundsChanges:0,fullRangeUnion:0,trialRangeUnion:0};
   for(let i=0;i<full.length;i++){
    const f=full[i],r=trial[i];if(!f.length)continue;
    a.slots++;a.full+=f.length;a.compared+=r.length;a.expandedToFull+=Number(name==='adaptive'&&!strong(small[i])&&small[i].length<f.length);
    a.winnerChanges+=Number(f[0]?.dexNo!==r[0]?.dexNo);a.runnerUpChanges+=Number(f[1]?.dexNo!==r[1]?.dexNo);
    a.newStrong+=Number(!strong(f)&&strong(r));a.lostStrong+=Number(strong(f)&&!strong(r));
    a.proposalChanges+=Number(base[i].proposal?.dexNo!==ps[i].proposal?.dexNo);a.initialDecisionChanges+=Number(!base[i].reasons.length!==!ps[i].reasons.length);
    const b=fullWindows.all.get(i),d=win.all.get(i);
    a.boundsChanges+=Number(JSON.stringify(b)!==JSON.stringify(d));
    a.fullRangeUnion+=new Set([...f.map(x=>x.dexNo),...(b?domain(b):[])]).size;
    a.trialRangeUnion+=new Set([...r.map(x=>x.dexNo),...(d?domain(d):[])]).size;
   }
   out[k+'_'+name]=a;
  }
 }
 return out;
}
function registration(results,byDex){
 const slots=results.map(x=>{
  const n=x.stage1.candidate?.dexNo??null,row=byDex.get(n),ids=row?.terminalCandidates||[],mappingReasons=[];
  let mappingDecision='unresolved',suggestedDexNo=null;
  if(!row)mappingReasons.push('missing_source');
  else if(!ids.length||new Set(ids).size!==ids.length)mappingReasons.push('invalid_targets');
  else{
   for(const id of ids){const t=byDex.get(id);if(!t||t.mappingStatus!=='active'||t.terminalCandidates?.length!==1||t.terminalCandidates[0]!==id)mappingReasons.push('target_not_active');else if(t.element!==row.element||t.acquisition!==row.acquisition)mappingReasons.push('target_filter_conflict')}
   if(!mappingReasons.length){
    if(row.mappingStatus==='active'&&ids.length===1&&ids[0]===n){mappingDecision='exact_active';suggestedDexNo=n}
    else if(row.mappingStatus==='approved_successor'&&ids.length===1&&ids[0]!==n){mappingDecision='approved_successor';suggestedDexNo=ids[0]}
    else if(row.mappingStatus==='single_source_candidate'&&ids.length===1){const t=byDex.get(ids[0]);if(!row.sourcePage||row.sourcePage!==t.sourcePage||(formation[row.formation]??-1)<0||(formation[t.formation]??-1)<=(formation[row.formation]??-1))mappingReasons.push('unverified_single_source_relationship');else{mappingDecision='single_target_review';suggestedDexNo=ids[0]}}
    else if(['review_branch','review_same_stage'].includes(row.mappingStatus))mappingDecision='choose_target';
    else mappingReasons.push('unsupported_mapping');
   }
  }
  const audited=n!==null&&x.proposal?.dexNo===n&&x.passesExperimentalDoubleCheck&&x.headTail.head&&x.headTail.tail;
  const decision=!audited?'recognition_review':['exact_active','approved_successor'].includes(mappingDecision)?'registration_preview':['single_target_review','choose_target'].includes(mappingDecision)?'mapping_review':'mapping_unresolved';
  return {slot:x.slot,sourceDexNo:n,targetCandidates:[...ids],suggestedDexNo,mappingDecision,mappingReasons,decision,autoRegister:false};
 });
 const counts={},mappingCounts={};for(const x of slots){counts[x.decision]=(counts[x.decision]||0)+1;mappingCounts[x.mappingDecision]=(mappingCounts[x.mappingDecision]||0)+1}
 return {slots,counts,mappingCounts,autoRegister:false};
}
async function run(options){
 const {rows,element,revision,count,holds=[],neighbors={},rankSlot,scoreSlot,backgroundEligible=null,backgroundSlot=null,alternateObservation=null,fineSlot=null,finalPoolAudit=null,initialPoolAudit=null,fastRetries=false,finalPolicy='full',initialShortlist=null,onProgress=()=>{}}=options;
 if(initialShortlist!==null&&(!Array.isArray(initialShortlist)||initialShortlist.length!==count||initialShortlist.some(x=>typeof x!=='boolean')||finalPolicy!=='selective'))throw Error('invalid experimental initial shortlist');
 if(!elements.includes(element)||!revision||!Number.isSafeInteger(count)||count<1||!Array.isArray(rows))throw Error('invalid recognition batch');
 const byDex=new Map(rows.map(r=>[r.dexNo,r]));if(byDex.size!==rows.length||rows.some(r=>!Number.isSafeInteger(r.dexNo)||r.dexNo<1))throw Error('invalid catalog identity');
 const gallery=rows.filter(r=>r.element===element&&r.acquisition==='gacha'),allowed=new Set(gallery.map(r=>r.dexNo)),hold=new Set(holds);
 if(!allowed.size||hold.size!==holds.length||holds.some(i=>!Number.isInteger(i)||i<0||i>=count))throw Error('invalid recognition gallery or slots');
 if(!['full','selective'].includes(finalPolicy))throw Error('invalid final verification policy');
 // Risk adjacency is treated as undirected even if catalog data is not.
 const risky=new Set();for(const [n,others] of Object.entries(neighbors))for(const rival of others||[])if(allowed.has(Number(n))&&allowed.has(rival)){risky.add(Number(n));risky.add(rival)}
 const expand=ids=>{const p=new Set(ids);for(const n of [...p])for(const m of neighbors[n]||[])if(allowed.has(m))p.add(m);return p};
 const domain=b=>gallery.filter(r=>inside(r,b)).map(r=>r.dexNo);
 async function score(i,n,mode,coarse,includeCoarse=false){
  if(!allowed.has(n))throw Error('candidate outside selected filter');
  const r=byDex.get(n),precise=await scoreSlot(i,n,mode);
  if(!Number.isFinite(precise))throw Error('invalid precision score');
  return {dexNo:n,element:r.element,acquisition:r.acquisition,terminalCandidates:r.terminalCandidates,mappingStatus:r.mappingStatus,...(includeCoarse?{coarse}:{}),precise};
 }
 async function compare(i,pool,mode){const out=[];for(const n of nums(pool))out.push(await score(i,n,mode));return out}
 // A retry can pass only when its original leader reaches the absolute
 // gate. Test that leader first; all rivals are still evaluated on a
 // potential pass. An early stop is explicitly reported as partial evidence.
 async function retryComparison(i,pool,target){
  if(!fastRetries||!target||!pool.has(target))return {scores:await compare(i,pool,'retry')};
  const first=await score(i,target,'retry');
  if(first.precise<.85)return {scores:null,targetScore:first,stop:'target_below_threshold'};
  const scores=[];for(const n of nums(pool))scores.push(n===target?first:await score(i,n,'retry'));
  return {scores};
 }
 const results=[],topIds=[],shortened=new Map();
 for(let i=0;i<count;i++){
  if(hold.has(i)){results.push([]);topIds.push([]);continue}
  const ranking=await rankSlot(i);
  if(ranking.length!==allowed.size||new Set(ranking.map(r=>r.dexNo)).size!==allowed.size||ranking.some(r=>!allowed.has(r.dexNo)||!Number.isFinite(r.coarse)))throw Error('incomplete coarse ranking');
  const coarse=new Map(ranking.map(r=>[r.dexNo,r.coarse])),top=[...ranking].sort((a,b)=>b.coarse-a.coarse||a.dexNo-b.dexNo).slice(0,30);
  topIds.push(top.map(r=>r.dexNo));const p=expand(top.map(r=>r.dexNo)),out=[];
  const small=initialShortlist?.[i]?expand(top.slice(0,5).map(r=>r.dexNo)):p;
  for(const n of nums(small))out.push(await score(i,n,'tile',coarse.get(n),true));
  const a=ranked(out),strong=a.length>=2&&a[0].precise>=.85&&a[0].precise-a[1].precise>=.12&&!risky.has(a[0].dexNo);
  if(small.size<p.size&&strong)shortened.set(i,{initialPool:p.size,shortPool:small.size,leader:a[0].dexNo});
  else for(const n of nums(p))if(!small.has(n))out.push(await score(i,n,'tile',coarse.get(n),true));
  results.push(out.sort((a,b)=>b.precise-a.precise||b.coarse-a.coarse||a.dexNo-b.dexNo));onProgress({phase:'initial',done:i+1,total:count});
 }
 const initial=proposals(results),win=windows(results),expanded={},recovered={},ev={};
 async function fullFallback(reason){
  onProgress({phase:'initial',done:0,total:count,reason});
  const r=await run({...options,initialShortlist:null});
  return {...r,initialExperiment:{shortenedSlots:0,omittedInitialComparisons:0,fallback:reason,attemptedSlots:shortened.size}};
 }
 if(shortened.size){
  if(!win.consistent)return fullFallback('initial_anchor_conflict');
  for(const [i,a] of shortened){
   const b=win.all.get(i),p=initial[i];
   if(!b||cmp(b[0],lo0)===0||cmp(b[1],hi0)===0||!inside(p.proposal,b)||p.reasons.length||p.proposal?.dexNo!==a.leader)return fullFallback('initial_range_or_proposal_conflict');
  }
 }
 // A shadow is meaningful only against the actual complete top-30 pool.
 if(initialPoolAudit&&!shortened.size)initialPoolAudit(initialPoolShadow(results,topIds,expand,domain,win));
 for(const [i,b] of win.all){
  if(hold.has(i))continue;
  const ids=domain(b),prior=new Map(results[i].map(r=>[r.dexNo,r]));
  // Compare every candidate in the ordered interval, including known
  // direct risk neighbors on the experimental shortened path.
  for(const n of shortened.has(i)?expand(ids):ids)if(!prior.has(n))prior.set(n,await score(i,n,'tile',null,true));
  results[i]=ranked([...prior.values()]);expanded[i]=ids.length;ev[i]=evidence(results[i],ids,b);
  const a=results[i];
  if(win.weak.has(i)&&a.length>=2&&a[0].precise<.85&&a[0].precise-a[1].precise>=.12){
   const pool=expand(prior.keys()),trial=await retryComparison(i,pool,a[0].dexNo),alt=trial.scores,passed=alt!==null&&recovery(a,alt,b,ids);
   recovered[i]={passed,rangeSize:ids.length,compared:alt?pool.size:1,bounds:b,initialTop:a[0],alternateTop:alt?ranked(alt).slice(0,2):[],...(trial.stop?{stop:trial.stop,targetScore:trial.targetScore,candidatePoolSize:pool.size}:{})};
   if(passed){results[i]=alt;ev[i]=evidence(alt,ids,b)}
  }onProgress({phase:'range',done:i+1,total:count});
 }
 const ps=proposals(results),candidates=ps.map(p=>p.imageTop),dir=directions(candidates);
 ps.forEach((p,i)=>{if(ev[i]&&!ev[i].rangeWinnerAgrees)p.reasons.push('range_image_disagreement');if(!dir[i].head||!dir[i].tail)p.reasons.push('directional_order_conflict')});
 const bounds=finalBounds(ps.map(p=>p.reasons.length?{...p,proposal:null}:p)),checked=[];
 // No shortened result may take a weak-image rescue or a partial final
 // verifier. Restore the original full group before any such decision.
 for(const [i,a] of shortened){
  const p=ps[i],e=ev[i],b=bounds[i],pool=expand([...domain(b),...results[i].map(r=>r.dexNo)]),scored=new Set(results[i].map(r=>r.dexNo));
  if(p.reasons.length||initial[i].reasons.length||p.proposal?.dexNo!==a.leader||candidates[i]?.dexNo!==a.leader||!dir[i].head||!dir[i].tail||!e?.bothAnchors||!e.rangeWinnerAgrees||!e.rangeSeparated||e.invalidScores||!(e.globalMargin>=.12)||!inside(p.proposal,b)||risky.has(a.leader)||pool.size<2||[...pool].some(n=>!scored.has(n)))return fullFallback('expanded_range_or_final_conflict');
 }
 for(let i=0;i<count;i++){
  const b=bounds[i],p=ps[i],stage1={candidate:candidates[i],strictPass:!p.reasons.length,rangeEvidence:ev[i]??null,reasons:[...p.reasons]};
  if(hold.has(i)){const item=recheck(p,[],b,element);item.reasons.push('occluded_capture');checked.push({...item,rangeSize:0,compared:0,passesExperimentalDoubleCheck:false,stage1,headTail:dir[i]});continue}
  const ids=domain(b),pool=expand([...ids,...results[i].map(r=>r.dexNo)]);
  if(finalPolicy==='selective'){
   const e=ev[i],target=p.proposal?.dexNo,first=initial[i],scored=new Set(results[i].map(x=>x.dexNo));
   // Use existing strict gates; no new score threshold and no omitted
   // first-stage competitor. Both independent adjacent anchor bounds,
   // full range evidence and forward/backward order must already agree.
   // Risk pairs, unresolved weak candidates, endpoints and incomplete
   // evidence retain the original full verifier and recovery pipeline.
   const eligible=win.consistent&&!p.reasons.length&&target===first.proposal?.dexNo&&target===candidates[i]?.dexNo&&dir[i].head&&dir[i].tail&&e?.bothAnchors&&e.rangeWinnerAgrees&&e.rangeSeparated&&!e.invalidScores&&e.globalMargin>=.12&&inside(p.proposal,b)&&!risky.has(target)&&pool.size>=2&&[...pool].every(n=>scored.has(n));
   // A successful range retry already compared the entire competing pool
   // with the alternate central patch and held/full-region scorer. Reuse
   // those actual scores only if the final pool is also fully covered.
   // The original proposal must have agreed and failed only absolute score.
   const rescue=recovered[i];
   if(eligible&&win.weak.has(i)&&rescue?.passed&&first.reasons.length===1&&first.reasons[0]==='weak_image'&&rescue.initialTop?.dexNo===target&&rescue.alternateTop?.[0]?.dexNo===target&&rescue.compared===scored.size){
    const prior=recheck(p,results[i].filter(r=>pool.has(r.dexNo)),b,element);
    if(prior.passesExperimentalDoubleCheck){
     checked.push({...prior,rangeSize:ids.length,compared:0,finalVerification:{mode:'range_retry_reused_experiment',omittedComparisons:pool.size,reusedComparisons:pool.size,scoreMode:'retry'},rangeRecovery:rescue,stage1,headTail:dir[i]});
     onProgress({phase:'final',done:i+1,total:count});continue
    }
   }
   if(eligible&&!win.weak.has(i)&&!rescue&&!first.reasons.length){
    // Compatibility pass flag is experimental acceptance only. Do not
    // fabricate a second-image score or claim a second-image match.
    checked.push({slot:p.slot,proposal:p.proposal,imageTop:p.imageTop,secondImageTop:null,secondMargin:null,bounds:b,reasons:[],passesExperimentalDoubleCheck:true,autoRegister:false,rangeSize:ids.length,compared:0,finalVerification:{mode:'stage1_only_experiment',omittedComparisons:pool.size},rangeRecovery:null,...(shortened.has(i)?{initialVerification:{mode:'adaptive_top5_experiment',...shortened.get(i)}}:{}),stage1,headTail:dir[i]});
    onProgress({phase:'final',done:i+1,total:count});continue
   }
  }
  const verified=await compare(i,pool,'verify');
  const item=recheck(p,verified,b,element);item.rangeSize=ids.length;item.compared=pool.size;if(finalPolicy==='selective')item.finalVerification={mode:'full',omittedComparisons:0};
  // No pruning in the actual result: assess hypothetical shortlist policies
  // against the already-computed full verifier output at negligible extra
  // image cost. Retain leader, first-stage top K, close first-stage rivals
  // and their catalog risk neighbors. Missing winner/runner or changed
  // decision is measured, not silently accepted.
  if(finalPoolAudit){
   const ordered=ranked(results[i]),fullRank=ranked(verified),variants={};
   for(const k of [5,10,15]){
    const keep=expand([...ordered.slice(0,k).map(x=>x.dexNo),...ordered.filter(x=>ordered[0]&&ordered[0].precise-x.precise<=.12).map(x=>x.dexNo),...(p.proposal?[p.proposal.dexNo]:[])]);
    const subset=verified.filter(x=>keep.has(x.dexNo)),rank=ranked(subset),trial=recheck(p,subset,b,element);
    variants[k]={compared:subset.length,winnerChanges:Number(rank[0]?.dexNo!==fullRank[0]?.dexNo),runnerUpChanges:Number(rank[1]?.dexNo!==fullRank[1]?.dexNo),decisionChanges:Number(trial.passesExperimentalDoubleCheck!==item.passesExperimentalDoubleCheck)};
   }
   finalPoolAudit(pool.size,variants);
  }
  if(!win.consistent){item.reasons.push('initial_anchor_conflict');item.passesExperimentalDoubleCheck=false}
  if(item.reasons.length===1&&item.reasons[0]==='second_weak_image'&&!recovered[i]?.passed){
   const trial=await retryComparison(i,pool,p.proposal?.dexNo);
   if(trial.stop){
    item.weakImageRetry={imageTop:null,margin:null,reasons:['second_weak_image'],passed:false,stop:trial.stop,targetScore:trial.targetScore,compared:1,candidatePoolSize:pool.size}
   }else{
    const alt=recheck(p,trial.scores,b,element);
    item.weakImageRetry={imageTop:alt.secondImageTop,margin:alt.secondMargin,reasons:alt.reasons,passed:alt.passesExperimentalDoubleCheck};
    if(alt.passesExperimentalDoubleCheck){item.reasons=[];item.passesExperimentalDoubleCheck=true}
   }
  }
  // Only rescue an already-consistent original identity with weak absolute
  // image scores. Never rescue a different winner, insufficient separation,
  // a missing slot, order contradiction or a failed attribute assignment.
  if(backgroundEligible&&backgroundSlot&&win.consistent&&dir[i].head&&dir[i].tail&&ev[i]?.rangeWinnerAgrees&&p.proposal?.dexNo===candidates[i]?.dexNo&&item.secondImageTop?.dexNo===p.proposal?.dexNo&&item.reasons.length&&item.reasons.every(r=>r==='weak_image'||r==='second_weak_image')&&await backgroundEligible(i,p.proposal.dexNo)){
   const target=p.proposal.dexNo,attempts=[];
   const modes=[...(item.reasons.includes('weak_image')?['tile']:[]),...(item.reasons.includes('second_weak_image')?['verify']:[])];
   async function rescueMode(mode){
    const prior=new Map((mode==='tile'?results[i]:mode==='verify'?verified:[]).map(r=>[r.dexNo,r]));
    async function adjust(n){
     const base=prior.get(n)??await score(i,n,mode),adjusted=await backgroundSlot(i,n,mode);
     if(adjusted!==null&&!Number.isFinite(adjusted))throw Error('invalid background score');
     return {...base,precise:adjusted===null?base.precise:Math.max(base.precise,adjusted)}
    }
    // If the original leader still fails the absolute gate, no rival
    // calculation can make it pass. Never skip rivals on a potential pass.
    const first=await adjust(target);
    if(first.precise<.85)return {mode,compared:1,top:first,margin:null,passed:false,stop:'target_below_threshold'};
    const all=[first];for(const n of nums(pool))if(n!==target)all.push(await adjust(n));
    const rankedAll=ranked(all),top=rankedAll[0],gap=rankedAll.length>=2?top.precise-rankedAll[1].precise:null;
    return {mode,compared:all.length,top,margin:gap,passed:top?.dexNo===target&&top.precise>=.85&&gap!==null&&gap>=.12}
   }
   let passed=true;
   for(const mode of modes){
    let a=await rescueMode(mode);attempts.push(a);
    // Finer-scale held-region retry already exists for normal images.
    // Use it with the same background correction only if verify itself
    // is too weak, never to override a changed or ambiguous rival winner.
    if(mode==='verify'&&a.stop==='target_below_threshold'){
     a=await rescueMode('retry');attempts.push(a)
    }
    if(!a.passed){passed=false;break}
   }
   item.backgroundRecovery={passed,attempts,originalReasons:[...item.reasons]};
   if(passed){item.reasons=[];item.passesExperimentalDoubleCheck=true}
  }
  if(alternateObservation&&win.consistent&&dir[i].head&&dir[i].tail&&ev[i]?.rangeWinnerAgrees&&p.proposal?.dexNo===candidates[i]?.dexNo&&item.secondImageTop?.dexNo===p.proposal?.dexNo&&item.reasons.length&&item.reasons.every(r=>r==='weak_image'||r==='second_weak_image')){
   const target=p.proposal.dexNo,trial=await alternateObservation(i,target,[...pool],b);
   if(trial){item.alternateObservation=trial;if(trial.passed){item.reasons=[];item.passesExperimentalDoubleCheck=true}}
  }
  // Bounded refinement is a second-image recovery, never a replacement
  // for first-image, attribute, range or directional evidence. Require a
  // near-threshold normal retry before spending work on local transforms.
  const retryTop=item.weakImageRetry?.targetScore??item.weakImageRetry?.imageTop;
  if(fineSlot&&win.consistent&&dir[i].head&&dir[i].tail&&ev[i]?.rangeWinnerAgrees&&p.proposal?.dexNo===candidates[i]?.dexNo&&item.secondImageTop?.dexNo===p.proposal?.dexNo&&item.reasons.length===1&&item.reasons[0]==='second_weak_image'&&retryTop?.dexNo===p.proposal?.dexNo&&retryTop.precise>=.83&&retryTop.precise<.85){
   const target=p.proposal.dexNo,value=await fineSlot(i,target),a={target,score:value,compared:1,margin:null,passed:false};
   if(!Number.isFinite(value))throw Error('invalid fine target score');
   if(value>=.85){let rival=-Infinity;for(const n of nums(pool))if(n!==target){const score=await fineSlot(i,n);if(!Number.isFinite(score))throw Error('invalid fine rival score');rival=Math.max(rival,score);a.compared++}a.margin=pool.size>1?value-rival:null;a.passed=a.margin!==null&&a.margin>=.12}
   item.fineRecovery=a;if(a.passed){item.reasons=[];item.passesExperimentalDoubleCheck=true}
  }
  checked.push({...item,rangeRecovery:recovered[i]??null,stage1,headTail:dir[i]});onProgress({phase:'final',done:i+1,total:count});
 }
 return {status:'experimental_review_only',autoRegister:false,expectedElement:element,expectedAcquisition:'gacha',gallerySize:gallery.length,anchorOrderConsistent:win.consistent,rangeSizes:expanded,terminalRevision:revision,registrationReview:registration(checked,byDex),recognitionStages:{candidateIdentified:candidates.filter(Boolean).length,rangeWinnerAgrees:Object.values(ev).filter(x=>x.rangeWinnerAgrees).length,rangeSeparated:Object.values(ev).filter(x=>x.rangeSeparated).length,rangeSingletons:Object.values(ev).filter(x=>x.singleCandidate).length,headTailConsistent:dir.filter(x=>x.head&&x.tail).length,initialPasses:initial.filter(x=>!x.reasons.length).length,rangePasses:ps.filter(x=>!x.reasons.length).length,rangeRecoveryAttempts:Object.keys(recovered).length,rangeRecoveryPasses:Object.values(recovered).filter(x=>x.passed).length,finalPasses:checked.filter(x=>x.passesExperimentalDoubleCheck).length},...(initialShortlist?{initialExperiment:{shortenedSlots:shortened.size,omittedInitialComparisons:[...shortened.values()].reduce((n,a)=>n+a.initialPool-a.shortPool,0),fallback:null}}:{}),results:checked};
}
async function runRGB({cv,gallery,rows,crops,observations,getReference,neighbors,onProgress,initialEvidence=null,retained=null,finalPolicy='full',initialPolicy='full'}){
 if(!gallery||!Array.isArray(crops)||typeof getReference!=='function')throw Error('invalid pixel pipeline inputs');
 const count=crops.length,holds=[],precision=root.NuvellRecognitionPrecision,maskCache=new Map(),retryCache=new Map(),fineCache=new WeakMap();let fineEntries=0;
 async function fineSlot(i,n){const q=crops[i];let cache=fineCache.get(q);if(cache?.has(n))return cache.get(n);const v=precision.fineScore(cv,q,await getReference(n));if(fineEntries<4096){if(!cache){cache=new Map();fineCache.set(q,cache)}cache.set(n,v);fineEntries++}return v}
 async function referenceMask(n){
  const ref=await getReference(n);
  if(!maskCache.has(n)){if(maskCache.size>=64)maskCache.delete(maskCache.keys().next().value);maskCache.set(n,precision.backgroundMask(ref))}
  return {ref,mask:maskCache.get(n)}
 }
 if(observations!==undefined&&(!Array.isArray(observations)||observations.length!==count||observations.some(a=>!Array.isArray(a)||a.some(q=>!(q instanceof Uint8Array)||q.length!==106*106*3))))throw Error('invalid alternate observations');
 if(initialEvidence!==null&&(!Array.isArray(initialEvidence)||initialEvidence.length!==count))throw Error('invalid initial evidence count');
 crops.forEach((q,i)=>{if(q===null)holds.push(i);else if(!(q instanceof Uint8Array)||q.length!==106*106*3)throw Error('invalid normalized crop')});
 if(gallery.refs.length!==rows.filter(r=>r.element===gallery.element&&r.acquisition==='gacha').length)throw Error('gallery/catalog mismatch');
 const byDex=new Map(rows.map(r=>[r.dexNo,r])),allowed=new Set(gallery.refs.map(r=>r.dexNo));
 const equal=(a,b)=>a===b||a.length===b.length&&a.every((x,i)=>x===b[i]);
 async function alternateObservation(i,target,pool,bounds){
  // A second clean crop from the same physical slot. Never borrow an
  // image from an adjacent slot or from another copy of the character.
  const source=observations?.[i]??[],others=[];
  for(let j=0;j<source.length;j++){const q=source[j];if(!equal(q,crops[i])&&!others.some(x=>equal(x.q,q)))others.push({q,j})}
  if(!others.length)return null;
  const attempts=[];
  // Best remaining observation by the row collector's fixed quality
  // ordering. One attempt prevents uncontrolled multiple-testing rescue.
  const {q,j}=others[0],row=byDex.get(target);
  if(!row||!allowed.has(target)||!inside(row,bounds))return {passed:false,attempts:[{observation:j,stop:'invalid_original_identity'}]};
  const targetRef=await getReference(target),tile=precision.score(cv,q,targetRef,'tile'),verify=precision.score(cv,q,targetRef,'verify');
  const a={observation:j,target,tile,verify,passed:false,compared:1};
  attempts.push(a);
  if(!Number.isFinite(tile)||!Number.isFinite(verify))throw Error('invalid alternate target score');
  if(tile<.85||verify<.85){a.stop='target_below_threshold';return {passed:false,attempts}}
  const ranking=root.NuvellRecognitionCoarse.rankRGB(gallery,q,106,106,gallery.refs.length);
  if(ranking.length!==allowed.size||new Set(ranking.map(r=>r.dexNo)).size!==allowed.size||ranking.some(r=>!allowed.has(r.dexNo)||!Number.isFinite(r.coarse)))throw Error('invalid alternate ranking');
  const ids=new Set([...pool,...ranking.slice().sort((a,b)=>b.coarse-a.coarse||a.dexNo-b.dexNo).slice(0,30).map(r=>r.dexNo)]);
  for(const n of [...ids])for(const rival of neighbors[n]||[])if(allowed.has(rival))ids.add(rival);
  let tileRival=-Infinity,verifyRival=-Infinity;
  for(const n of ids){if(n===target)continue;if(!allowed.has(n))throw Error('alternate reference outside gallery');
   const ref=await getReference(n),x=precision.score(cv,q,ref,'tile'),y=precision.score(cv,q,ref,'verify');
   if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('invalid alternate rival score');tileRival=Math.max(tileRival,x);verifyRival=Math.max(verifyRival,y);a.compared++;
  }
  a.tileMargin=ids.size>1?tile-tileRival:null;a.verifyMargin=ids.size>1?verify-verifyRival:null;
  a.passed=a.tileMargin!==null&&a.tileMargin>=.12&&a.verifyMargin!==null&&a.verifyMargin>=.12;
  return {passed:a.passed,attempts};
 }
 return run({rows,element:gallery.element,revision:gallery.revision,count,holds,neighbors,onProgress,fastRetries:true,finalPolicy,...(initialPolicy==='adaptive'?{initialShortlist:crops.map((_,i)=>initialEvidence?.[i]?.shortlist===true)}:{}),
  ...(observations?{alternateObservation}:{}),
  ...(precision.fineScore?{fineSlot}:{}),
  ...(precision.finalPoolAudit?{finalPoolAudit:precision.finalPoolAudit}:{}),
  ...(precision.initialPoolAudit?{initialPoolAudit:precision.initialPoolAudit}:{}),
  ...(precision.backgroundMask&&precision.scoreBackground?{backgroundEligible:async(i,n)=>!!(await referenceMask(n)).mask,backgroundSlot:async(i,n,mode)=>{const {ref,mask}=await referenceMask(n);return mask?precision.scoreBackground(cv,crops[i],ref,mode,mask):null}}:{}),
  rankSlot:i=>{
   const cached=initialEvidence?.[i]?.ranking;
   if(!cached)return root.NuvellRecognitionCoarse.rankRGB(gallery,crops[i],106,106,gallery.refs.length);
   if(cached.element!==gallery.element||cached.revision!==gallery.revision||!(cached.dexNos instanceof Float64Array)||!(cached.scores instanceof Float64Array)||cached.dexNos.length!==gallery.refs.length||cached.scores.length!==gallery.refs.length)throw Error('invalid cached ranking');
   // run() independently validates complete gallery coverage, finite values
   // and candidate identities, and sorts with the original tie-break.
   return Array.from(cached.dexNos,(dexNo,j)=>({dexNo,coarse:cached.scores[j]}));
  },
  scoreSlot:async(i,n,mode)=>{
   const entry=initialEvidence?.[i],prior=retained?retained.read(entry,n,mode):mode==='tile'?entry?.scores?.get(n):mode==='verify'?entry?.verifyScores?.get(n):entry?.retryScores?.get(n);
   if(prior!==undefined)return prior;
   // Normal retry may also be the baseline for a later background retry.
   // Cache only numeric results, bounded to avoid retaining image memory.
   const k=mode==='retry'?i+':'+n:null;
   if(k!==null&&retryCache.has(k))return retryCache.get(k);
   const v=precision.score(cv,crops[i],await getReference(n),mode);
   retained?.write(entry,n,mode,v);
   if(k!==null&&retryCache.size<4096)retryCache.set(k,v);
   return v
  }});
}
root.NuvellRecognitionOrdered=Object.freeze({run,runRGB,registration});
})(globalThis);
