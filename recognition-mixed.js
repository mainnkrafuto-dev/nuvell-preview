/* Mixed-attribute capture: fixed game order, local evidence, fail closed.
 * A physical slot never disappears. A unique possible attribute is not proof
 * of character identity; the existing attribute-specific matcher must run. */
(function(root){'use strict';
const ORDER=Object.freeze(['火','水','木','光','闇']);
const valid=e=>ORDER.includes(e);
const orderKey=r=>[ORDER.indexOf(r.element),-r.dexNo];
const compareKey=(a,b)=>a[0]-b[0]||a[1]-b[1];
const inRange=(r,b)=>compareKey(b[0],orderKey(r))<=0&&compareKey(orderKey(r),b[1])<=0;
const rank=rs=>[...rs].sort((a,b)=>b.score-a.score||a.dexNo-b.dexNo);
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
// Strictly previous/next anchors, in two linear scans. Missing slots and
// consecutive equal IDs remain distinct and cannot self-anchor.
function neighbors(count,anchors,slot){const at=Array(count).fill(null),out=Array(count);for(const a of anchors)at[slot(a)]=a;let prev=null,next=null;
 for(let i=0;i<count;i++){out[i]=[prev,null];if(at[i])prev=at[i]}
 for(let i=count-1;i>=0;i--){out[i][1]=next;if(at[i])next=at[i]}
 return out}
// Badge-only bounds are a provisional retrieval hint, not a trusted image anchor.
function badgeBounds(input){
 const anchors=input.map((x,i)=>x&&!x.badgeConflict&&valid(x.badge)?{i,e:x.badge}:null).filter(Boolean);
 const consistent=!anchors.some((a,i)=>i&&ORDER.indexOf(anchors[i-1].e)>ORDER.indexOf(a.e));
 const bounds=consistent?neighbors(input.length,anchors,a=>a.i):null;
 return input.map((x,i)=>{
  if(!consistent)return {possible:ORDER.slice(),suggested:null};
  const [prev,next]=bounds[i],l=prev?ORDER.indexOf(prev.e):0,h=next?ORDER.indexOf(next.e):4;
  const possible=ORDER.slice(l,h+1);
  return {possible,suggested:x&&!x.badgeConflict&&x.badge==null&&l===h?ORDER[l]:null};
 });
}
function plan(input){
 if(!Array.isArray(input)||!input.length)throw Error('empty mixed batch');
 const provisional=badgeBounds(input),ev=input.map(inspect),anchors=ev.map((r,i)=>r.anchor?{slot:i,element:r.anchor}:null).filter(Boolean);
 const consistent=!anchors.some((a,i)=>i&&ORDER.indexOf(anchors[i-1].element)>ORDER.indexOf(a.element));
 if(!consistent)return {consistent:false,anchors,slots:ev.map((r,slot)=>({slot,element:null,possible:ORDER.slice(),reason:r.missing?'occluded_capture':'attribute_anchor_conflict',evidence:r,badgeBounds:provisional[slot]}))};
 const bounds=neighbors(ev.length,anchors,a=>a.slot);
 const slots=ev.map((r,i)=>{
  const [prev,next]=bounds[i],l=prev?ORDER.indexOf(prev.element):0,h=next?ORDER.indexOf(next.element):4;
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
async function recognize({evidence,runGroup,revision,prepared=null}){
 if(typeof runGroup!=='function'||!revision)throw Error('missing mixed recognition dependencies');
 const p=prepared??plan(evidence),results=Array(p.slots.length),mapping=Array(p.slots.length),groups=[];
 for(const element of ORDER){
  const indices=p.slots.filter(s=>s.element===element).map(s=>s.slot);
  if(!indices.length)continue;
  const r=await runGroup(element,indices);
  if(r?.status!=='experimental_review_only'||r.autoRegister!==false||r.terminalRevision!==revision||r.expectedElement!==element||r.results?.length!==indices.length||r.registrationReview?.slots?.length!==indices.length)throw Error('invalid attribute group result');
  r.results.forEach((x,j)=>{
   const slot=indices[j],m=r.registrationReview.slots[j];
   if(x.slot!==j||m.slot!==j||m.autoRegister!==false||(x.stage1?.candidate?.element??element)!==element||m.sourceDexNo!==(x.stage1?.candidate?.dexNo??null))throw Error('group slot mismatch');
   const boundary=p.slots[slot].boundaryEvidence;
   const conflict=boundary?.passed&&x.stage1?.candidate?.dexNo!==boundary.candidate.dexNo;
   results[slot]={...x,slot,attributeEvidence:p.slots[slot]};
   mapping[slot]={...m,slot};
   if(conflict){
    results[slot].reasons=[...(x.reasons||[]),'boundary_identity_conflict'];
    results[slot].passesExperimentalDoubleCheck=false;
    mapping[slot].decision='recognition_review';
   }
  });
  groups.push({element,count:indices.length,recognitionStages:r.recognitionStages,...(r.initialExperiment?{initialExperiment:r.initialExperiment}:{})});
 }
 for(const s of p.slots)if(!results[s.slot]){
  results[s.slot]={slot:s.slot,proposal:null,imageTop:null,stage1:{candidate:null,strictPass:false,rangeEvidence:null,reasons:[s.reason]},headTail:{head:false,tail:false},reasons:[s.reason],passesExperimentalDoubleCheck:false,autoRegister:false,attributeEvidence:s};
  mapping[s.slot]={slot:s.slot,sourceDexNo:null,targetCandidates:[],suggestedDexNo:null,mappingDecision:'unresolved',mappingReasons:[s.reason],decision:'recognition_review',autoRegister:false};
 }
 // Audit the combined original-dex sequence; group-local checks alone do
 // not establish mixed boundary consistency. Missing slots never disappear.
 let prev=null;const conflicts=new Set();
 for(const r of results){const c=r.stage1?.candidate;if(!c)continue;
  if(prev&&compareKey(orderKey(prev.c),orderKey(c))>0){conflicts.add(prev.slot);conflicts.add(r.slot)}
  prev={slot:r.slot,c};
 }
 for(const i of conflicts){results[i].reasons=[...(results[i].reasons||[]),'mixed_dex_order_conflict'];results[i].passesExperimentalDoubleCheck=false;mapping[i].decision='recognition_review'}
 const counts={},mappingCounts={};for(const s of mapping){counts[s.decision]=(counts[s.decision]||0)+1;mappingCounts[s.mappingDecision]=(mappingCounts[s.mappingDecision]||0)+1}
 return {status:'experimental_review_only',autoRegister:false,expectedElement:'mixed',expectedAcquisition:'gacha',terminalRevision:revision,attributeOrder:ORDER.slice(),attributePlan:p,groups,results,registrationReview:{slots:mapping,counts,mappingCounts,autoRegister:false}};
}
// Experimental complete cross-attribute probe; sequential loading avoids
// retaining all five decompressed reference galleries at once.
async function probe({crops,observations,revision,loadGroup,cv,onProgress=()=>{},memo=null,reuseInitial=null}){
 if(!Array.isArray(crops)||!crops.length||typeof loadGroup!=='function'||!revision)throw Error('invalid mixed inputs');
 if(observations!==undefined&&(!Array.isArray(observations)||observations.length!==crops.length))throw Error('invalid badge observation count');
 const evidence=crops.map((q,i)=>{
  if(q===null)return null;
  const b=root.NuvellRecognitionBadge.combine(observations?.[i]??[q]);
  return {badge:b.element,badgeConflict:b.conflict,badgeEvidence:b.evidence,images:[]};
 });
 const frameScope=crops.flatMap((q,j)=>q?[j]:[]);
 for(const element of ORDER){
  const g=await loadGroup(element);
  if(g.gallery.element!==element||g.gallery.revision!==revision)throw Error('mixed gallery revision mismatch');
  const ids=new Set(g.gallery.refs.map(r=>r.dexNo));
  for(let i=0;i<crops.length;i++){
   if(crops[i]===null)continue;
   const prior=reuseInitial?.get(element+':'+i);
   const rough=prior?.prior?prior.prior.map(dexNo=>({dexNo})):root.NuvellRecognitionCoarse.rankRGB(g.gallery,crops[i],106,106,30);
   const pool=new Set(rough.map(r=>r.dexNo));
   // Retain only expensive tile scores, not all five full rankings.
   const cached={scores:new Map(),...(prior?.ranking?{ranking:prior.ranking}:{}),...(prior?.rangeScores?{rangeScores:prior.rangeScores}:{}),...(prior?.verifyScores?{verifyScores:prior.verifyScores}:{}),...(prior?.retryScores?{retryScores:prior.retryScores}:{})};
   for(const n of [...pool])for(const m of g.neighbors[n]||[])if(ids.has(m))pool.add(m);
   let top=null,runner=null;
   for(const n of pool){
    if(!ids.has(n))throw Error('cross attribute probe contamination');
    const score=prior?.scores?.has(n)?prior.scores.get(n):root.NuvellRecognitionPrecision.score(cv,crops[i],await g.getReference(n),'tile');
    if(!Number.isFinite(score))throw Error('invalid attribute image score');
    if(memo)cached.scores.set(n,score);
    const item={element,dexNo:n,score};
    if(!top||score>top.score||score===top.score&&n<top.dexNo){runner=top;top=item}else if(!runner||score>runner.score||score===runner.score&&n<runner.dexNo)runner=item;
   }
   if(!top)throw Error('empty attribute image evidence');
   evidence[i].images.push({...top,runnerUpScore:runner?.score??null});
   if(memo)memo.set(element+':'+i,cached);
   onProgress({phase:'attribute-probe',element,slot:i,frameScope,done:i+1,total:crops.length});
  }
 }
 return evidence;
}
// Frozen original-form anchors: require both cross-attribute and within-
 // attribute image separation. Do not use the final evolution target number.
function dexBounds(evidence,p=plan(evidence)){
 if(!p.consistent)return new Map();
 const anchors=p.anchors.map(a=>{
  const image=evidence[a.slot].images.find(r=>r.element===a.element);
  return image&&Number.isFinite(image.runnerUpScore)&&image.score-image.runnerUpScore>=.12?{slot:a.slot,...image}:null;
 }).filter(Boolean);
 if(anchors.some((a,i)=>i&&compareKey(orderKey(anchors[i-1]),orderKey(a))>0))return new Map();
 const out=new Map(),bounds=neighbors(evidence.length,anchors,a=>a.slot);
 for(const s of p.slots){
  if(s.reason!=='attribute_ambiguous'||!evidence[s.slot])continue;
  const [left,right]=bounds[s.slot];
  if(left&&right)out.set(s.slot,[orderKey(left),orderKey(right)]);
 }
 return out;
}
// Retry only an already-agreeing, well-separated boundary winner whose
// second score alone is below the absolute gate. Never rescue a changed
// winner, insufficient margin, or an out-of-range identity.
async function boundaryRetry(d,job,score){
 const top=d.secondImageTop;
 if(d.passed||!top||top.dexNo!==d.candidate?.dexNo||top.element!==d.candidate.element||top.score>=.85||d.secondMargin===null||d.secondMargin<.12||!inRange(top,job.bounds))return null;
 if(!job.all.has(top.dexNo)||job.verified.size!==job.all.size)throw Error('incomplete boundary retry pool');
 const read=async r=>{const value=await score(r);if(!Number.isFinite(value))throw Error('invalid boundary retry score');return {...r,score:value}};
 const first=await read(job.all.get(top.dexNo));
 if(first.score<.85)return {passed:false,stop:'target_below_threshold',targetScore:first,compared:1,candidatePoolSize:job.all.size};
 const scores=[first];
 for(const r of job.all.values())if(r.dexNo!==top.dexNo)scores.push(await read(r));
 const sorted=rank(scores),winner=sorted[0],margin=sorted.length>1?winner.score-sorted[1].score:null;
 return {passed:winner.dexNo===top.dexNo&&winner.element===top.element&&winner.score>=.85&&margin!==null&&margin>=.12&&inRange(winner,job.bounds),imageTop:winner,margin,compared:scores.length,candidatePoolSize:job.all.size};
}
async function resolveBoundaries({evidence,revision,loadGroup,score,initialScores,onProgress=()=>{}}){
 const p=plan(evidence),bounds=dexBounds(evidence,p);
 if(!bounds.size)return p;
 const jobs=new Map([...bounds].map(([i,b])=>[i,{bounds:b,domain:new Set(),all:new Map(),verified:new Map()}])),jobScope=[...jobs.keys()];
 for(const element of ORDER){
  const g=await loadGroup(element);
  if(g.gallery.element!==element||g.gallery.revision!==revision)throw Error('boundary gallery revision mismatch');
  const ids=new Set(g.gallery.refs.map(r=>r.dexNo));
  for(const [i,j] of jobs){
   const old=initialScores(element,i);
   if(!(old instanceof Map)||!old.size)throw Error('missing initial competitors');
   const domain=g.gallery.refs.filter(r=>inRange({element,dexNo:r.dexNo},j.bounds)).map(r=>r.dexNo);
   const pool=new Set([...old.keys(),...domain]);
   for(const n of [...pool])for(const m of g.neighbors[n]||[])if(ids.has(m))pool.add(m);
   for(const n of domain)j.domain.add(n);
   for(const n of pool){
    if(!ids.has(n)||j.all.has(n))throw Error('invalid boundary reference');
    const v=old.has(n)?old.get(n):await score(g,i,n,'tile');
    if(!Number.isFinite(v))throw Error('invalid boundary score');
    j.all.set(n,{element,dexNo:n,score:v});
   }
   onProgress({phase:'boundary-range',element,slot:i,frameScope:jobScope});
  }
 }
 const eligible=new Map();
 for(const [i,j] of jobs){
  const all=rank(j.all.values()),inside=all.filter(r=>j.domain.has(r.dexNo));
  const candidate=inside[0]??null,rangeMargin=inside.length>1?candidate.score-inside[1].score:null,globalMargin=all.length>1?all[0].score-all[1].score:null;
  const data={bounds:j.bounds,rangeSize:j.domain.size,compared:all.length,candidate,rangeMargin,globalMargin,rangeRunnerUp:inside[1]??null,outsideTop:all.find(r=>!j.domain.has(r.dexNo))??null,passed:false,reason:'boundary_image_ambiguous'};
  p.slots[i].boundaryEvidence=data;
  // Keep the whole previous pool, including out-of-range competitors.
  // No threshold override or singleton-as-proof.
  if(candidate&&all[0].dexNo===candidate.dexNo&&candidate.score>=.85&&globalMargin!==null&&globalMargin>=.12&&(!evidence[i].badge||evidence[i].badge===candidate.element)&&!evidence[i].badgeConflict)eligible.set(i,j);
 }
 if(eligible.size)for(const element of ORDER){
  const frameScope=[...eligible].filter(([,job])=>[...job.all.values()].some(v=>v.element===element)).map(([j])=>j);
  const g=await loadGroup(element);
  if(g.gallery.element!==element||g.gallery.revision!==revision)throw Error('boundary verification revision mismatch');
  for(const [i,j] of eligible){
   for(const r of j.all.values())if(r.element===element){
    const v=await score(g,i,r.dexNo,'verify');
    if(!Number.isFinite(v))throw Error('invalid boundary verification');
    j.verified.set(r.dexNo,{...r,score:v});
   }
   onProgress({phase:'boundary-verify',element,slot:i,frameScope});
  }
 }
 for(const [i,j] of eligible){
  if(j.verified.size!==j.all.size)throw Error('incomplete boundary verification');
  const rs=rank(j.verified.values()),top=rs[0],d=p.slots[i].boundaryEvidence;
  d.secondImageTop=top;d.secondMargin=rs.length>1?top.score-rs[1].score:null;
  d.passed=top.dexNo===d.candidate.dexNo&&top.score>=.85&&d.secondMargin!==null&&d.secondMargin>=.12&&inRange(top,j.bounds);
  if(!d.passed){
   let current=null;
   const retry=await boundaryRetry(d,j,async r=>{
    if(current?.gallery.element!==r.element){current=await loadGroup(r.element);if(current.gallery.element!==r.element||current.gallery.revision!==revision)throw Error('boundary retry revision mismatch')}
    if(!current.gallery.refs.some(x=>x.dexNo===r.dexNo))throw Error('boundary retry reference changed');
    return score(current,i,r.dexNo,'retry');
   });
   if(retry){d.retry=retry;if(retry.passed)d.passed=true}
  }
  d.reason=d.passed?'boundary_range_agreement':'boundary_final_disagreement';
  if(d.passed){p.slots[i].element=top.element;p.slots[i].reason=d.reason}
 }
 // All proposed boundary solutions use the frozen anchors. Conflicting
 // new solutions are held, not used to narrow later solutions.
 const conflicts=new Set();let prev=null;
 for(const s of p.slots){if(!s.element)continue;
  const c=s.boundaryEvidence?.passed?s.boundaryEvidence.candidate:s.evidence.images.find(r=>r.element===s.element);
  if(!c)continue;
  if(prev&&compareKey(orderKey(prev.c),orderKey(c))>0){
   if(s.boundaryEvidence?.passed)conflicts.add(s.slot);
   if(p.slots[prev.slot].boundaryEvidence?.passed)conflicts.add(prev.slot);
  }
  prev={slot:s.slot,c};
 }
 for(const i of conflicts){p.slots[i].element=null;p.slots[i].reason='boundary_order_conflict';p.slots[i].boundaryEvidence.passed=false;p.slots[i].boundaryEvidence.reason='boundary_order_conflict'}
 return p;
}
// Additional numeric scores are bounded separately from the original
// candidate lists. Never use this cache to enlarge or shrink a pool.
function evidenceCache(){
 const fields={tile:'rangeScores',verify:'verifyScores',retry:'retryScores'},limit=32768;
 const stats={hits:0,stored:0,rejected:0};
 function read(entry,n,mode){
  const value=mode==='tile'&&entry?.scores?.has(n)?entry.scores.get(n):entry?.[fields[mode]]?.get(n);
  if(value===undefined)return undefined;
  if(!Number.isFinite(value))throw Error('invalid retained evidence');
  stats.hits++;return value;
 }
 function write(entry,n,mode,value){
  if(!entry||!fields[mode]||!Number.isFinite(value))return;
  const field=fields[mode];if(entry[field]?.has(n)||mode==='tile'&&entry.scores?.has(n))return;
  if(stats.stored>=limit){stats.rejected++;return}
  (entry[field]??=new Map()).set(n,value);stats.stored++;
 }
 return {read,write,stats};
}
async function runRGB({crops,observations,revision,loadGroup,cv,onProgress=()=>{},reuseInitial=null,retained=null,finalPolicy='full'}){
 const memo=new Map(),cache=retained??evidenceCache();
 const evidence=await probe({crops,observations,revision,loadGroup,cv,onProgress,memo,reuseInitial});
 const prepared=await resolveBoundaries({evidence,revision,loadGroup,initialScores:(e,i)=>memo.get(e+':'+i)?.scores,
  score:async(g,i,n,mode)=>{
   const entry=memo.get(g.gallery.element+':'+i),prior=cache.read(entry,n,mode);if(prior!==undefined)return prior;
   const value=root.NuvellRecognitionPrecision.score(cv,crops[i],await g.getReference(n),mode);cache.write(entry,n,mode,value);return value;
  },onProgress});
 const orderedScope=prepared.slots.filter(s=>s.element).map(s=>s.slot);
 const report=await recognize({evidence,revision,prepared,runGroup:async(element,indices)=>{
  const g=await loadGroup(element);
  return root.NuvellRecognitionOrdered.runRGB({...g,cv,crops:indices.map(i=>crops[i]),observations:observations?indices.map(i=>observations[i]):undefined,initialEvidence:indices.map(i=>memo.get(element+':'+i)),retained:cache,finalPolicy,onProgress:p=>onProgress({...p,element,slot:indices[p.done-1],frameScope:orderedScope,framePass:'ordered-all',frameStep:({initial:1,range:2,final:3}[p.phase]??1)})});
 }});
 return {...report,retainedEvidenceStats:cache.stats};
}
root.NuvellRecognitionMixed=Object.freeze({ORDER,neighbors,badgeBounds,plan,dexBounds,boundaryRetry,resolveBoundaries,recognize,probe,evidenceCache,runRGB});
})(globalThis);
