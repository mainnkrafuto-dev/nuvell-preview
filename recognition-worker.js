'use strict';
importScripts('recognition-coarse.js','recognition-precision.js','recognition-ordered.js','recognition-assets.js');
const base=new URL('recognition-browser/',self.location.href);
let current=null,busy=false,cvPromise=null;
async function opencv(){
 if(!cvPromise)cvPromise=(async()=>{
  self.Module={locateFile:name=>new URL(name,base).href};
  importScripts(new URL('opencv.js',base).href);
  const mod=self.cv;if(!mod)throw Error('OpenCV unavailable');
  if(mod instanceof Promise)return await mod;
  if(mod.Mat)return mod;
  await new Promise(resolve=>{mod.onRuntimeInitialized=resolve});return mod;
 })();
 return cvPromise;
}
self.onmessage=async({data:m})=>{
 const id=m?.id;
 if(busy){self.postMessage({id,type:'error',message:'recognition worker busy'});return}
 busy=true;
 try{
  if(m.type==='load'){
   current=null;const data=await NuvellRecognitionAssets.load(base,m.element,m.revision);const cv=await opencv();
   if(!cv.Mat)throw Error('OpenCV initialization failed');
   current={...data,cv};self.postMessage({id,type:'loaded',count:data.gallery.refs.length,revision:data.gallery.revision});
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
