'use strict';
importScripts('recognition-coarse.js','recognition-precision.js','recognition-ordered.js','recognition-assets.js','recognition-badge.js','recognition-mixed.js','recognition-staged.js','recognition-rows.js');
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
   current=null;self.postMessage({id,type:'progress',phase:'asset-load'});const release=await NuvellRecognitionAssets.release(m.revision,localBase);const releaseMs=performance.now()-started;const assetSession=NuvellRecognitionAssets.session(release.base,m.revision,release.manifest);self.postMessage({id,type:'progress',phase:'wasm-init'});const wasmStart=performance.now(),{cv}=await opencv(release),wasmMs=performance.now()-wasmStart,rowStart=performance.now();
   let crops,observations,capture=null;
   if(m.type==='run-screenshots'){
    self.postMessage({id,type:'progress',phase:'row-alignment'});
    const frames=m.images.map(im=>({width:im.width,height:im.height,rgb:new Uint8Array(im.rgb)}));
    const r=NuvellRecognitionRows.select(cv,frames,m.geometry,m.count,m.occlusions);
    ({crops,observations}=r);
    const {crops:discard,observations:discard2,...meta}=r;capture=meta;
   }else{
    if(!Array.isArray(m.crops)||m.crops.length!==m.count)throw Error('invalid mixed crop count');
    crops=m.crops.map(q=>q===null?null:new Uint8Array(q));
    observations=m.observations?.map(a=>a.map(q=>new Uint8Array(q)));
   }
   const rowMs=performance.now()-rowStart,recognitionStart=performance.now();
   const strategy=m.strategy??'attribute-first';
   if(!['attribute-first','exhaustive'].includes(strategy))throw Error('invalid mixed recognition strategy');
   const engine=strategy==='exhaustive'?NuvellRecognitionMixed:NuvellRecognitionStaged;
   let labels=null;
   const report=await engine.runRGB({crops,observations,revision:m.revision,cv,
    loadGroup:async element=>{const g=await assetSession.load(element);if(!labels)labels=new Map(g.rows.map(r=>[r.dexNo,{name:r.name,formation:r.formation,element:r.element}]));return g},
    onProgress:p=>self.postMessage({id,type:'progress',...p})});
   const recognitionMs=performance.now()-recognitionStart;
   // Return the selected source crops separately for local visual review.
   // They are never included in the JSON report or persisted.
   const ids=new Set(report.registrationReview.slots.flatMap(s=>[s.sourceDexNo,...s.targetCandidates]).filter(Number.isSafeInteger));
   const reviewLabels=Object.fromEntries([...ids].filter(n=>labels?.has(n)).map(n=>[n,labels.get(n)]));
   // Review images are public, verified catalog RGB; never copy them into report JSON.
   const reviewReferences={},missingReferenceImages=[];
   if(m.type==='run-screenshots'&&m.reviewImages===true){
    const pending=report.registrationReview.slots.filter(s=>s.decision!=='registration_preview'&&!(s.decision==='mapping_review'&&s.mappingDecision==='single_target_review'));
    const wanted=[...new Set(pending.flatMap(s=>[s.sourceDexNo,...s.targetCandidates]).filter(Number.isSafeInteger))];
    let done=0;self.postMessage({id,type:'progress',phase:'review-images',done,total:wanted.length,overall:.94});
    for(const e of ['火','水','木','光','闇']){
     const ns=wanted.filter(n=>labels?.get(n)?.element===e);if(!ns.length)continue;
     try{const g=await assetSession.load(e);
      for(const n of ns){try{const q=await g.getReference(n),thumb=new Uint8Array(64*64*3);
       for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=(Math.floor((y+.5)*120/64)*120+Math.floor((x+.5)*120/64))*3;thumb.set(q.subarray(i,i+3),(y*64+x)*3)}
       reviewReferences[n]=thumb
      }catch{missingReferenceImages.push(n)}finally{done++;self.postMessage({id,type:'progress',phase:'review-images',done,total:wanted.length,overall:.94+.05*done/Math.max(1,wanted.length)})}}
     }catch{for(const n of ns)if(!reviewReferences[n]&&!missingReferenceImages.includes(n))missingReferenceImages.push(n)}
    }
    for(const n of wanted)if(!reviewReferences[n]&&!missingReferenceImages.includes(n))missingReferenceImages.push(n)
   }
   const performanceMetrics={workerMs:performance.now()-started,releaseMs,wasmMs,rowMs,recognitionMs,assets:{...assetSession.stats}};
   const result={id,type:'result',report:{...report,...(capture?{capture}:{}),performanceMetrics,reviewLabels,missingReferenceImages}};
   if(m.type==='run-screenshots'&&m.reviewImages===true){
    result.reviewImages=crops;result.reviewReferences=reviewReferences;
    self.postMessage(result,[...new Set([...crops.filter(Boolean),...Object.values(reviewReferences)].map(q=>q.buffer))]);
   }else self.postMessage(result);
  }else if(m.type==='run'){
   if(!current||m.revision!==current.gallery.revision||m.element!==current.gallery.element)throw Error('gallery not loaded or changed');
   if(!Array.isArray(m.crops)||m.crops.length!==m.count||m.count<1||m.count>2000)throw Error('invalid crop count');
   const crops=m.crops.map(q=>q===null?null:new Uint8Array(q));
   const report=await NuvellRecognitionOrdered.runRGB({...current,crops,onProgress:p=>self.postMessage({id,type:'progress',...p})});
   self.postMessage({id,type:'result',report});
  }else throw Error('unknown request');
 }catch(e){self.postMessage({id,type:'error',message:String(e.message||e)})}
 finally{busy=false}
};
