// Offline comparison only. No production matcher replacement.
// Compile from source in the existing recognition CI, without fetching any
// new runtime dependency. A missing local compiler is reported explicitly.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{performance}=require('node:perf_hooks');
module.exports=async function shadow(cv,fixtures){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nuvell-ncc-')),wasm=path.join(dir,'ncc.wasm');
 const scalarMaps=[],modes=[['tile',30,20,48,45,.04,1.361],['verify',36,30,45,31,.08,1.401],['retry',36,30,45,31,.04,1.401]];
 try{for(const variant of ['scalar','simd']){
  const source=path.join(__dirname,'../tools/recognition-ncc-shadow.c');
  const args=['--target=wasm32','-O3','-ffp-contract=off',...(variant==='simd'?['-msimd128']:[]),'-nostdlib','-Wl,--no-entry','-Wl,--export-memory','-Wl,--initial-memory=8388608','-Wl,--max-memory=8388608','-ffreestanding','-fno-builtin','-o',wasm,source];
  const build=cp.spawnSync('clang',args,{encoding:'utf8'});
  if(build.error||build.status!==0){console.log('FFT shadow not executed:',variant,build.error?.message??build.stderr);continue}
  const {instance}=await WebAssembly.instantiate(fs.readFileSync(wasm)),e=instance.exports,mem=e.memory.buffer;e.init();
  const copy=(ptr,data)=>{new Uint8Array(mem,ptr,data.length).set(data);const read=new Uint8Array(mem,ptr,data.length);if(read.some((v,i)=>v!==data[i]))throw Error('shadow copy mismatch')};
  const packed=(rgb)=>{if(rgb.length!==43200)throw Error('invalid reference dimensions');const out=new Uint8Array(104*104*3);for(let y=0;y<104;y++)out.set(rgb.subarray(((y+8)*120+8)*3,((y+8)*120+112)*3),y*104*3);return out};
  // Independent exact-integer oracle for one translation. Means are
  // per channel, not a single mean over RGB.
  function direct(r,q,w,h,x,y){
   let num=0,rv=0,tv=0;const n=w*h;
   for(let c=0;c<3;c++){let a=0,b=0,aa=0,bb=0,ab=0;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){const u=r[((y+j)*104+x+i)*3+c],v=q[(j*w+i)*3+c];a+=u;b+=v;aa+=u*u;bb+=v*v;ab+=u*v}
    num+=ab-a*b/n;rv+=aa-a*a/n;tv+=bb-b*b/n;
   }
   return tv<1e-9?1:rv<1e-9?0:num/Math.sqrt(rv*tv);
  }
  const metrics={comparisons:0,maxMapError:0,maxPeakError:0,peakPositionAgreements:0,nearTies:0,refMs:0,templateMs:0,matchMs:0,opencvMs:0,workspaceBytes:mem.byteLength,nonfinite:0,directFftMaxError:0,directOpenCVMaxError:0,roiPackedMaxError:0,roiDataNoncontiguous:0,variant,scalarMapMaxError:0,scalarMapExact:0,byMode:Object.fromEntries(modes.map(([mode])=>[mode,{comparisons:0,peakAgreements:0,nearTies:0,maxMapError:0,refMs:0,templateMs:0,matchMs:0,opencvMs:0,topKExact:0,pairs:0}]))};
  for(const f of fixtures)for(const [mode,x,y,pw,ph,step,end] of modes){
   const ms=metrics.byMode[mode],q=cv.matFromArray(106,106,cv.CV_8UC3,Uint8Array.from(f.query)),patch=q.roi(new cv.Rect(x,y,pw,ph)),mats=[];
   try{
    for(let k=0;.82+k*step<end;k++){
     const scale=.82+k*((.82+step)-.82),m=new cv.Mat();mats.push(m);cv.resize(patch,m,new cv.Size(0,0),scale,scale,cv.INTER_LINEAR);
     const t=performance.now();if(m.data.length!==m.cols*m.rows*3)throw Error('shadow patch byte length');copy(e.tpl_ptr(),m.data);if(e.prepare_tpl(k,m.cols,m.rows)!==1)throw Error('shadow template rejected');const elapsed=performance.now()-t;metrics.templateMs+=elapsed;ms.templateMs+=elapsed;
    }
    for(const fref of f.references){
     const rgb=Uint8Array.from(fref.rgb),bytes=packed(rgb),full=cv.matFromArray(120,120,cv.CV_8UC3,rgb),roi=full.roi(new cv.Rect(8,8,104,104)),canvas=cv.matFromArray(104,104,cv.CV_8UC3,bytes),match=new cv.Mat(),original=new cv.Mat();
     const roiBytes=roi.data;if(roiBytes.length!==bytes.length||bytes.some((v,i)=>v!==roiBytes[i]))metrics.roiDataNoncontiguous++;
     try{
      let t=performance.now();const canvasBytes=canvas.data;if(canvasBytes.length!==bytes.length||bytes.some((v,i)=>v!==canvasBytes[i]))throw Error('packed Mat mismatch');copy(e.ref_ptr(),bytes);e.prepare_ref();const elapsed=performance.now()-t;metrics.refMs+=elapsed;ms.refMs+=elapsed;
      const fftHyp=[],cvHyp=[];
      for(let k=0;k<mats.length;k++){
       const m=mats[k];t=performance.now();const n=e.match(k);const actual=new Float32Array(mem,e.out_ptr(),n);const elapsed=performance.now()-t;metrics.matchMs+=elapsed;ms.matchMs+=elapsed;
       t=performance.now();cv.matchTemplate(canvas,m,match,cv.TM_CCOEFF_NORMED);const peak=cv.minMaxLoc(match);const cvElapsed=performance.now()-t;metrics.opencvMs+=cvElapsed;ms.opencvMs+=cvElapsed;
       const expected=Float32Array.from(match.data32F);if(n!==expected.length)throw Error('shadow map dimensions differ');
       if(variant==='scalar')scalarMaps.push(Float32Array.from(actual));
       else if(scalarMaps.length){const base=scalarMaps[metrics.comparisons];if(!base||base.length!==n)throw Error('scalar SIMD dimensions differ');let diff=0;for(let i=0;i<n;i++)diff=Math.max(diff,Math.abs(base[i]-actual[i]));metrics.scalarMapMaxError=Math.max(metrics.scalarMapMaxError,diff);if(diff===0)metrics.scalarMapExact++}
       cv.matchTemplate(roi,m,original,cv.TM_CCOEFF_NORMED);const originalMap=original.data32F;if(originalMap.length!==n)throw Error('ROI dimensions differ');
       for(let i=0;i<n;i++)metrics.roiPackedMaxError=Math.max(metrics.roiPackedMaxError,Math.abs(expected[i]-originalMap[i]));
       for(const [x,y] of [[0,0],[Math.floor(match.cols/2),Math.floor(match.rows/2)],[match.cols-1,match.rows-1],[peak.maxLoc.x,peak.maxLoc.y]]){const idx=y*match.cols+x,v=direct(bytes,m.data,m.cols,m.rows,x,y);metrics.directFftMaxError=Math.max(metrics.directFftMaxError,Math.abs(actual[idx]-v));metrics.directOpenCVMaxError=Math.max(metrics.directOpenCVMaxError,Math.abs(expected[idx]-v))}
       let best=-Infinity,idx=0,err=0;
       for(let i=0;i<n;i++){const x=actual[i];if(!Number.isFinite(x)){metrics.nonfinite++;continue}err=Math.max(err,Math.abs(x-expected[i]));if(x>best){best=x;idx=i}}
       const correct=peak.maxLoc.y*match.cols+peak.maxLoc.x;metrics.comparisons++;metrics.maxMapError=Math.max(metrics.maxMapError,err);metrics.maxPeakError=Math.max(metrics.maxPeakError,Math.abs(best-peak.maxVal));
       ms.comparisons++;ms.maxMapError=Math.max(ms.maxMapError,err);
       if(idx===correct){metrics.peakPositionAgreements++;ms.peakAgreements++}else if(Math.abs(expected[idx]-peak.maxVal)<=.00001){metrics.nearTies++;ms.nearTies++}
       fftHyp.push([best,idx%match.cols,Math.floor(idx/match.cols),m.cols,m.rows]);cvHyp.push([peak.maxVal,peak.maxLoc.x,peak.maxLoc.y,m.cols,m.rows]);
      }
      const sort=(a,b)=>{for(let i=0;i<5;i++)if(a[i]!==b[i])return b[i]-a[i];return 0},k=mode==='verify'?2:3;
      const first=fftHyp.sort(sort).slice(0,k).map(a=>a.slice(1)),second=cvHyp.sort(sort).slice(0,k).map(a=>a.slice(1));
      ms.pairs++;if(JSON.stringify(first)===JSON.stringify(second))ms.topKExact++;
     }finally{original.delete();match.delete();canvas.delete();roi.delete();full.delete()}
    }
   }finally{for(const m of mats)m.delete();patch.delete();q.delete()}
  }
  // Shadow comparison is diagnostic. Mismatch is a blocker to adoption,
  // not permission to silently accept altered production scores.
  console.log('FFT alignment shadow:',JSON.stringify(metrics));
  if(metrics.nonfinite)throw Error('nonfinite shadow scores');
 }}finally{fs.rmSync(dir,{recursive:true,force:true})}
};
