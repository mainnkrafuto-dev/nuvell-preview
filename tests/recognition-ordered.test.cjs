const fs=require('node:fs'),assert=require('node:assert/strict');
require('../recognition-ordered.js');
const cases=JSON.parse(fs.readFileSync(process.argv[2]));
function same(a,b,path='root'){
 if(typeof a==='number'&&typeof b==='number'){assert.ok(Math.abs(a-b)<1e-9,path+' number mismatch '+a+' '+b);return}
 if(a&&b&&typeof a==='object'&&typeof b==='object'){assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+' keys');for(const k of Object.keys(a))same(a[k],b[k],path+'.'+k);return}
 assert.deepEqual(a,b,path)
}
(async()=>{
 for(const f of cases){
  const calls=[];
  const report=await NuvellRecognitionOrdered.run({...f,
   rankSlot:i=>Object.entries(f.table[i]).map(([dexNo,s])=>({dexNo:Number(dexNo),coarse:s.coarse})),
   scoreSlot:(i,n,mode)=>{calls.push([i,n,mode]);return f.table[i][n][mode]}
  });
  same(report,f.expected);
  assert.ok(calls.every(([i,n])=>!f.holds.includes(i)&&n>=100&&n<135));
  assert.equal(report.autoRegister,false);
 }
 const f=cases[0];await assert.rejects(NuvellRecognitionOrdered.run({...f,rankSlot:()=>[],scoreSlot:()=>1}));
 // Scale regression: five 900-reference groups, 1500 physical slots.
 for(let group=0;group<5;group++){
  const element=['火','水','木','光','闇'][group],rows=Array.from({length:900},(_,i)=>({dexNo:group*1000+i+1,element,acquisition:'gacha',terminalCandidates:[group*1000+i+1],mappingStatus:'active'}));
  const expected=Array.from({length:300},(_,i)=>group*1000+900-Math.floor(i/2)*3),holds=[145],weak=173;
  const report=await NuvellRecognitionOrdered.run({rows,element,revision:'scale',count:300,holds,rankSlot:i=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:.1})),scoreSlot:(i,n)=>n===expected[i]?(i===weak?.80:.96):.15});
  assert.equal(report.results.length,300);assert.equal(report.registrationReview.slots.length,300);assert.equal(report.autoRegister,false);
  for(let i=0;i<300;i++){assert.equal(report.results[i].slot,i);assert.equal(report.results[i].passesExperimentalDoubleCheck,i!==145&&i!==weak);if(i!==145)assert.equal(report.results[i].stage1.candidate.dexNo,expected[i])}
 }
 // Fine recovery: original first image is strong, ordinary verify/retry
 // just below gate. All rivals are compared on potential success.
 for(const [kind,initial,retryValue,fineValue,rival,expected,callsExpected] of [
  ['pass',.94,.845,.91,.3,true,3],['rival',.94,.845,.91,.86,false,3],
  ['weak-target',.94,.845,.82,.3,false,1],['weak-first',.81,.845,.94,.3,false,0],
  ['too-weak-retry',.94,.81,.94,.3,false,0]]){
  const rows=[101,102,103].map(dexNo=>({dexNo,element:'火',acquisition:'gacha',terminalCandidates:[dexNo],mappingStatus:'active'})),calls=[];
  const report=await NuvellRecognitionOrdered.run({rows,element:'火',revision:'fine-test',count:1,fastRetries:true,rankSlot:()=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===102?.99:.1})),scoreSlot:(i,n,mode)=>n!==102?.2:mode==='tile'?initial:mode==='verify'?.84:retryValue,
   fineSlot:(i,n)=>{calls.push(n);return n===102?fineValue:rival}});
  assert.equal(report.results[0].passesExperimentalDoubleCheck,expected,kind);assert.equal(calls.length,callsExpected,kind);assert.equal(report.autoRegister,false);
 }
 // Selective final policy: no second scores are fabricated; weak,
 // risky, unbounded and incomplete evidence retain full verification.
 {
  const rows=Array.from({length:5},(_,i)=>({dexNo:101+i,element:'火',acquisition:'gacha',terminalCandidates:[101+i],mappingStatus:'active'}));
  const expected=[105,104,103,102,101];
  async function probe(finalPolicy,neighbors={},weak=-1){
   const calls=[];
   const report=await NuvellRecognitionOrdered.run({rows,element:'火',revision:'selective',count:5,finalPolicy,neighbors,
    rankSlot:i=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:.1})),
    scoreSlot:(i,n,mode)=>{calls.push([i,n,mode]);return n===expected[i]?(i===weak?.81:.96):.20}});
   return {report,calls}
  }
  const full=await probe('full'),selective=await probe('selective');
  assert.deepEqual(selective.report.results.map(r=>r.passesExperimentalDoubleCheck),full.report.results.map(r=>r.passesExperimentalDoubleCheck));
  assert.deepEqual(selective.report.results.filter(r=>r.finalVerification?.mode==='stage1_only_experiment').map(r=>r.slot),[1,2,3]);
  assert.equal(selective.calls.filter(x=>x[2]==='verify').length,10);
  assert.equal(full.calls.filter(x=>x[2]==='verify').length,25);
  for(const r of selective.report.results.filter(r=>r.finalVerification?.mode==='stage1_only_experiment')){assert.equal(r.secondImageTop,null);assert.equal(r.secondMargin,null);assert.equal(r.compared,0);assert.equal(r.autoRegister,false)}
  const risk=await probe('selective',{101:[103]});
  assert.equal(risk.report.results[2].finalVerification.mode,'full');
  const weak=await probe('selective',{},2);
  assert.equal(weak.report.results[2].finalVerification.mode,'full');
  assert.equal(weak.report.results[2].passesExperimentalDoubleCheck,false);
  assert.equal(selective.report.autoRegister,false);
  console.log('Selective final verification: strict interior, risk, weak, endpoints and no fabricated score passed');
 }
 // A fully evaluated successful range retry need not be scored again
 // under the selective experiment. Keep original fallback on any risk,
 // changed winner, insufficient margin or normal full-policy run.
 {
  const rows=[101,102,103,104,105].map(dexNo=>({dexNo,element:'火',acquisition:'gacha',terminalCandidates:[dexNo],mappingStatus:'active'})),expected=[105,104,103,102,101];
  async function trial(policy,risk={},retryRival=.25){
   const calls=[];
   const report=await NuvellRecognitionOrdered.run({rows,element:'火',revision:'reuse-retry',count:5,finalPolicy:policy,neighbors:risk,fastRetries:true,rankSlot:i=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:.2})),scoreSlot:(i,n,mode)=>{calls.push([i,n,mode]);if(i!==2)return n===expected[i]?.96:.2;return n===103?(mode==='tile'?.83:mode==='retry'?.94:.81):mode==='retry'?retryRival:.2}});
   return {item:report.results[2],calls};
  }
  const full=await trial('full'),reuse=await trial('selective');
  assert.equal(full.item.rangeRecovery.passed,true);
  assert.equal(full.item.passesExperimentalDoubleCheck,false);
  assert.equal(reuse.item.finalVerification.mode,'range_retry_reused_experiment');
  assert.equal(reuse.item.secondImageTop.precise,.94);
  assert.equal(reuse.item.passesExperimentalDoubleCheck,true);
  assert.equal(reuse.calls.filter(x=>x[0]===2&&x[2]==='verify').length,0);
  const risk=await trial('selective',{101:[103]});assert.equal(risk.item.finalVerification.mode,'full');assert.equal(risk.item.passesExperimentalDoubleCheck,false);
  const rival=await trial('selective',{},.90);assert.equal(rival.item.finalVerification.mode,'full');assert.equal(rival.item.passesExperimentalDoubleCheck,false);
  console.log('Range retry reuse: exact stored evidence, risk fallback, rival rejection passed');
 }
 // Initial shortlist shadow must detect a hidden stronger rival, a
 // false anchor, and an expanded order window, without changing results.
 {
  const rows=Array.from({length:35},(_,i)=>({dexNo:101+i,element:'火',acquisition:'gacha',terminalCandidates:[101+i],mappingStatus:'active'}));
  const expected=[130,120,110];let audit=null;
  const args={rows,element:'火',revision:'initial-shadow',count:3,rankSlot:i=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:r.dexNo===expected[i]+1?.98:r.dexNo===expected[i]-1?.4:.7})),scoreSlot:(i,n)=>n===expected[i]?(i===1?.88:.96):i===1&&n===119?.90:.20};
  const baseline=await NuvellRecognitionOrdered.run(args),shadow=await NuvellRecognitionOrdered.run({...args,initialPoolAudit:v=>audit=v});
  assert.deepEqual(shadow,baseline);
  // 119 is not necessarily in the first 30 under a tied coarse ranking;
  // use an explicit rank-10 rival for the false-anchor test.
  const args2={...args,rankSlot:i=>rows.map(r=>({dexNo:r.dexNo,coarse:r.dexNo===expected[i]?.99:r.dexNo===119?.60:r.dexNo>=101&&r.dexNo<=108?.7:.1}))};
  await NuvellRecognitionOrdered.run({...args2,initialPoolAudit:v=>audit=v});
  assert.equal(audit['5_adaptive'].winnerChanges,1);assert.equal(audit['5_adaptive'].newStrong,1);
  assert.equal(audit['15_adaptive'].winnerChanges,0);assert.ok(audit['5_adaptive'].compared<audit['5_adaptive'].full);
  assert.ok(audit['5_adaptive'].boundsChanges>0);
  console.log('Initial shortlist shadow: hidden rival, false anchor, range change and unchanged actual output passed');
 }
 console.log('Fine recovery strict gates: 5 cases');
 console.log('1500-slot / 4500-reference synthetic ordered scale regression passed');
 console.log('Ordered recognition Python/JS parity:',cases.length,'complete synthetic batches');
})().catch(e=>{console.error(e);process.exitCode=1});
