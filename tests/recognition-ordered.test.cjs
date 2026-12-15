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
 console.log('Ordered recognition Python/JS parity:',cases.length,'complete synthetic batches');
})().catch(e=>{console.error(e);process.exitCode=1});
