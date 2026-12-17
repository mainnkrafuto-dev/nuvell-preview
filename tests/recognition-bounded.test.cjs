const assert=require('node:assert/strict');require('../recognition-bounded.js');require('../recognition-ordered.js');require('../recognition-review.js');
const make=n=>({dexNo:n,element:'火',acquisition:'gacha',mappingStatus:'active',terminalCandidates:[n]});
const rows=new Map([105,104,103,102,101].map(n=>[n,make(n)]));
const key=n=>[0,-n],bounds=[key(105),key(101)];
function fixture(){
 const results=[105,104,103,102,101].map((n,i)=>{
 const weak=i>0&&i<4,c={...make(n),precise:weak?.80:.96},second={...c,precise:weak?.72:.96},reasons=weak?['weak_image','second_weak_image']:[];
 return {slot:i,proposal:c,imageTop:c,secondImageTop:second,secondMargin:.40,bounds,headTail:{head:true,tail:true},reasons,passesExperimentalDoubleCheck:!weak,autoRegister:false,rangeSize:5,compared:5,finalVerification:{mode:'full'},stage1:{candidate:c,strictPass:!weak,reasons:weak?['weak_image']:[],rangeEvidence:{bounds,bothAnchors:true,imageTop:c,rangeTop:c,rangeWinnerAgrees:true,rangeSeparated:true,invalidScores:false,rangeSize:5,globalMargin:.40,rangeMargin:.40,singleCandidate:false}},attributeEvidence:{element:'火',possible:['火'],evidence:{badge:'火',badgeConflict:false},originalDexBounds:bounds}};
 });
 return {status:'experimental_review_only',autoRegister:false,expectedElement:'mixed',terminalRevision:'fixture',attributePlan:{consistent:true},groups:[{element:'火',recognitionStages:{finalPasses:2}}],results,registrationReview:NuvellRecognitionOrdered.registration(results,rows)};
}
const apply=(r,risk=new Set())=>NuvellRecognitionBounded.apply(r,rows,risk,NuvellRecognitionOrdered.registration);
const base=fixture(),snapshot=JSON.stringify(base),out=apply(base);
assert.equal(JSON.stringify(base),snapshot);assert.equal(out.boundedAcceptance.promoted,3);assert.equal(out.groups[0].recognitionStages.finalPasses,5);assert.equal(out.registrationReview.counts.registration_preview,5);assert.equal(out.autoRegister,false);
for(const i of [1,2,3]){assert.equal(out.results[i].stage1.strictPass,false);assert.deepEqual(out.results[i].boundedAcceptance.anchorSlots,[0,4]);assert.deepEqual(out.results[i].stage1,base.results[i].stage1);assert.deepEqual(out.results[i].secondImageTop,base.results[i].secondImageTop)}
const manifest={schema:1,contentRevision:'fixture',activeDexNos:[...rows.keys()]};assert.equal(NuvellRecognitionReview.summary(NuvellRecognitionReview.prepare(out,manifest)).pending,0);
const tests=[
 ['weak absolute',r=>r.secondImageTop={...r.secondImageTop,precise:.6999}],
 ['weak margin',r=>r.secondMargin=.2999],
 ['range margin',r=>r.stage1.rangeEvidence.rangeMargin=.2999],
 ['global margin',r=>r.stage1.rangeEvidence.globalMargin=.2999],
 ['different winner',r=>r.secondImageTop={...r.secondImageTop,dexNo:101}],
 ['no full verify',r=>r.finalVerification={mode:'stage1_only_experiment'}],
 ['attribute ambiguity',r=>r.attributeEvidence.possible=['火','水']],
 ['badge conflict',r=>r.attributeEvidence.evidence.badgeConflict=true],
 ['missing range',r=>r.stage1.rangeEvidence.bothAnchors=false],
 ['order conflict',r=>r.headTail.tail=false],
 ['out of range',r=>r.bounds=[key(105),key(104)]],
 ['missing comparator',r=>r.compared=1],
 ['unrelated hold',r=>r.reasons.push('attribute_conflict')],
 ['NaN',r=>r.secondMargin=NaN],
 ];
for(const [name,mutate] of tests){const f=fixture();mutate(f.results[2]);assert.equal(apply(f).results[2].passesExperimentalDoubleCheck,false,name)}
assert.equal(apply(fixture(),new Set([103])).results[2].passesExperimentalDoubleCheck,false);
{const f=fixture();f.results[0].stage1.strictPass=false;assert.equal(apply(f).boundedAcceptance.promoted,0)}
{const f=fixture();f.results[2].stage1.candidate={...f.results[2].stage1.candidate,dexNo:106};assert.equal(apply(f).boundedAcceptance.promoted,0)}
{const f=fixture();const row=rows.get(103);rows.set(103,{...row,terminalCandidates:[]});assert.equal(apply(f).results[2].passesExperimentalDoubleCheck,false);rows.set(103,row)}
console.log('Bounded acceptance: immutable evidence, non-cascading strict anchors, exact order, double scores, mapping, and negative cases passed');

// Independent boundary acceptance uses the original strict adjacent anchors;
// the held slot's full cross-attribute shadow is immutable evidence.
function boundaryFixture(){
 const a={...make(105),precise:.93},c={...make(104),precise:.81},b={...make(201),element:'水',precise:.93};
 const rows=new Map([a,c,b].map(x=>[x.dexNo,x])),bounds=[[0,-105],[1,-201]];
 const strict=(slot,x)=>({slot,proposal:x,stage1:{candidate:x,strictPass:true},headTail:{head:true,tail:true},passesExperimentalDoubleCheck:true,reasons:[],autoRegister:false});
 const first={dexNo:104,element:'火',score:.81},second={...first,score:.78};
 const d={bounds,rangeSize:3,compared:6,candidate:first,rangeMargin:.40,globalMargin:.41,passed:false,boundedShadow:{left:0,right:2,candidate:first,compared:6,firstMargin:.41,secondImageTop:second,secondMargin:.41,verified:6,knownRisk:false,imageEligible:true,passed:false,auditOnly:true,anchorsVerified:true,wouldPass:true}};
 const results=[strict(0,a),{slot:1,proposal:null,imageTop:null,stage1:{candidate:c,strictPass:false,tentativeSource:true,reasons:['attribute_ambiguous']},headTail:{head:false,tail:false},reasons:['attribute_ambiguous'],passesExperimentalDoubleCheck:false,attributeEvidence:{possible:['火','水'],originalDexBounds:bounds,boundaryEvidence:d,evidence:{badge:null,badgeConflict:false}},autoRegister:false},strict(2,b)];
 return {rows,report:{status:'experimental_review_only',autoRegister:false,expectedElement:'mixed',terminalRevision:'fixture',attributePlan:{consistent:true},stagedStats:{fallback:null,boundaryShadow:{auditOnly:true}},results,registrationReview:NuvellRecognitionOrdered.registration(results,rows),boundedAcceptance:{policy:'bounded-v1',promoted:0,slots:[],autoRegister:false}}};
}
const boundaryApply=(f,risk=new Set())=>NuvellRecognitionBounded.applyBoundary(f.report,f.rows,risk,NuvellRecognitionOrdered.registration);
{
 const f=boundaryFixture(),snapshot=JSON.stringify(f.report),out=boundaryApply(f);
 assert.equal(JSON.stringify(f.report),snapshot);assert.equal(out.boundedAcceptance.boundary.promoted,1);assert.equal(out.boundedAcceptance.promoted,1);assert.equal(out.results[1].passesExperimentalDoubleCheck,true);assert.equal(out.results[1].stage1.strictPass,false);assert.equal(out.results[1].headTail.mode,'boundary_strict_anchor_order');assert.deepEqual(out.results[1].attributeEvidence,f.report.results[1].attributeEvidence);assert.equal(out.registrationReview.counts.registration_preview,3);
 const m={schema:1,contentRevision:'fixture',activeDexNos:[...f.rows.keys()]};assert.equal(NuvellRecognitionReview.summary(NuvellRecognitionReview.prepare(out,m)).pending,0);
 for(const mutate of [r=>r.results[1].attributeEvidence.boundaryEvidence.boundedShadow.verified=5,r=>r.results[1].attributeEvidence.boundaryEvidence.boundedShadow.secondImageTop.score=.69,r=>r.results[1].attributeEvidence.boundaryEvidence.boundedShadow.secondMargin=.29,r=>r.results[1].attributeEvidence.boundaryEvidence.boundedShadow.secondImageTop.dexNo=103,r=>r.results[1].attributeEvidence.evidence.badgeConflict=true,r=>r.results[0].stage1.strictPass=false,r=>r.results[2].boundedAcceptance={policy:'bounded-v1'},r=>r.results[1].attributeEvidence.boundaryEvidence.boundedShadow.knownRisk=true,r=>r.results[1].attributeEvidence.boundaryEvidence.bounds=[[0,-103],[1,-201]],r=>r.attributePlan.consistent=false,r=>r.stagedStats.fallback='conflict']){const x=boundaryFixture();mutate(x.report);assert.equal(boundaryApply(x).boundedAcceptance.boundary.promoted,0)}
 assert.equal(boundaryApply(boundaryFixture(),new Set([104])).boundedAcceptance.boundary.promoted,0);
 const bad=boundaryFixture();bad.rows.set(104,{...bad.rows.get(104),terminalCandidates:[]});assert.equal(boundaryApply(bad).boundedAcceptance.boundary.promoted,0);
}
console.log('Boundary acceptance: shadow evidence preserved, full pool, strict adjacent anchors, order and mapping, UI review and negative cases');

// Atomic two-slot boundary run: no partial acceptance or chained anchors.
function runFixture(){
 const f=boundaryFixture(),r=f.report,first=r.results[1],second=JSON.parse(JSON.stringify(first));
 second.slot=2;second.stage1.candidate={...make(103),precise:.81};
 const d=second.attributeEvidence.boundaryEvidence;d.candidate={...d.candidate,dexNo:103};d.boundedShadow.candidate={...d.candidate};d.boundedShadow.secondImageTop={...d.boundedShadow.secondImageTop,dexNo:103};
 for(const x of [first,second]){x.attributeEvidence.evidence.badge='火';Object.assign(x.attributeEvidence.boundaryEvidence.boundedShadow,{right:3,runLength:2,runWouldPass:true})}
 r.results[2].slot=3;r.results.splice(2,0,second);f.rows.set(103,make(103));r.registrationReview=NuvellRecognitionOrdered.registration(r.results,f.rows);return f;
}
{
 const f=runFixture(),snapshot=JSON.stringify(f.report),out=boundaryApply(f);assert.equal(JSON.stringify(f.report),snapshot);assert.equal(out.boundedAcceptance.boundary.promoted,2);assert.equal(out.registrationReview.counts.registration_preview,4);assert.ok(out.results.slice(1,3).every(x=>x.passesExperimentalDoubleCheck&&x.boundedAcceptance.runLength===2&&x.headTail.mode==='boundary_run_strict_anchor_order'));assert.deepEqual(out.results[1].boundedAcceptance.anchorSlots,[0,3]);
 for(const mutate of [f=>f.report.results[2].attributeEvidence.boundaryEvidence.boundedShadow.verified=5,f=>f.report.results[1].attributeEvidence.boundaryEvidence.boundedShadow.runWouldPass=false,f=>f.report.results[2].attributeEvidence.evidence.badge=null,f=>f.report.results[2].attributeEvidence.boundaryEvidence.boundedShadow.right=2,f=>f.report.results[3].stage1.strictPass=false,f=>f.rows.set(103,{...make(103),terminalCandidates:[]})]){const x=runFixture();mutate(x);const rejected=boundaryApply(x);assert.equal(rejected.boundedAcceptance.boundary.promoted,0);assert.ok(rejected.results.slice(1,3).every(r=>!r.passesExperimentalDoubleCheck))}
 assert.equal(boundaryApply(runFixture(),new Set([103])).boundedAcceptance.boundary.promoted,0);
 console.log('Atomic boundary run acceptance: both accepted or both held, immutable original anchors and clean mapping');
}
