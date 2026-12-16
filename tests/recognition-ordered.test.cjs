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
 console.log('Fine recovery strict gates: 5 cases');
 console.log('1500-slot / 4500-reference synthetic ordered scale regression passed');
 console.log('Ordered recognition Python/JS parity:',cases.length,'complete synthetic batches');
})().catch(e=>{console.error(e);process.exitCode=1});
