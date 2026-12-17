/* Opt-in tester only. No candidate or scale elimination. The FFT map
   is numerically approximate, so it is NOT the production scorer. */
(function(root){'use strict';
async function create(bytes,backend='fft-simd-experimental'){
 const {instance}=await WebAssembly.instantiate(bytes),e=instance.exports,mem=e.memory.buffer;
 if(mem.byteLength!==8388608)throw Error('unexpected FFT workspace');
 e.init();let refBuffer=null,refOffset=-1,owners=Array(16).fill(null),slots=new WeakMap(),next=0;
 const stats={backend,calls:0,accepted:0,opencvFallbacks:0,referencePrepares:0,templatePrepares:0,refMs:0,templateMs:0,matchMs:0,scanMs:0,workspaceBytes:mem.byteLength};
 function resetQuery(){owners.fill(null);slots=new WeakMap();next=0;refBuffer=null;refOffset=-1}
 function prepare(reference,canvas){
  if(refBuffer===reference.buffer&&refOffset===reference.byteOffset)return;
  const start=performance.now(),bytes=canvas.data;
  if(bytes.length!==104*104*3)throw Error('FFT needs packed reference');
  new Uint8Array(mem,e.ref_ptr(),bytes.length).set(bytes);e.prepare_ref();
  refBuffer=reference.buffer;refOffset=reference.byteOffset;stats.referencePrepares++;stats.refMs+=performance.now()-start
 }
 function peak(scaled){
  stats.calls++;
  let slot=slots.get(scaled);
  if(slot===undefined||owners[slot]!==scaled){
   const start=performance.now(),data=scaled.data;
   if(data.length!==scaled.cols*scaled.rows*3)throw Error('invalid FFT template');
   slot=next++%16;slots.set(scaled,slot);owners[slot]=scaled;
   new Uint8Array(mem,e.tpl_ptr(),data.length).set(data);
   if(e.prepare_tpl(slot,scaled.cols,scaled.rows)!==1)throw Error('FFT template rejected');
   stats.templatePrepares++;stats.templateMs+=performance.now()-start
  }
  const start=performance.now(),n=e.match(slot),width=105-scaled.cols,height=105-scaled.rows;
  stats.matchMs+=performance.now()-start;
  if(n!==width*height||n<1)throw Error('FFT output shape mismatch');
  const scan=performance.now(),a=new Float32Array(mem,e.out_ptr(),n);let best=-Infinity,second=-Infinity,idx=0;
  for(let i=0;i<n;i++){const x=a[i];if(!Number.isFinite(x))throw Error('nonfinite FFT result');if(x>best){second=best;best=x;idx=i}else if(x>second)second=x}
  stats.scanMs+=performance.now()-scan;
  // Near-tied peaks may move under float roundoff. Re-evaluate these with
  // the original OpenCV matcher. This is not a proof for arbitrary inputs.
  if(best-second<=.00005||Math.abs(best)>.9999){stats.opencvFallbacks++;return null}
  stats.accepted++;return {maxVal:best,maxLoc:{x:idx%width,y:Math.floor(idx/width)}}
 }
 return {prepare,peak,resetQuery,stats};
}
root.NuvellRecognitionFFT=Object.freeze({create});
})(globalThis);
