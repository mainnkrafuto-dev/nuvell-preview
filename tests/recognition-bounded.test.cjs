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
