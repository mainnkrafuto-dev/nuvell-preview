const assert=require('node:assert/strict');
require('../recognition-badge.js');require('../recognition-mixed.js');require('../recognition-ordered.js');require('../recognition-staged.js');
const order=NuvellRecognitionMixed.ORDER;
const colors={'火':[245,15,8],'水':[10,130,240],'木':[10,245,15],'光':[240,160,10],'闇':[150,25,220]};
function crop(e){const q=new Uint8Array(106*106*3);q.fill(60);if(e)for(let y=5;y<=31;y++)for(let x=4;x<=30;x++)if((x-17)**2+(y-18)**2<196)q.set(colors[e],(y*106+x)*3);return q}
const rows=order.flatMap((element,k)=>[10,20,30,40].map(n=>{const dexNo=100*k+n;return {dexNo,element,acquisition:'gacha',terminalCandidates:[dexNo],mappingStatus:'active'}}));
const target=new Map(),weak=new Set();let tile=0,verify=0,rankCalls=0;
globalThis.NuvellRecognitionCoarse={rankRGB:(g,q,w,h,limit)=>{rankCalls++;return g.refs.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===target.get(q)?.99:.25})).sort((a,b)=>b.coarse-a.coarse||a.dexNo-b.dexNo).slice(0,limit)}};
globalThis.NuvellRecognitionPrecision={score:(cv,q,r,mode)=>{if(mode==='tile')tile++;else if(mode==='verify')verify++;return r.dexNo===target.get(q)?(weak.has(q)?.81:.96):.25}};
const loadGroup=async element=>({gallery:{element,revision:'r',refs:rows.filter(r=>r.element===element)},rows,neighbors:{},getReference:async n=>rows.find(r=>r.dexNo===n)});
async function run(spec){
 const crops=spec.map(([e,n])=>{if(n===null)return null;const q=crop(e);target.set(q,n);return q});
 const args={crops,revision:'r',loadGroup,cv:{}};
 tile=verify=rankCalls=0;const fast=await NuvellRecognitionStaged.runRGB(args),fastTile=tile,fastVerify=verify,fastRank=rankCalls;
 tile=verify=rankCalls=0;const old=await NuvellRecognitionMixed.runRGB(args),oldTile=tile,oldRank=rankCalls;
 return {fast,old,fastTile,oldTile,fastVerify,fastRank,oldRank};
}
(async()=>{
 const a=await run([['火',40],[null,30],['火',20],['水',140],['水',130],['木',240],['闇',440],['闇',440]]);
 const ids=r=>r.results.map(x=>x.stage1.candidate?.dexNo??null);
 assert.deepEqual(ids(a.fast),ids(a.old));assert.deepEqual(ids(a.fast),[40,30,20,140,130,240,440,440]);
 assert.equal(a.fast.stagedStats.initialTile,32);assert.equal(a.fast.stagedStats.boundaryJobs,0);
 assert.equal(a.fastRank,8);assert.equal(a.oldRank,48);
 assert.equal(a.fast.stagedStats.rankReused,8);assert.equal(a.fast.stagedStats.rankCachedBytes,8*4*16);
 assert.deepEqual(a.fast.results.map(({attributeEvidence,...r})=>r),a.old.results.map(({attributeEvidence,...r})=>r));
 assert.ok(a.fastTile<a.oldTile);assert.equal(a.fast.recognitionStrategy,'attribute_first_experimental');
 assert.deepEqual(a.fast.results.map(x=>x.passesExperimentalDoubleCheck),a.old.results.map(x=>x.passesExperimentalDoubleCheck));
 const selectiveCrops=[40,30,20,10].map(n=>{const q=crop('火');target.set(q,n);return q});
 const selective=await NuvellRecognitionStaged.runRGB({crops:selectiveCrops,revision:'r',loadGroup,cv:{},finalPolicy:'selective'});
 assert.deepEqual(selective.results.filter(r=>r.finalVerification?.mode==='stage1_only_experiment').map(r=>r.slot),[1,2]);
 assert.equal(selective.autoRegister,false);
 // Adaptive initial experiment: compare actual tile work and preserve
 // the complete domain and full-policy fallback on contrary evidence.
 {
  const refs=Array.from({length:45},(_,j)=>({dexNo:j+1,element:'火',acquisition:'gacha',terminalCandidates:[j+1],mappingStatus:'active'}));
  const numbers=[41,40,39,38,37,36,35],qs=numbers.map(n=>{const q=crop('火');target.set(q,n);return q});
  let calls=[],mode='normal',risk={};
  const oldCoarse=NuvellRecognitionCoarse,oldPrecision=NuvellRecognitionPrecision;
  try{
   globalThis.NuvellRecognitionCoarse={rankRGB:(g,q,w,h,limit)=>g.refs.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===target.get(q)?.99:r.dexNo<=10?.8:.1})).sort((a,b)=>b.coarse-a.coarse||a.dexNo-b.dexNo).slice(0,limit)};
   globalThis.NuvellRecognitionPrecision={score:(cv,q,r,m)=>{calls.push([target.get(q),r.dexNo,m]);if(r.dexNo===target.get(q))return mode==='weak'&&r.dexNo===38?.81:.96;if(mode==='rival'&&target.get(q)===38&&r.dexNo===39)return .95;return .25}};
   const load=async element=>({gallery:{element,revision:'r',refs:refs.filter(r=>r.element===element)},rows:refs,neighbors:risk,getReference:async n=>refs.find(r=>r.dexNo===n)});
   const args={crops:qs,revision:'r',loadGroup:load,cv:{},finalPolicy:'selective'};
   const base=await NuvellRecognitionStaged.runRGB(args),baseTile=calls.filter(x=>x[2]==='tile').length;
   calls=[];const fast=await NuvellRecognitionStaged.runRGB({...args,initialPolicy:'adaptive'}),fastTile=calls.filter(x=>x[2]==='tile').length;
   assert.deepEqual(fast.results.map(r=>r.stage1.candidate.dexNo),base.results.map(r=>r.stage1.candidate.dexNo));
   assert.deepEqual(fast.registrationReview,base.registrationReview);
   assert.ok(fastTile<baseTile*.7);assert.equal(fast.results.filter(r=>r.initialVerification).length,5);assert.equal(fast.autoRegister,false);
   for(const r of fast.results.filter(r=>r.initialVerification))assert.equal(r.finalVerification.mode,'stage1_only_experiment');
   mode='rival';const conflict=await NuvellRecognitionStaged.runRGB({...args,initialPolicy:'adaptive'});
   assert.ok(conflict.groups[0].initialExperiment?.fallback||conflict.stagedStats.fallback);assert.equal(conflict.results[3].passesExperimentalDoubleCheck,false);
   mode='weak';const weakResult=await NuvellRecognitionStaged.runRGB({...args,initialPolicy:'adaptive'});assert.equal(weakResult.results[3].initialVerification,undefined);assert.equal(weakResult.results[3].passesExperimentalDoubleCheck,false);
   mode='normal';risk={1:[38]};const riskResult=await NuvellRecognitionStaged.runRGB({...args,initialPolicy:'adaptive'});assert.equal(riskResult.results[3].initialVerification,undefined);
   console.log('Adaptive initial: actual tile calls',baseTile,'->',fastTile,'with range conflict, weak and reverse risk guards passed');
  }finally{globalThis.NuvellRecognitionCoarse=oldCoarse;globalThis.NuvellRecognitionPrecision=oldPrecision}
 }
 const b=await run([['火',20],[null,140],['水',130],['水',120],['闇',440]]);
 assert.deepEqual(ids(b.fast),ids(b.old));assert.deepEqual(ids(b.fast),[20,140,130,120,440]);
 assert.equal(b.fast.stagedStats.boundaryJobs,1);
 assert.deepEqual(b.fast.attributePlan.slots[1].boundaryEvidence.bounds,[[0,-20],[1,-130]]);
 assert.ok(b.fast.attributePlan.slots[1].boundaryEvidence.passed);
 const c=await run([['火',20],[null,140],['木',230],['闇',440],[null,null]]);
 assert.deepEqual(ids(c.fast),ids(c.old));assert.equal(ids(c.fast)[1],140);
 assert.equal(c.fast.attributePlan.slots[1].boundaryEvidence.rangeSize,8);
 assert.equal(c.fast.results[4].reasons[0],'occluded_capture');
 const q1=crop('火'),q2=crop('火');target.set(q1,40);target.set(q2,20);weak.add(q2);
 const edge=await NuvellRecognitionStaged.runRGB({crops:[q1,q2],revision:'r',loadGroup,cv:{}});
 assert.equal(edge.attributePlan.slots[1].reason,'badge_edge_supported_route');
 assert.equal(edge.stagedStats.boundaryJobs,0);
 assert.equal(edge.results[1].stage1.candidate.dexNo,20);
 assert.equal(edge.results[1].passesExperimentalDoubleCheck,false);
 // Staged path: a weak final boundary score can be rescued only by the
 // same original candidate with the full competing pool.
 const boundaryCrops=[crop('火'),crop(null),crop('水')];[20,140,130].forEach((n,i)=>target.set(boundaryCrops[i],n));
 const originalScore=NuvellRecognitionPrecision.score;
 for(const [targetScore,rivalScore,expected] of [[.84,.25,false],[.96,.25,true],[.96,.90,false],[.96,.99,false]]){
  NuvellRecognitionPrecision.score=(cv,q,ref,mode)=>q===boundaryCrops[1]?(mode==='retry'?(ref.dexNo===140?targetScore:ref.dexNo===10?rivalScore:.25):ref.dexNo===140?(mode==='verify'?.83:.96):.25):originalScore(cv,q,ref,mode);
  const report=await NuvellRecognitionStaged.runRGB({crops:boundaryCrops,revision:'r',loadGroup,cv:{}});
  const evidence=report.attributePlan.slots[1].boundaryEvidence;
  assert.equal(evidence.retry.passed,expected);assert.equal(evidence.passed,expected);
  assert.equal(report.results[1].passesExperimentalDoubleCheck,expected);
  assert.ok(report.stagedStats.boundaryRetry>0);
 }
 NuvellRecognitionPrecision.score=originalScore;
 // Shadow evaluates the full boundary pool even when strict first gate
 // fails. A passing shadow is never a real acceptance or a new anchor.
 {
  const qs=[crop('火'),crop(null),crop('水')];[20,140,130].forEach((n,i)=>target.set(qs[i],n));
  const args={crops:qs,revision:'r',loadGroup,cv:{}};
  try{
   for(const [first,second,rival,expected] of [[.81,.76,.25,true],[.96,.81,.25,true],[.81,.69,.25,false],[.81,.76,.60,false]]){
    NuvellRecognitionPrecision.score=(cv,q,ref,mode)=>q===qs[1]?(ref.dexNo===140?(mode==='tile'?first:mode==='verify'?second:.81):ref.dexNo===10&&mode==='verify'?rival:.25):originalScore(cv,q,ref,mode);
    const baseline=await NuvellRecognitionStaged.runRGB(args),report=await NuvellRecognitionStaged.runRGB({...args,boundaryAudit:true}),e=report.attributePlan.slots[1].boundaryEvidence.boundedShadow;
    assert.ok(e);assert.equal(e.verified,e.compared);assert.equal(e.wouldPass,expected);assert.equal(e.passed,false);assert.equal(report.results[1].passesExperimentalDoubleCheck,false);assert.deepEqual(report.registrationReview,baseline.registrationReview);assert.deepEqual(report.results.map(x=>x.stage1),baseline.results.map(x=>x.stage1));assert.equal(report.autoRegister,false);
   }
  }finally{NuvellRecognitionPrecision.score=originalScore}
  console.log('Boundary shadow: full cross-attribute verify, strict anchors, weak/margin rejection, unchanged registration passed');
 }
 // Two adjacent held candidates share frozen external anchors.
 {
  const qs=[crop('火'),crop('火'),crop('水'),crop('水')];[40,20,140,130].forEach((n,i)=>target.set(qs[i],n));
  const args={crops:qs,revision:'r',loadGroup,cv:{}};
  const old=NuvellRecognitionPrecision.score;
  try{
   for(const [rival,expected] of [[.25,true],[.65,false]]){
    NuvellRecognitionPrecision.score=(cv,q,ref,mode)=>qs.slice(1,3).includes(q)?ref.dexNo===target.get(q)?(mode==='tile'?.82:.79):q===qs[2]&&ref.dexNo===20&&mode==='verify'?rival:.25:old(cv,q,ref,mode);
    const baseline=await NuvellRecognitionStaged.runRGB(args),report=await NuvellRecognitionStaged.runRGB({...args,boundaryAudit:true});
    const evidence=[1,2].map(i=>report.attributePlan.slots[i].boundaryEvidence.boundedShadow);
    assert.ok(evidence.every(e=>e.runLength===2&&e.verified===e.compared&&e.runWouldPass===expected&&e.wouldPass===expected));
    assert.equal(report.stagedStats.boundaryShadow.runAudit.length,1);
    assert.deepEqual(report.registrationReview,baseline.registrationReview);
    assert.deepEqual(report.results.map(r=>r.stage1),baseline.results.map(r=>r.stage1));
    assert.ok(report.results.slice(1,3).every(r=>!r.passesExperimentalDoubleCheck));
   }
  }finally{NuvellRecognitionPrecision.score=old}
  console.log('Boundary run shadow: complete competing pools, atomic rejection and unchanged registration passed');
 }
 const d=await run([['水',140],['火',20]]);assert.equal(d.fast.recognitionStrategy,'exhaustive_fallback');assert.equal(d.fast.stagedStats.fallback,'badge_order_conflict');
 // A background correction is allowed only for the same original weak
 // candidate, with all competitors retained and both score gates satisfied.
 const rowsFire=rows.filter(r=>r.element==='火'),expected=[40,30,20];
 async function backgroundCase(rival,variant='normal'){
  return NuvellRecognitionOrdered.run({rows:rowsFire,element:'火',revision:'r',count:3,
   rankSlot:i=>rowsFire.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:.25})),
   scoreSlot:(i,n,mode)=>n===expected[i]?(i===1?.81:.96):.25,
   backgroundEligible:async i=>i===1,backgroundSlot:async(i,n,mode)=>i!==1?null:n===30?(variant==='weak'?.82:variant==='retry'&&mode==='verify'?.82:.92):n===20?rival:null});
 }
 const recovered=await backgroundCase(.30);assert.equal(recovered.results[1].backgroundRecovery.passed,true);assert.equal(recovered.results[1].backgroundRecovery.attempts.length,2);assert.equal(recovered.results[1].passesExperimentalDoubleCheck,true);
 for(const rival of [.88,.98]){const held=await backgroundCase(rival);assert.equal(held.results[1].passesExperimentalDoubleCheck,false);assert.equal(held.results[1].backgroundRecovery.passed,false)}
 const retryRecovered=await backgroundCase(.30,'retry');
 assert.equal(retryRecovered.results[1].backgroundRecovery.passed,true);
 assert.deepEqual(retryRecovered.results[1].backgroundRecovery.attempts.map(a=>[a.mode,a.compared]),[['tile',4],['verify',1],['retry',4]]);
 const weakBackground=await backgroundCase(.30,'weak');
 assert.equal(weakBackground.results[1].backgroundRecovery.passed,false);
 assert.equal(weakBackground.results[1].backgroundRecovery.attempts[0].compared,1);
 // Candidate-first retries must preserve all original pass/hold decisions,
 // including a rival that wins or is too close, and preserve complete
 // evidence whenever the candidate could actually pass.
 async function retryCase(fastRetries,phase,targetScore,rivalScore){
  let calls=0;
  const r=await NuvellRecognitionOrdered.run({rows:rowsFire,element:'火',revision:'r',count:3,fastRetries,
   rankSlot:i=>rowsFire.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:.25})),
   scoreSlot:(i,n,mode)=>{
    if(i!==1)return n===expected[i]?.96:.25;
    if(mode==='retry'){calls++;return n===30?targetScore:n===20?rivalScore:.25}
    return n===30?(phase==='range'||mode==='verify'?.81:.96):.25
   }});
  return {r,calls}
 }
 for(const phase of ['range','final'])for(const [targetScore,rivalScore] of [[.81,.30],[.93,.30],[.93,.89],[.93,.97]]){
  const old=await retryCase(false,phase,targetScore,rivalScore),fast=await retryCase(true,phase,targetScore,rivalScore);
  assert.deepEqual(fast.r.results.map(x=>[x.stage1.candidate?.dexNo,x.passesExperimentalDoubleCheck]),old.r.results.map(x=>[x.stage1.candidate?.dexNo,x.passesExperimentalDoubleCheck]));
  assert.deepEqual(fast.r.registrationReview,old.r.registrationReview);
  if(targetScore<.85){assert.equal(fast.calls,1);assert.equal(old.calls,4);
   const ev=phase==='range'?fast.r.results[1].rangeRecovery:fast.r.results[1].weakImageRetry;
   assert.equal(ev.stop,'target_below_threshold');assert.equal(ev.compared,1);assert.equal(ev.candidatePoolSize,4);
  }else assert.equal(fast.calls,old.calls);
 }
 // A second observation may only rescue the same original physical slot
 // with weak absolute scores; both modes and every rival must agree.
 const primary=[crop('火'),crop('火'),crop('火')],alternate=crop('火');alternate[0]=9;
 const altTargets=new Map(primary.map((q,i)=>[q,[40,30,20][i]]));altTargets.set(alternate,30);
 const oldCoarse=NuvellRecognitionCoarse,oldPrecision=NuvellRecognitionPrecision;
 try{
  globalThis.NuvellRecognitionCoarse={rankRGB:g=>g.refs.map(r=>({dexNo:r.dexNo,coarse:.4}))};
  for(const [aScore,rival,expected] of [[.84,.25,false],[.96,.25,true],[.96,.90,false],[.96,.99,false]]){
   globalThis.NuvellRecognitionPrecision={score:(cv,q,ref)=>q===alternate?(ref.dexNo===30?aScore:ref.dexNo===20?rival:.25):ref.dexNo===altTargets.get(q)?(q===primary[1]?.81:.96):.25};
   const g=await loadGroup('火'),report=await NuvellRecognitionOrdered.runRGB({...g,cv:{},crops:primary,observations:[[primary[0]],[primary[1],primary[1].slice(),alternate],[primary[2]]]});
   const item=report.results[1];assert.equal(item.stage1.candidate.dexNo,30);assert.equal(item.alternateObservation.passed,expected);assert.equal(item.passesExperimentalDoubleCheck,expected);
   assert.equal(item.alternateObservation.attempts[0].compared,aScore<.85?1:4);
  }
 }finally{globalThis.NuvellRecognitionCoarse=oldCoarse;globalThis.NuvellRecognitionPrecision=oldPrecision}
 // Reusing additional normal scores must never change candidate pools or
 // registration decisions. Distinct modes and physical slots stay separate.
 const evidenceCache=NuvellRecognitionMixed.evidenceCache(),entry={scores:new Map([[30,.91]])},other={scores:new Map()};
 assert.equal(evidenceCache.read(entry,30,'tile'),.91);assert.equal(evidenceCache.read(other,30,'tile'),undefined);
 evidenceCache.write(entry,20,'tile',.25);evidenceCache.write(entry,30,'verify',.82);evidenceCache.write(entry,30,'retry',.94);
 assert.deepEqual([...entry.scores],[[30,.91]]);assert.equal(evidenceCache.read(entry,20,'tile'),.25);assert.equal(evidenceCache.read(entry,30,'verify'),.82);assert.equal(evidenceCache.read(entry,30,'retry'),.94);
 assert.equal(evidenceCache.read(other,30,'retry'),undefined);
 for(let j=0;j<33000;j++)evidenceCache.write(other,j+1,'verify',.25);
 assert.equal(evidenceCache.stats.stored,32768);assert.ok(evidenceCache.stats.rejected>0);
 assert.equal(a.fast.autoRegister,false);
 console.log('Coarse ranking reuse: staged',a.fastRank,'vs exhaustive',a.oldRank,'; reused',a.fast.stagedStats.rankReused,'; cached bytes',a.fast.stagedStats.rankCachedBytes);
 console.log('Attribute-first synthetic parity: normal slots tile',a.fastTile,'vs',a.oldTile,'; boundary slots tile',b.fastTile,'vs',b.oldTile,'; skipped element tile',c.fastTile,'vs',c.oldTile);
})().catch(e=>{console.error(e);process.exitCode=1});
