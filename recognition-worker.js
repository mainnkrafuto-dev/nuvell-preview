'use strict';
importScripts('recognition-coarse.js?v=engine-metrics-29','recognition-precision.js?v=engine-metrics-24','recognition-ordered.js?v=engine-metrics-25','recognition-assets.js?v=engine-metrics-36','recognition-badge.js','recognition-mixed.js?v=engine-metrics-25','recognition-staged.js?v=engine-metrics-32','recognition-rows.js?v=engine-metrics-43');
const localBase=new URL('recognition-browser/',self.location.href);
let current=null,busy=false,cvPromise=null,cvSource=null;
async function opencv(release){
 const base=release.base,key=base.href;
 if(cvSource!==null&&cvSource!==key)throw Error('recognition runtime changed; restart worker');
 cvSource=key;
 if(!cvPromise)cvPromise=(async()=>{
  // Do not await an Emscripten module object directly: legacy builds can
  // expose a self-resolving thenable. Wrap the initialized module instead.
  let runtime=null;
  const options={locateFile:name=>new URL(name,base).href,onRuntimeInitialized(){runtime=self.cv?.Mat?self.cv:this}};
  const urls=[];
  try{
   let script=new URL('opencv.js',base).href;
   if(release.runtime){
    const files=new Map();
    for(const f of release.runtime.wasm){const u=URL.createObjectURL(new Blob([await NuvellRecognitionAssets.verified(base,f)],{type:'application/wasm'}));urls.push(u);files.set(f.path,u)}
    options.locateFile=name=>{if(!files.has(name))throw Error('unverified runtime dependency');return files.get(name)};
    script=URL.createObjectURL(new Blob([await NuvellRecognitionAssets.verified(base,release.runtime.js)],{type:'application/javascript'}));urls.push(script);
   }
   self.Module=options;
   importScripts(script);
  const mod=self.cv;if(!mod)throw Error('OpenCV unavailable');
  if(mod instanceof Promise)mod.then(v=>{runtime=v},e=>{runtime={error:String(e)}});
  const until=Date.now()+30000;
  while(Date.now()<until){
   if(runtime?.error)throw Error(runtime.error);
   const ready=runtime?.Mat?runtime:mod.Mat?mod:null;
   if(ready)return {cv:ready};
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error('OpenCV runtime initialization timeout');
  }finally{for(const u of urls)URL.revokeObjectURL(u)}
 })();
 return cvPromise;
}
// Share computation, never physical slot identities. Sampled hash only
// selects a bucket; every reuse requires full byte equality.
function canonicalize(crops){const buckets=new Map(),duplicates=new WeakSet();let reused=0,bytes=0;
 for(let i=0;i<crops.length;i++){const q=crops[i];if(!q)continue;let hash=2166136261;for(let j=0;j<q.length;j+=16)hash=Math.imul(hash^q[j],16777619)>>>0;
  const bucket=buckets.get(hash)??[];let same=null;for(const a of bucket){if(a.length!==q.length)continue;if(a===q){same=a;break}let equal=true;for(let j=0;j<q.length;j++)if(q[j]!==a[j]){equal=false;break}if(equal){same=a;break}}
  if(same){crops[i]=same;duplicates.add(same);reused++;bytes+=q.byteLength}else if(bucket.length<8){bucket.push(q);buckets.set(hash,bucket)}
 }return {duplicates,reused,bytes}}
self.onmessage=async({data:m})=>{
 const id=m?.id,started=performance.now();
 if(busy){self.postMessage({id,type:'error',message:'recognition worker busy'});return}
 busy=true;
 try{
  if(m.type==='load'){
   current=null;self.postMessage({id,type:'progress',phase:'asset-load'});const release=await NuvellRecognitionAssets.release(m.revision,localBase);const data=await NuvellRecognitionAssets.load(release.base,m.element,m.revision,release.manifest);self.postMessage({id,type:'progress',phase:'wasm-init'});const {cv}=await opencv(release);
   if(!cv.Mat)throw Error('OpenCV initialization failed');
   current={...data,cv};self.postMessage({id,type:'loaded',count:data.gallery.refs.length,revision:data.gallery.revision});
  }else if(m.type==='run-mixed'||m.type==='run-screenshots'){
   // Experimental path: normalized, deduplicated physical slots only.
   // No public UI or automatic registration; performance is not yet qualified.
   if(!m.revision||!Number.isSafeInteger(m.count)||m.count<1||m.count>2000)throw Error('invalid mixed crop count');
   // Validate the public worker boundary BEFORE loading any catalog or WASM.
   // The capture page already normalizes frames to this maximum RGB budget.
   const rgbLength=q=>q instanceof Uint8Array||q instanceof ArrayBuffer?q.byteLength:-1;
   if(m.type==='run-screenshots'){
    if(!Array.isArray(m.images)||m.images.length<1||m.images.length>60)throw Error('invalid screenshot count (1-60)');
    let bytes=0;
    for(const im of m.images){
     if(!im||!Number.isSafeInteger(im.width)||!Number.isSafeInteger(im.height)||im.width<1||im.height<1||im.width*im.height>20000000||rgbLength(im.rgb)!==im.width*im.height*3)throw Error('invalid screenshot RGB');
     bytes+=rgbLength(im.rgb);
     if(bytes>60*707*1536*3)throw Error('screenshot RGB budget exceeded');
    }
   }else{
    if(!Array.isArray(m.crops)||m.crops.length!==m.count||m.crops.some(q=>q!==null&&rgbLength(q)!==106*106*3))throw Error('invalid mixed crop payload');
    if(m.observations!==undefined&&(!Array.isArray(m.observations)||m.observations.length!==m.count||m.observations.some(a=>!Array.isArray(a)||a.length>60||a.some(q=>rgbLength(q)!==106*106*3))))throw Error('invalid mixed observations');
    if(m.observations&&m.observations.reduce((sum,a)=>sum+a.length,0)>60*707*1536*3/(106*106*3))throw Error('mixed observation budget exceeded');
   }
   current=null;self.postMessage({id,type:'progress',phase:'asset-load'});const release=await NuvellRecognitionAssets.release(m.revision,localBase);const releaseMs=performance.now()-started;const assetSession=NuvellRecognitionAssets.session(release.base,m.revision,release.manifest);self.postMessage({id,type:'progress',phase:'wasm-init'});const wasmStart=performance.now(),{cv}=await opencv(release),wasmMs=performance.now()-wasmStart,rowStart=performance.now();
   let crops,observations,capture=null;
   if(m.type==='run-screenshots'){
    self.postMessage({id,type:'progress',phase:'row-alignment'});
    const frames=m.images.map(im=>({width:im.width,height:im.height,rgb:im.rgb instanceof Uint8Array?im.rgb:new Uint8Array(im.rgb)}));
    let r;
    try{r=NuvellRecognitionRows.select(cv,frames,m.geometry,m.count,m.occlusions,i=>{const n=frames.length;self.postMessage({id,type:'progress',phase:'row-alignment',done:i+1,total:n,frameProgress:{key:'row-grid',done:Array.from({length:n},(_,j)=>j<=i?1:0),total:Array(n).fill(1),active:i+1<n?i+1:null}})})}
    catch(e){const images=m.images.map(im=>im.rgb);let diagnostics=null;try{diagnostics=NuvellRecognitionGrid.diagnose(frames,m.geometry)}catch(_){}self.postMessage({id,type:'error',message:String(e.message||e),retryImages:images,layoutDiagnostics:diagnostics},images.map(q=>q.buffer));return}
    ({crops,observations}=r);
    const {crops:discard,observations:discard2,...meta}=r;capture=meta;
    self.postMessage({id,type:'layout',frameOrder:capture.frameOrder??frames.map((_,i)=>i)});m.images=[];
   }else{
    if(!Array.isArray(m.crops)||m.crops.length!==m.count)throw Error('invalid mixed crop count');
    crops=m.crops.map(q=>q===null?null:new Uint8Array(q));
    observations=m.observations?.map(a=>a.map(q=>new Uint8Array(q)));
   }
   const rowMs=performance.now()-rowStart,recognitionStart=performance.now(),backend=m.nccBackend??'opencv';
   if(!['opencv','fft','fft-contig'].includes(backend))throw Error('invalid NCC backend');
   let fft=null;
   if(backend==='fft'||backend==='fft-contig'){
    // Explicit opt-in only. An unsupported SIMD device fails visibly;
    // never silently report an OpenCV run as an FFT benchmark.
    importScripts('recognition-fft-experiment.js?v=engine-metrics-27');
    const contiguous=backend==='fft-contig',asset=contiguous?'recognition-ncc-contig.wasm?v=engine-metrics-27':'recognition-ncc-experiment.wasm?v=engine-metrics-17b';
    const response=await fetch(new URL(asset,self.location.href));
    if(!response.ok)throw Error('FFT experimental asset unavailable');
    const bytes=await response.arrayBuffer();
    if(contiguous){
     const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
     if(digest!=='b47bfb7c9c8a7c7a9755f513d20049c7aab8047ff6727a6386856a332bd08472')throw Error('FFT contiguous checksum mismatch');
    }
    fft=await NuvellRecognitionFFT.create(bytes,contiguous?'fft-simd-contiguous-experimental':'fft-simd-experimental');
   }
   const coarseBackend=m.coarseBackend??'js';if(!['js','simd','simd-seeded'].includes(coarseBackend))throw Error('invalid coarse backend');
   let coarseScreen=null;
   if(coarseBackend!=='js'){
    const asset=coarseBackend==='simd-seeded'?'recognition-coarse-seeded.wasm?v=engine-metrics-29':'recognition-coarse-screen.wasm?v=engine-metrics-26';
    const res=await fetch(new URL(asset,self.location.href));
    if(!res.ok)throw Error('coarse SIMD asset unavailable');
    coarseScreen=await NuvellRecognitionCoarse.createScreening(await res.arrayBuffer(),coarseBackend);
   }
   const dedupStart=performance.now(),dedup=canonicalize(crops),dedupMs=performance.now()-dedupStart,precisionStats=NuvellRecognitionPrecision.beginBatch(cv,dedup.duplicates,fft),coarseStats=NuvellRecognitionCoarse.beginBatch(dedup.duplicates,coarseScreen);
   const strategy=m.strategy??'attribute-first';
   if(!['attribute-first','exhaustive'].includes(strategy))throw Error('invalid mixed recognition strategy');
   const engine=strategy==='exhaustive'?NuvellRecognitionMixed:NuvellRecognitionStaged;
   let labels=null,metadata=null;const risky=new Set(),acceptPolicy=m.acceptPolicy??'strict';if(!['strict','bounded','bounded-boundary'].includes(acceptPolicy))throw Error('invalid acceptance policy');
   let meter=null;
   function sendProgress(p){
    const {frameScope,framePass,frameStep,...event}=p;
    if(capture&&Array.isArray(frameScope)&&Number.isInteger(p.slot)){
     const key=framePass??p.phase+':'+(p.element??'');
     const ordered=key==='ordered-all',steps=ordered?3:1;
     if(!meter||meter.key!==key){const n=capture.rowPhases.length,total=Array(n).fill(0),sources=new Map();for(const slot of frameScope){const im=capture.provenance[slot]?.selected?.image;if(Number.isInteger(im)&&!sources.has(slot)){sources.set(slot,im);total[im]+=steps}}meter={key,total,done:Array(n).fill(0),bands:Array.from({length:n},()=>[]),sources,seen:new Map()}}
     const i=meter.sources.get(p.slot),step=ordered?frameStep:1;
     if(i!==undefined&&Number.isInteger(step)&&step>=1&&step<=steps){const prior=meter.seen.get(p.slot)??0;if(step>prior){meter.seen.set(p.slot,step);const delta=step-prior;meter.done[i]+=delta;const bands=meter.bands[i],element=['火','水','木','光','闇'].includes(p.element)?p.element:null,last=bands[bands.length-1];if(last&&last[0]===element)last[1]+=delta;else bands.push([element,delta])}}
     const order=capture.frameOrder??meter.total.map((_,j)=>j),active=i!==undefined&&(ordered||meter.done[i]<meter.total[i])?i:order.find(j=>meter.done[j]<meter.total[j])??null;
     event.frameProgress={key,done:meter.done.slice(),total:meter.total.slice(),active,bands:meter.bands.map(row=>row.map(b=>b.slice()))};
    }else if(p.phase==='fallback')meter=null;
    self.postMessage({id,type:'progress',...event})
   }
   const finalPolicy=m.finalPolicy??'full';if(!['full','selective'].includes(finalPolicy))throw Error('invalid final policy');
   const initialPolicy=m.initialPolicy??'full';if(!['full','adaptive'].includes(initialPolicy)||initialPolicy==='adaptive'&&finalPolicy!=='selective')throw Error('invalid initial policy');
   let report=await engine.runRGB({crops,observations,revision:m.revision,cv,finalPolicy,initialPolicy,boundaryAudit:acceptPolicy!=='strict',
    loadGroup:async element=>{const g=await assetSession.load(element);for(const [n,others] of Object.entries(g.neighbors??{})){risky.add(Number(n));for(const id of others)risky.add(id)}if(!labels){metadata=new Map(g.rows.map(r=>[r.dexNo,r]));labels=new Map(g.rows.map(r=>[r.dexNo,{name:r.name,formation:r.formation,element:r.element}]))}return g},
    onProgress:sendProgress});
   const acceptanceStart=performance.now();
   if(acceptPolicy!=='strict'){importScripts('recognition-bounded.js?v=engine-metrics-34');report=NuvellRecognitionBounded.apply(report,metadata,risky,NuvellRecognitionOrdered.registration)}
   let acceptanceMs=performance.now()-acceptanceStart;
   // Preserve a visually comparable tentative candidate for unresolved attribute
   // slots. Keep the original fail-closed reasons and never grant a pass.
   if(metadata)for(const r of report.results){
    if(r.stage1?.candidate||!crops[r.slot])continue;
    const e=r.attributeEvidence,possible=e?.possible??[],b=e?.boundaryEvidence;
    const ranked=e?.evidence?.images??[];
    const hint=b?.candidate??ranked.filter(x=>possible.includes(x.element)).sort((a,b)=>b.score-a.score||a.dexNo-b.dexNo)[0];
    const row=metadata.get(hint?.dexNo);
    if(!row||row.acquisition!=='gacha'||hint.score<.75)continue;
    const candidate={dexNo:row.dexNo,element:row.element,acquisition:row.acquisition,terminalCandidates:row.terminalCandidates,mappingStatus:row.mappingStatus,precise:hint.score};
    r.stage1={...r.stage1,candidate,tentativeSource:true};r.passesExperimentalDoubleCheck=false;
    const item=NuvellRecognitionOrdered.registration([r],metadata).slots[0];report.registrationReview.slots[r.slot]=item;
   }
   if(metadata){const counts={},mappingCounts={};for(const s of report.registrationReview.slots){counts[s.decision]=(counts[s.decision]||0)+1;mappingCounts[s.mappingDecision]=(mappingCounts[s.mappingDecision]||0)+1}report.registrationReview.counts=counts;report.registrationReview.mappingCounts=mappingCounts}
   if(acceptPolicy==='bounded-boundary'){const start=performance.now();report=NuvellRecognitionBounded.applyBoundary(report,metadata,risky,NuvellRecognitionOrdered.registration);acceptanceMs+=performance.now()-start}
   const recognitionMs=performance.now()-recognitionStart;NuvellRecognitionPrecision.endBatch();NuvellRecognitionCoarse.endBatch();
   // Return the selected source crops separately for local visual review.
   // They are never included in the JSON report or persisted.
   const ids=new Set(report.registrationReview.slots.flatMap(s=>[s.sourceDexNo,...s.targetCandidates]).filter(Number.isSafeInteger));
   const reviewLabels=Object.fromEntries([...ids].filter(n=>labels?.has(n)).map(n=>[n,labels.get(n)]));
   // Review images are public, verified catalog RGB; never copy them into report JSON.
   const reviewStart=performance.now(),reviewReferences={},missingReferenceImages=[];
   if(m.type==='run-screenshots'&&m.reviewImages===true){
    const pending=report.registrationReview.slots.filter(s=>s.decision!=='registration_preview'&&!(s.decision==='mapping_review'&&s.mappingDecision==='single_target_review'));
    const rescued=report.boundedAcceptance?.slots??[];const wanted=[...new Set([...pending,...rescued.map(i=>report.registrationReview.slots[i])].flatMap(s=>[s.sourceDexNo,...s.targetCandidates]).filter(Number.isSafeInteger))];
    let done=0;self.postMessage({id,type:'progress',phase:'review-images',done,total:wanted.length,overall:.94});
    for(const e of ['火','水','木','光','闇']){
     const ns=wanted.filter(n=>labels?.get(n)?.element===e);if(!ns.length)continue;
     try{const g=await assetSession.load(e);
      for(const n of ns){try{const q=await g.getReference(n);reviewReferences[n]=Uint8Array.from(q)
      }catch{missingReferenceImages.push(n)}finally{done++;self.postMessage({id,type:'progress',phase:'review-images',done,total:wanted.length,overall:.94+.05*done/Math.max(1,wanted.length)})}}
     }catch{for(const n of ns)if(!reviewReferences[n]&&!missingReferenceImages.includes(n))missingReferenceImages.push(n)}
    }
    for(const n of wanted)if(!reviewReferences[n]&&!missingReferenceImages.includes(n))missingReferenceImages.push(n)
   }
   const reviewImagesMs=performance.now()-reviewStart;
   const omitted=report.results.filter(r=>['stage1_only_experiment','range_retry_reused_experiment'].includes(r.finalVerification?.mode));
   const performanceMetrics={nccBackend:backend,coarseBackend,acceptPolicy,acceptanceMs,reviewImagesMs,finalPolicy,initialPolicy,initialVerification:{shortenedSlots:report.results.filter(r=>r.initialVerification?.mode==='adaptive_top5_experiment').length,omittedInitialComparisons:report.results.reduce((n,r)=>n+(r.initialVerification?r.initialVerification.initialPool-r.initialVerification.shortPool:0),0),groupFallbacks:(report.groups??[]).filter(g=>g.initialExperiment?.fallback).map(g=>({element:g.element,reason:g.initialExperiment.fallback,attemptedSlots:g.initialExperiment.attemptedSlots}))},finalVerification:{omittedSlots:omitted.length,rangeRetryReusedSlots:omitted.filter(r=>r.finalVerification.mode==='range_retry_reused_experiment').length,omittedComparisons:omitted.reduce((n,r)=>n+r.finalVerification.omittedComparisons,0),fullOrHeldSlots:report.results.length-omitted.length},workerMs:performance.now()-started,releaseMs,wasmMs,rowMs,recognitionMs,exactCropReuse:{ms:dedupMs,duplicateSlots:dedup.reused,logicalBytesShared:dedup.bytes},precision:{...precisionStats},coarse:{...coarseStats},assets:{...assetSession.stats}};
   const result={id,type:'result',report:{...report,...(capture?{capture}:{}),performanceMetrics,reviewLabels,missingReferenceImages}};
   if(m.type==='run-screenshots'&&m.reviewImages===true){
    result.reviewImages=crops;result.reviewReferences=reviewReferences;
    self.postMessage(result,[...new Set([...crops.filter(Boolean),...Object.values(reviewReferences)].map(q=>q.buffer))]);
   }else self.postMessage(result);
  }else if(m.type==='run'){
   if(!current||m.revision!==current.gallery.revision||m.element!==current.gallery.element)throw Error('gallery not loaded or changed');
   if(!Array.isArray(m.crops)||m.crops.length!==m.count||!Number.isSafeInteger(m.count)||m.count<1||m.count>2000)throw Error('invalid crop count');
   const crops=m.crops.map(q=>q===null?null:new Uint8Array(q));
   NuvellRecognitionPrecision.beginBatch(current.cv);
   const report=await NuvellRecognitionOrdered.runRGB({...current,crops,onProgress:p=>self.postMessage({id,type:'progress',...p})});
   self.postMessage({id,type:'result',report});
  }else throw Error('unknown request');
 }catch(e){self.postMessage({id,type:'error',message:String(e.message||e)})}
 finally{NuvellRecognitionPrecision.endBatch();NuvellRecognitionCoarse.endBatch();busy=false}
};
