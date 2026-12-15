const assert=require('node:assert/strict');
require('../recognition-badge.js');require('../recognition-mixed.js');
const badge=NuvellRecognitionBadge,mixed=NuvellRecognitionMixed;
const colors={'火':[245,15,8],'水':[10,130,240],'木':[10,245,15],'光':[240,160,10],'闇':[150,25,220]};
function crop(element,partial=false){const a=new Uint8Array(106*106*3);a.fill(60);const rgb=colors[element];for(let y=0;y<106;y++)for(let x=0;x<106;x++){const d=(x-17)**2+(y-18)**2;if(d<196&&(!partial||d<100))a.set(rgb,(y*106+x)*3)}return a}
for(const e of mixed.ORDER)assert.equal(badge.detect(crop(e)).element,e);
assert.equal(badge.detect(crop('火',true)).element,null);
assert.equal(badge.combine([crop('火'),crop('水')]).conflict,true);
assert.equal(badge.combine([crop('木'),crop('木',true)]).element,'木');
assert.throws(()=>badge.detect(new Uint8Array(1)));
(async()=>{
 // Inject deterministic pixel scorers to exercise actual five-gallery orchestration.
 const calls=[],colorsByCrop=new Map();
 const qs=[crop('火'),crop('木'),crop('闇'),null];
 qs.forEach((q,i)=>{if(q)colorsByCrop.set(q,['火','木','闇'][i])});
 globalThis.NuvellRecognitionCoarse={rankRGB:g=>g.refs.map(r=>({dexNo:r.dexNo,coarse:.9}))};
 globalThis.NuvellRecognitionPrecision={score:(cv,q,ref)=>colorsByCrop.get(q)===ref.element? .96:.2};
 const loadGroup=async element=>{calls.push(element);const dexNo=100+mixed.ORDER.indexOf(element);return {gallery:{element,revision:'r',refs:[{dexNo}]},neighbors:{},getReference:async()=>({element})}};
 const evidence=await mixed.probe({crops:qs,revision:'r',loadGroup,cv:{}});
 assert.deepEqual(calls,mixed.ORDER);
 assert.deepEqual(mixed.plan(evidence).slots.map(x=>x.element),['火','木','闇',null]);
 const conflict=structuredClone(evidence[0]);conflict.badgeConflict=true;
 assert.equal(mixed.plan([conflict]).slots[0].element,null);
 console.log('badge color and mixed probe regression passed');
})().catch(e=>{console.error(e);process.exitCode=1});
