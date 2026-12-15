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
// Catalog transparency is flattened. Infer only large, almost-white connected
// regions touching the inner frame perimeter; this is NOT a true alpha mask.
// Keep small/isolated white highlights, and never alter source RGB.
function backgroundMask(reference){
 if(!(reference instanceof Uint8Array)||reference.length!==120*120*3)return null;
 const size=120,n=size*size,white=new Uint8Array(n),seen=new Uint8Array(n),out=new Uint8Array(n),queue=new Int32Array(n);
 for(let i=0;i<n;i++){const a=reference[3*i],b=reference[3*i+1],c=reference[3*i+2],lo=Math.min(a,b,c),hi=Math.max(a,b,c);white[i]=lo>=245&&hi-lo<=8?1:0}
 let count=0;
 for(let i=0;i<n;i++){
  if(!white[i]||seen[i])continue;
  let read=0,write=1,core=0,touches=false;queue[0]=i;seen[i]=1;
  while(read<write){
   const k=queue[read++],x=k%size,y=Math.floor(k/size);
   if(x<=14||y<=14||x>=105||y>=105)touches=true;
   if(Math.min(reference[3*k],reference[3*k+1],reference[3*k+2])>=250)core++;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const nx=x+dx,ny=y+dy;if((!dx&&!dy)||nx<0||nx>=size||ny<0||ny>=size)continue;
    const j=ny*size+nx;if(white[j]&&!seen[j]){seen[j]=1;queue[write++]=j}
   }
  }
  if(write>=60&&core>=20&&touches){for(let j=0;j<write;j++)out[queue[j]]=1;count+=write}
 }
 return count>=60&&count<=n*.30?out:null;
}
function score(cv,query,reference,mode,background=null){
 if(!(query instanceof Uint8Array)||query.length!==106*106*3||!(reference instanceof Uint8Array)||reference.length!==120*120*3)throw Error('invalid precision dimensions');
 if(!['tile','verify','retry'].includes(mode))throw Error('invalid precision mode');
 const tile=mode==='tile',weak=mode==='retry',x0=tile?30:36,y0=tile?20:30,pw=tile?48:45,ph=tile?45:31;
 const step=mode==='verify'?.08:.04,end=tile?1.361:1.401,owned=[];
 const centralIndices=background?Array.from({length:pw*ph},(_,i)=>(y0+Math.floor(i/pw))*W+x0+i%pw):null;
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
  for(const [rawCentral,xx,yy,w,h] of hyp.slice(0,mode==='verify'?2:3)){
   let central=rawCentral;
   const mx=mapX.data32F,my=mapY.data32F,valid=new Uint8Array(N);
   for(let i=0;i<N;i++){
    mx[i]=(i%W-x0+.5)*(w/pw)+xx+7.5;my[i]=(Math.floor(i/W)-y0+.5)*(h/ph)+yy+7.5;
    valid[i]=mx[i]>=13&&mx[i]<107&&my[i]>=13&&my[i]<107?1:0;
   }
   cv.remap(ref,aligned,mapX,mapY,cv.INTER_LINEAR,cv.BORDER_CONSTANT,new cv.Scalar(0,0,0,0));
   if(background){
    let original=0,removed=0;
    for(const i of visible)if(valid[i]){original++;if(background[Math.round(my[i])*120+Math.round(mx[i])])removed++}
    if(removed<40||removed>original*.30)continue;
    for(let i=0;i<N;i++)if(valid[i]&&background[Math.round(my[i])*120+Math.round(mx[i])])valid[i]=0;
    const cp=corr(query,aligned.data,centralIndices,valid,Math.floor(pw*ph*.70));if(!cp)continue;
    central=cp[0];
   }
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
  return background&&best===-2?null:best;
 }finally{for(let i=owned.length-1;i>=0;i--)owned[i].delete()}
}
root.NuvellRecognitionPrecision=Object.freeze({score,backgroundMask,scoreBackground:(cv,q,r,mode,mask)=>mask?score(cv,q,r,mode,mask):null});
})(globalThis);
