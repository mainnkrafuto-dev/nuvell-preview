'use strict';
importScripts('recognition-coarse.js');
let gallery=null;
self.onmessage=async({data:m})=>{
 const id=m?.id;
 try{
  if(m.type==='load'){
   gallery=null;gallery=await NuvellRecognitionCoarse.verifiedGallery(m.manifest,m.element,m.rows,new Uint8Array(m.features));
   self.postMessage({id,type:'loaded',element:gallery.element,revision:gallery.revision,count:gallery.refs.length});
  }else if(m.type==='rank'){
   if(!gallery||m.element!==gallery.element||m.revision!==gallery.revision)throw Error('gallery not loaded or changed');
   const candidates=NuvellRecognitionCoarse.rankRGB(gallery,new Uint8Array(m.rgb),m.width,m.height,30);
   self.postMessage({id,type:'ranked',candidates,status:'coarse_only',autoRegister:false});
  }else throw Error('unknown request');
 }catch(e){self.postMessage({id,type:'error',message:String(e.message||e)})}
};
