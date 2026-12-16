// Offline comparison only. No production matcher replacement.
// Compile from source in the existing recognition CI, without fetching any
// new runtime dependency. A missing local compiler is reported explicitly.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{performance}=require('node:perf_hooks');
module.exports=async function shadow(cv,fixtures){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nuvell-ncc-')),wasm=path.join(dir,'ncc.wasm');
 try{
  const source=path.join(__dirname,'../tools/recognition-ncc-shadow.c');
  const args=['--target=wasm32','-O3','-nostdlib','-Wl,--no-entry','-Wl,--export-memory','-Wl,--initial-memory=8388608','-Wl,--max-memory=8388608','-ffreestanding','-fno-builtin','-o',wasm,source];
  const build=cp.spawnSync('clang',args,{encoding:'utf8'});
  if(build.error||build.status!==0){console.log('FFT shadow not executed:',build.error?.message??build.stderr);return}
  const {instance}=await WebAssembly.instantiate(fs.readFileSync(wasm)),e=instance.exports,mem=e.memory.buffer;e.init();
  const copy=(ptr,data)=>new Uint8Array(mem,ptr,data.length).set(data);
  const metrics={comparisons:0,maxMapError:0,maxPeakError:0,peakPositionAgreements:0,nearTies:0,refMs:0,templateMs:0,matchMs:0,opencvMs:0,workspaceBytes:mem.byteLength,nonfinite:0};
  for(const f of fixtures){
   const q=cv.matFromArray(106,106,cv.CV_8UC3,Uint8Array.from(f.query)),patch=q.roi(new cv.Rect(30,20,48,45)),mats=[];
   try{
    for(let k=0;.82+k*.04<1.361;k++){
     const scale=.82+k*((.82+.04)-.82),m=new cv.Mat();mats.push(m);cv.resize(patch,m,new cv.Size(0,0),scale,scale,cv.INTER_LINEAR);
     const t=performance.now();copy(e.tpl_ptr(),m.data);if(e.prepare_tpl(k,m.cols,m.rows)!==1)throw Error('shadow template rejected');metrics.templateMs+=performance.now()-t;
    }
    for(const fref of f.references){
     const full=cv.matFromArray(120,120,cv.CV_8UC3,Uint8Array.from(fref.rgb)),roi=full.roi(new cv.Rect(8,8,104,104)),canvas=roi.clone(),match=new cv.Mat();
     try{
      let t=performance.now();copy(e.ref_ptr(),canvas.data);e.prepare_ref();metrics.refMs+=performance.now()-t;
      for(let k=0;k<mats.length;k++){
       const m=mats[k];t=performance.now();const n=e.match(k);const actual=new Float32Array(mem,e.out_ptr(),n);metrics.matchMs+=performance.now()-t;
       t=performance.now();cv.matchTemplate(canvas,m,match,cv.TM_CCOEFF_NORMED);const peak=cv.minMaxLoc(match);metrics.opencvMs+=performance.now()-t;
       const expected=match.data32F;if(n!==expected.length)throw Error('shadow map dimensions differ');
       let best=-Infinity,idx=0,err=0;
       for(let i=0;i<n;i++){const x=actual[i];if(!Number.isFinite(x)){metrics.nonfinite++;continue}err=Math.max(err,Math.abs(x-expected[i]));if(x>best){best=x;idx=i}}
       const correct=peak.maxLoc.y*match.cols+peak.maxLoc.x;metrics.comparisons++;metrics.maxMapError=Math.max(metrics.maxMapError,err);metrics.maxPeakError=Math.max(metrics.maxPeakError,Math.abs(best-peak.maxVal));
       if(idx===correct)metrics.peakPositionAgreements++;else if(Math.abs(expected[idx]-peak.maxVal)<=.00001)metrics.nearTies++;
      }
     }finally{match.delete();canvas.delete();roi.delete();full.delete()}
    }
   }finally{for(const m of mats)m.delete();patch.delete();q.delete()}
  }
  // Shadow comparison is diagnostic. Mismatch is a blocker to adoption,
  // not permission to silently accept altered production scores.
  console.log('FFT alignment shadow:',JSON.stringify(metrics));
  if(metrics.nonfinite)throw Error('nonfinite shadow scores');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
};
