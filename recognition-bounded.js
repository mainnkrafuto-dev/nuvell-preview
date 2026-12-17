/* Opt-in post-audit: never modify identities, scores, strict anchors or storage. */
(function(root){'use strict';
function boundedAcceptance(report,rows,risky,register){
 const order=['火','水','木','光','闇'],thresholds={first:.75,second:.70,margin:.30};
 const original=report.results, mapping=report.registrationReview?.slots;
 if(report.autoRegister!==false||report.expectedElement!=='mixed'||!Array.isArray(original)||!Array.isArray(mapping)||mapping.length!==original.length||original.some((r,i)=>r.slot!==i||mapping[i]?.slot!==i))throw Error('invalid bounded acceptance input');
 const key=c=>[order.indexOf(c.element),-c.dexNo],cmp=(a,b)=>a[0]-b[0]||a[1]-b[1],valid=c=>c&&order.includes(c.element)&&Number.isSafeInteger(c.dexNo)&&c.dexNo>0;
 const same=(a,b)=>valid(a)&&valid(b)&&a.dexNo===b.dexNo&&a.element===b.element;
 const inside=(c,b)=>valid(c)&&Array.isArray(b)&&b.length===2&&b.every(k=>Array.isArray(k)&&k.length===2&&k.every(Number.isFinite))&&cmp(b[0],key(c))<=0&&cmp(key(c),b[1])<=0;
 const strict=r=>r.passesExperimentalDoubleCheck===true&&r.stage1?.strictPass===true&&r.reasons?.length===0&&r.headTail?.head===true&&r.headTail?.tail===true&&same(r.proposal,r.stage1.candidate)&&r.stage1.candidate.precise>=.85;
 const finiteGE=(n,f)=>Number.isFinite(n)&&n>=f;
 const audit={policy:'bounded-v1',thresholds,considered:0,promoted:0,blocked:{},slots:[],autoRegister:false};
 const block=reason=>{audit.blocked[reason]=(audit.blocked[reason]??0)+1};
 // No promotions if original identities already contradict global order.
 let prev=null,consistent=report.attributePlan?.consistent===true;
 for(const r of original){const c=r.stage1?.candidate;if(!c)continue;if(!valid(c)||prev&&cmp(key(prev),key(c))>0)consistent=false;prev=c}
 const weak=new Set(['weak_image','second_weak_image']);
 const eligible=original.filter(r=>r.passesExperimentalDoubleCheck===false&&r.reasons?.length&&r.reasons.every(s=>weak.has(s)));
 audit.considered=eligible.length;
 if(!consistent){for(const r of eligible)block('global_order_conflict');return {...report,boundedAcceptance:audit}}
 const left=[],right=[];let anchor=null;
 for(let i=0;i<original.length;i++){left[i]=anchor;if(strict(original[i]))anchor=original[i]}
 anchor=null;for(let i=original.length-1;i>=0;i--){right[i]=anchor;if(strict(original[i]))anchor=original[i]}
 const results=original.slice(),slots=mapping.slice(),groups=report.groups.map(g=>({...g,recognitionStages:{...g.recognitionStages}}));
 for(const r of eligible){
  const i=r.slot,c=r.stage1?.candidate,e=r.stage1?.rangeEvidence,a=r.attributeEvidence,l=left[i],h=right[i];
  if(!valid(c)||!same(c,r.proposal)||!same(c,r.imageTop)||!same(c,r.secondImageTop)||!same(c,e?.rangeTop)||!same(c,e?.imageTop)){block('identity_disagreement');continue}
  if(r.headTail?.head!==true||r.headTail?.tail!==true||!l||!h||l.proposal.element!==c.element||h.proposal.element!==c.element||!inside(c,r.bounds)||!inside(c,e?.bounds)||JSON.stringify(r.bounds)!==JSON.stringify([key(l.proposal),key(h.proposal)])||e.bothAnchors!==true||e.rangeWinnerAgrees!==true||e.rangeSeparated!==true||e.invalidScores!==false){block('order_or_anchor');continue}
  if(a?.element!==c.element||a.possible?.length!==1||a.possible[0]!==c.element||a.evidence?.badge!==c.element||a.evidence?.badgeConflict!==false||!inside(c,a.originalDexBounds)){block('attribute');continue}
  if(r.finalVerification?.mode!=='full'||!Number.isSafeInteger(r.compared)||r.compared<2||r.compared<r.rangeSize||!Number.isSafeInteger(e.rangeSize)||e.rangeSize<1||!finiteGE(e.globalMargin,thresholds.margin)||!(e.singleCandidate===true&&e.rangeSize===1||finiteGE(e.rangeMargin,thresholds.margin))||!finiteGE(r.secondMargin,thresholds.margin)||!finiteGE(c.precise,thresholds.first)||!finiteGE(r.secondImageTop.precise,thresholds.second)){block('image_evidence');continue}
  if(risky.has(c.dexNo)){block('known_risk');continue}
  const row=rows.get(c.dexNo);if(row?.element!==c.element||row.acquisition!=='gacha'||mapping[i].sourceDexNo!==c.dexNo||mapping[i].decision!=='recognition_review'){block('catalog');continue}
  const accepted={...r,reasons:[],passesExperimentalDoubleCheck:true,boundedAcceptance:{policy:audit.policy,originalReasons:r.reasons.slice(),anchorSlots:[l.slot,h.slot],autoRegister:false}};
  const m=register([accepted],rows).slots[0];
  if(m.decision==='recognition_review'||m.decision==='mapping_unresolved'){block('mapping');continue}
  results[i]=accepted;slots[i]=m;audit.promoted++;audit.slots.push(i);const g=groups.find(g=>g.element===c.element);if(g)g.recognitionStages.finalPasses++;
 }
 const counts={},mappingCounts={};for(const s of slots){counts[s.decision]=(counts[s.decision]??0)+1;mappingCounts[s.mappingDecision]=(mappingCounts[s.mappingDecision]??0)+1}
 return {...report,results,groups,registrationReview:{...report.registrationReview,slots,counts,mappingCounts},boundedAcceptance:audit};
}
function applyBoundary(report,rows,risky,register){
 const order=['火','水','木','光','闇'],key=c=>[order.indexOf(c.element),-c.dexNo],cmp=(a,b)=>a[0]-b[0]||a[1]-b[1],valid=c=>c&&order.includes(c.element)&&Number.isSafeInteger(c.dexNo)&&c.dexNo>0,same=(a,b)=>valid(a)&&valid(b)&&a.dexNo===b.dexNo&&a.element===b.element;
 const ge=(n,min)=>Number.isFinite(n)&&n>=min;
 const strict=r=>r?.passesExperimentalDoubleCheck===true&&r.stage1?.strictPass===true&&r.reasons?.length===0&&r.headTail?.head===true&&r.headTail?.tail===true&&same(r.proposal,r.stage1.candidate)&&ge(r.stage1.candidate.precise,.85)&&!r.boundedAcceptance;
 const old=report.boundedAcceptance,original=report.results,mapping=report.registrationReview?.slots;
 if(report.autoRegister!==false||report.expectedElement!=='mixed'||old?.policy!=='bounded-v1'||!Array.isArray(original)||!Array.isArray(mapping)||mapping.length!==original.length||original.some((r,i)=>r.slot!==i||mapping[i]?.slot!==i))throw Error('invalid boundary acceptance report');
 const boundary={considered:0,promoted:0,slots:[],blocked:{},autoRegister:false},audit={...old,slots:old.slots.slice(),boundary};
 const block=reason=>{boundary.blocked[reason]=(boundary.blocked[reason]??0)+1};
 const candidates=original.filter(r=>r.reasons?.length===1&&r.reasons[0]==='attribute_ambiguous');
 boundary.considered=candidates.length;
 let prev=null,consistent=report.attributePlan?.consistent===true;
 for(const r of original){const c=r.stage1?.candidate;if(!c)continue;if(!valid(c)||prev&&cmp(key(prev),key(c))>0)consistent=false;prev=c}
 if(!consistent||report.stagedStats?.fallback||report.stagedStats?.boundaryShadow?.auditOnly!==true){for(const r of candidates)block('global_order_or_audit');return {...report,boundedAcceptance:audit}}
 const results=original.slice(),slots=mapping.slice(),pending=new Map();
 for(const r of candidates){
  const i=r.slot,a=r.attributeEvidence,d=a?.boundaryEvidence,b=d?.boundedShadow,c=r.stage1?.candidate,l=original[b?.left],h=original[b?.right];
  if(!b||b.wouldPass!==true||b.auditOnly!==true||b.anchorsVerified!==true||b.imageEligible!==true||b.knownRisk!==false||b.passed!==false||d.passed!==false||r.passesExperimentalDoubleCheck!==false||r.stage1?.tentativeSource!==true||r.stage1.strictPass!==false||r.proposal!==null){block('missing_shadow_evidence');continue}
  if(!same(c,b.candidate)||!same(c,d.candidate)||!same(c,b.secondImageTop)||c.precise!==d.candidate.score||b.candidate.score!==d.candidate.score||b.firstMargin!==d.globalMargin||!ge(c.precise,.75)||!ge(b.secondImageTop.score,.70)||!ge(b.secondMargin,.30)||!ge(d.globalMargin,.30)||!(d.rangeSize===1||ge(d.rangeMargin,.30))||!Number.isSafeInteger(d.rangeSize)||d.rangeSize<1||!Number.isSafeInteger(d.compared)||d.compared<Math.max(2,d.rangeSize)||b.compared!==d.compared||b.verified!==d.compared){block('image_evidence');continue}
  const length=b.right-b.left-1,run=length>1;
  if(!Number.isSafeInteger(b.left)||!Number.isSafeInteger(b.right)||length<1||length>4||i<=b.left||i>=b.right||run&&(b.runLength!==length||b.runWouldPass!==true||a.evidence?.badge!==c.element)||!strict(l)||!strict(h)||order.indexOf(h.proposal.element)-order.indexOf(l.proposal.element)!==1||JSON.stringify(a.possible)!==JSON.stringify([l.proposal.element,h.proposal.element])||JSON.stringify(d.bounds)!==JSON.stringify([key(l.proposal),key(h.proposal)])||JSON.stringify(a.originalDexBounds)!==JSON.stringify(d.bounds)||cmp(key(l.proposal),key(c))>0||cmp(key(c),key(h.proposal))>0){block('order_or_anchor');continue}
  if(a.evidence?.badgeConflict!==false||(a.evidence.badge&&a.evidence.badge!==c.element)||risky.has(c.dexNo)){block('attribute_or_risk');continue}
  const row=rows.get(c.dexNo);
  if(row?.element!==c.element||row.acquisition!=='gacha'||mapping[i].sourceDexNo!==c.dexNo||mapping[i].decision!=='recognition_review'){block('catalog');continue}
  const accepted={...r,proposal:c,imageTop:c,secondImageTop:{...c,precise:b.secondImageTop.score},secondMargin:b.secondMargin,bounds:d.bounds,rangeSize:d.rangeSize,compared:d.compared,stage1:{...r.stage1,tentativeSource:false},headTail:{head:true,tail:true,mode:run?'boundary_run_strict_anchor_order':'boundary_strict_anchor_order',previousDexNo:l.proposal.dexNo,nextDexNo:h.proposal.dexNo},passesExperimentalDoubleCheck:true,reasons:[],boundedAcceptance:{policy:old.policy,kind:'boundary',originalReasons:r.reasons.slice(),originalHeadTail:r.headTail,anchorSlots:[b.left,b.right],...(run?{runLength:length}:{}),autoRegister:false}};
  const m=register([accepted],rows).slots[0];
  if(!['registration_preview','mapping_review'].includes(m.decision)||m.mappingReasons?.length||m.mappingDecision==='choose_target'){block('mapping');continue}
  pending.set(i,{accepted,m,left:b.left,right:b.right});
 }
 // Commit a run only when every interior slot independently passed all
 // checks, shares the exact original anchors and remains in source order.
 // Never let a newly promoted member serve as an anchor for another.
 for(const [i,p] of pending){
  if(i!==p.left+1)continue;
  const members=Array.from({length:p.right-p.left-1},(_,k)=>pending.get(p.left+k+1));
  if(!members.every(x=>x&&x.left===p.left&&x.right===p.right)||members.some((x,k)=>k&&cmp(key(members[k-1].accepted.proposal),key(x.accepted.proposal))>0)){block('incomplete_boundary_run');continue}
  for(const x of members){const j=x.accepted.slot;results[j]=x.accepted;slots[j]=x.m;boundary.promoted++;boundary.slots.push(j);audit.promoted++;audit.slots.push(j)}
 }
 const counts={},mappingCounts={};for(const s of slots){counts[s.decision]=(counts[s.decision]??0)+1;mappingCounts[s.mappingDecision]=(mappingCounts[s.mappingDecision]??0)+1}
 audit.slots.sort((a,b)=>a-b);
 return {...report,results,registrationReview:{...report.registrationReview,slots,counts,mappingCounts},boundedAcceptance:audit};
}
root.NuvellRecognitionBounded=Object.freeze({apply:boundedAcceptance,applyBoundary});
})(globalThis);
