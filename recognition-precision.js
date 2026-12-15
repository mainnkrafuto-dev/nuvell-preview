/* Experimental OpenCV.js precision scorers. RGB inputs are normalized to
   the same 106x106 / 120x120 sizes as Python. No network or storage access. */
(function(root){'use strict';
const W=106,N=W*W,visible=[],held=[],retry=[],retryHeld=[],tiles=[];
for(let y=0;y<W;y++)for(let x=0;x<W;x++){
 const i=y*W+x;
 const v=x>=12&&x<96&&y>=8&&y<81&&!(x<32&&y<36)&&!(x>75&&y<26)&&!(x<32&&y>65);
 const h=!(x>=36&&x<81&&y>=30&&y<61);
 const r=x>=20&&x<91&&y>=12&&y<76&&!(x<34&&y<36)&&!(x>74&&y<27)&&!(x<34&&y>63);
 if(v){visible.push(i);if(h)held.push(i)}
 if(r){retry.push(i);if(h)retryHeld.push(i)}
}
for(const y of [10,28,46,64])for(const x of [12,30,48,66,84])tiles.push(visible.filter(i=>i%W>=x&&i%W<x+18&&Math.floor(i/W)>=y&&Math.floor(i/W)<y+18));
function corr(a,b,indices,valid,min){
 let n=0,s=0,t=0,ss=0,tt=0,st=0,d=0;
 for(const i of indices)if(valid[i]){
  for(let c=0;c<3;c++){const u=a[3*i+c],v=b[3*i+c];n++;s+=u;t+=v;ss+=u*u;tt+=v*v;st+=u*v;d+=(u-v)**2}
 }
 if(n<3*min)return null;
 return [(st-s*t/n)/(Math.sqrt(Math.max(0,ss-s*s/n)*Math.max(0,tt-t*t/n))+1e-6),Math.sqrt(d/n)];
}
function score(cv,query,reference,mode){
 if(!(query instanceof Uint8Array)||query.length!==106*106*3||!(reference instanceof Uint8Array)||reference.length!==120*120*3)throw Error('invalid precision dimensions');
 if(!['tile','verify','retry'].includes(mode))throw Error('invalid precision mode');
 const tile=mode==='tile',weak=mode==='retry',x0=tile?30:36,y0=tile?20:30,pw=tile?48:45,ph=tile?45:31;
 const step=mode==='verify'?.08:.04,end=tile?1.361:1.401,owned=[];
 const keep=m=>{owned.push(m);return m};
 try{
  const q=keep(cv.matFromArray(106,106,cv.CV_8UC3,query)),ref=keep(cv.matFromArray(120,120,cv.CV_8UC3,reference));
  const patch=keep(q.roi(new cv.Rect(x0,y0,pw,ph))),canvas=keep(ref.roi(new cv.Rect(8,8,104,104)));
  const scaled=keep(new cv.Mat()),match=keep(new cv.Mat()),hyp=[];
  for(let k=0;.82+k*step<end;k++){
   // NumPy arange uses the representable increment (start + step) - start.
   // Match it exactly: half-pixel ties otherwise change cv.resize dimensions.
   const scale=.82+k*((.82+step)-.82);
   cv.resize(patch,scaled,new cv.Size(0,0),scale,scale,cv.INTER_LINEAR);
   cv.matchTemplate(canvas,scaled,match,cv.TM_CCOEFF_NORMED);
   const m=cv.minMaxLoc(match);
   hyp.push([m.maxVal,m.maxLoc.x,m.maxLoc.y,scaled.cols,scaled.rows]);
  }
  hyp.sort((a,b)=>{for(let i=0;i<5;i++){if(a[i]!==b[i])return b[i]-a[i]}return 0});
  const mapX=keep(new cv.Mat(W,W,cv.CV_32FC1)),mapY=keep(new cv.Mat(W,W,cv.CV_32FC1)),aligned=keep(new cv.Mat());
  let best=-2;
  for(const [central,xx,yy,w,h] of hyp.slice(0,mode==='verify'?2:3)){
   const mx=mapX.data32F,my=mapY.data32F,valid=new Uint8Array(N);
   for(let i=0;i<N;i++){
    mx[i]=(i%W-x0+.5)*(w/pw)+xx+7.5;my[i]=(Math.floor(i/W)-y0+.5)*(h/ph)+yy+7.5;
    valid[i]=mx[i]>=13&&mx[i]<107&&my[i]>=13&&my[i]<107?1:0;
   }
   cv.remap(ref,aligned,mapX,mapY,cv.INTER_LINEAR,cv.BORDER_CONSTANT,new cv.Scalar(0,0,0,0));
   if(tile){
    const ts=[];
    for(const mask of tiles){const c=corr(query,aligned.data,mask,valid,130);if(c)ts.push(c[0]-.12*c[1]/75)}
    if(ts.length>=8){ts.sort((a,b)=>a-b);best=Math.max(best,.35*central+.65*ts.slice(2).reduce((s,v)=>s+v,0)/(ts.length-2))}
   }else{
    const hc=corr(query,aligned.data,weak?retryHeld:held,valid,weak?500:700);
    const fc=corr(query,aligned.data,weak?retry:visible,valid,1);
    if(hc&&fc)best=Math.max(best,.35*central+.45*hc[0]+.2*fc[0]-.12*fc[1]/75);
   }
  }
  if(!Number.isFinite(best))throw Error('nonfinite precision score');
  return best;
 }finally{for(let i=owned.length-1;i>=0;i--)owned[i].delete()}
}
root.NuvellRecognitionPrecision=Object.freeze({score});
})(globalThis);
