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
 console.log('1500-slot / 4500-reference synthetic ordered scale regression passed');
 console.log('Ordered recognition Python/JS parity:',cases.length,'complete synthetic batches');
})().catch(e=>{console.error(e);process.exitCode=1});
