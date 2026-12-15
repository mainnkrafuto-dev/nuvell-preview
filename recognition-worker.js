'use strict';
importScripts('recognition-coarse.js','recognition-precision.js','recognition-ordered.js','recognition-assets.js','recognition-badge.js','recognition-mixed.js','recognition-staged.js','recognition-rows.js');
const base=new URL('recognition-browser/',self.location.href);
let current=null,busy=false,cvPromise=null;
async function opencv(){
 if(!cvPromise)cvPromise=(async()=>{
  // Do not await an Emscripten module object directly: legacy builds can
  // expose a self-resolving thenable. Wrap the initialized module instead.
  let runtime=null;
  const options={locateFile:name=>new URL(name,base).href,onRuntimeInitialized(){runtime=self.cv?.Mat?self.cv:this}};
  self.Module=options;
  importScripts(new URL('opencv.js',base).href);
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
 })();
 return cvPromise;
}
self.onmessage=async({data:m})=>{
 const id=m?.id;
 if(busy){self.postMessage({id,type:'error',message:'recognition worker busy'});return}
 busy=true;
 try{
  if(m.type==='load'){
   current=null;self.postMessage({id,type:'progress',phase:'asset-load'});const data=await NuvellRecognitionAssets.load(base,m.element,m.revision);self.postMessage({id,type:'progress',phase:'wasm-init'});const {cv}=await opencv();
   if(!cv.Mat)throw Error('OpenCV initialization failed');
   current={...data,cv};self.postMessage({id,type:'loaded',count:data.gallery.refs.length,revision:data.gallery.revision});
  }else if(m.type==='run-mixed'||m.type==='run-screenshots'){
   // Experimental path: normalized, deduplicated physical slots only.
   // No public UI or automatic registration; performance is not yet qualified.
   if(!m.revision||!Number.isSafeInteger(m.count)||m.count<1||m.count>2000)throw Error('invalid mixed crop count');
   current=null;const {cv}=await opencv();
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
   const strategy=m.strategy??'attribute-first';
   if(!['attribute-first','exhaustive'].includes(strategy))throw Error('invalid mixed recognition strategy');
   const engine=strategy==='exhaustive'?NuvellRecognitionMixed:NuvellRecognitionStaged;
   const report=await engine.runRGB({crops,observations,revision:m.revision,cv,
    loadGroup:element=>NuvellRecognitionAssets.load(base,element,m.revision),
    onProgress:p=>self.postMessage({id,type:'progress',...p})});
   self.postMessage({id,type:'result',report:capture?{...report,capture}:report});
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
