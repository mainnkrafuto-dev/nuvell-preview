const assert=require('node:assert/strict');
require('../recognition-badge.js');require('../recognition-mixed.js');require('../recognition-ordered.js');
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
 // Badge-only hints never change the full image verification policy.
 const a=[{badge:'火'},{badge:null},{badge:'火'},{badge:null},{badge:'木'}];
 assert.equal(mixed.badgeBounds(a)[1].suggested,'火');
 assert.deepEqual(mixed.badgeBounds(a)[3].possible,['火','水','木']);
 assert.equal(mixed.badgeBounds([{badge:'木'},{badge:null},{badge:'火'}])[1].suggested,null);
 // Same selected gallery and crop: cache only the initial scores, not final verification.
 let tileCalls=0,verifyCalls=0,rankCalls=0;
 globalThis.NuvellRecognitionCoarse={rankRGB:g=>{rankCalls++;return g.refs.map(r=>({dexNo:r.dexNo,coarse:r.dexNo%2?.95:.3}))}};
 globalThis.NuvellRecognitionPrecision={score:(cv,q,ref,mode)=>{if(mode==='tile')tileCalls++;if(mode==='verify')verifyCalls++;return ref.element==='火'&&ref.dexNo%2?.96:.25}};
 const rows=mixed.ORDER.flatMap((element,i)=>[100+2*i,101+2*i].map(dexNo=>({dexNo,element,acquisition:'gacha',terminalCandidates:[dexNo],mappingStatus:'active'})));
 const load=async element=>({gallery:{element,revision:'r',refs:rows.filter(r=>r.element===element)},rows,neighbors:{},getReference:async n=>rows.find(r=>r.dexNo===n)});
 const q=crop('火');
 const result=await mixed.runRGB({crops:[q],revision:'r',loadGroup:load,cv:{}});
 assert.equal(result.results[0].stage1.candidate.dexNo,101);
 assert.equal(rankCalls,6);assert.equal(tileCalls,10);assert.equal(verifyCalls,2);
 assert.equal(result.results[0].passesExperimentalDoubleCheck,true);
 assert.equal(result.autoRegister,false);
 // Adjacent and skipped attributes, inclusive boundary numbers, complete
 // interval, all old competitors and independent final comparison.
 const ev=(e,n,b=e)=>({badge:b,images:mixed.ORDER.map((x,k)=>({element:x,dexNo:x===e?n:500+k,score:x===e?.96:.20,runnerUpScore:.25}))});
 const left=ev('火',100),right=ev('水',200),gap=ev('水',210,null);
 const entries={'火':[90,100,110], '水':[190,200,210], '木':[300], '光':[400], '闇':[500]};
 const loadBoundary=async element=>({gallery:{element,revision:'r',refs:entries[element].map(dexNo=>({dexNo}))},neighbors:{}});
 const evidence2=[left,gap,right];
 assert.deepEqual(mixed.dexBounds(evidence2).get(1),[[0,-100],[1,-200]]);
 assert.deepEqual(mixed.dexBounds([left,gap,ev('木',300)]).get(1),[[0,-100],[2,-300]]);
 assert.equal(mixed.dexBounds([ev('火',100),gap,ev('火',110)]).size,0);
 const old=(e,i)=>new Map([[entries[e].at(-1),e==='水'?.92:.2]]);
 const evaluated=[];
 const resolve=async(bad=false,secondBad=false,skip=false)=>mixed.resolveBoundaries({evidence:skip?[left,gap,ev('木',300)]:evidence2,revision:'r',loadGroup:loadBoundary,
  initialScores:(e,i)=>bad&&e==='火'?new Map([[110,.99]]):old(e,i),
  score:async(g,i,n,mode)=>{evaluated.push([g.gallery.element,n,mode]);return mode==='verify'&&secondBad&&n===110?.99:n===210?.96:.2}});
 let p2=await resolve();
 assert.equal(p2.slots[1].element,'水');
 assert.equal(p2.slots[1].boundaryEvidence.candidate.dexNo,210);
 assert.equal(p2.slots[1].boundaryEvidence.rangeSize,4);
 assert.equal(p2.slots[1].boundaryEvidence.compared,8);
 assert.ok(evaluated.some(x=>x[1]===100&&x[2]==='tile'));
 assert.ok(evaluated.some(x=>x[1]===200&&x[2]==='tile'));
 assert.ok(evaluated.some(x=>x[1]===110&&x[2]==='verify'));
 assert.equal((await resolve(true)).slots[1].element,null);
 assert.equal((await resolve(false,true)).slots[1].element,null);
 assert.equal((await resolve(false,false,true)).slots[1].boundaryEvidence.rangeSize,6);
 // Weak boundary verify: do not weaken either gate, retain ALL rivals
 // (including other attributes and outside-bound previous candidates).
 for(const [targetScore,rivalScore,expected,compared] of [[.84,.25,false,1],[.93,.25,true,8],[.93,.88,false,8],[.93,.97,false,8]]){
  const p=await mixed.resolveBoundaries({evidence:evidence2,revision:'r',loadGroup:loadBoundary,initialScores:old,
   score:async(g,i,n,mode)=>mode==='retry'?(n===210?targetScore:n===110?rivalScore:.25):n===210?(mode==='verify'?.83:.96):.25});
  const d=p.slots[1].boundaryEvidence;
  assert.equal(d.retry.passed,expected);assert.equal(d.retry.compared,compared);assert.equal(d.passed,expected);
  assert.equal(p.slots[1].element,expected?'水':null);
 }
 console.log('badge color, mixed probe, cached evidence and cross-attribute dex boundary regression passed');
})().catch(e=>{console.error(e);process.exitCode=1});
