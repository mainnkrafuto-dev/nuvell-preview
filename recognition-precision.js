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
const heldFlags=new Uint8Array(N);for(const i of held)heldFlags[i]=1;
const retryHeldFlags=new Uint8Array(N);for(const i of retryHeld)retryHeldFlags[i]=1;
function correlationFromSums(n,s,t,ss,tt,st,min){
 if(n<3*min)return null;
 const d=ss+tt-2*st;
 return [(st-s*t/n)/(Math.sqrt(Math.max(0,ss-s*s/n)*Math.max(0,tt-t*t/n))+1e-6),Math.sqrt(d/n)];
}
// The held region is a subset of the full region. Both use exact integer
// sums; accumulate shared RGB terms once without changing any score.
function corrPair(a,b,indices,flags,valid,minHeld){
 let n=0,s=0,t=0,ss=0,tt=0,st=0,hn=0,hs=0,ht=0,hss=0,htt=0,hst=0;
 for(const i of indices)if(valid[i]){
  const j=3*i,u=a[j],v=a[j+1],w=a[j+2],x=b[j],y=b[j+1],z=b[j+2];
  const ap=u+v+w,bp=x+y+z,as=u*u+v*v+w*w,bs=x*x+y*y+z*z,ab=u*x+v*y+w*z;
  n+=3;s+=ap;t+=bp;ss+=as;tt+=bs;st+=ab;
  if(flags[i]){hn+=3;hs+=ap;ht+=bp;hss+=as;htt+=bs;hst+=ab}
 }
 return [correlationFromSums(hn,hs,ht,hss,htt,hst,minHeld),correlationFromSums(n,s,t,ss,tt,st,1)]
}
function corr(a,b,indices,valid,min){
 let n=0,s=0,t=0,ss=0,tt=0,st=0;
 for(const i of indices)if(valid[i]){
  const j=3*i,u=a[j],v=a[j+1],w=a[j+2],x=b[j],y=b[j+1],z=b[j+2];
  n+=3;s+=u+v+w;t+=x+y+z;
  ss+=u*u+v*v+w*w;tt+=x*x+y*y+z*z;st+=u*x+v*y+w*z;
 }
 if(n<3*min)return null;
 // RGB sums are exact integers far below 2^53. Squared distance is
 // algebraically identical, avoiding three extra squares per pixel.
 const d=ss+tt-2*st;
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
// Include just one surrounding source pixel to account for the
// interpolation fringe of an already qualified white region. This is
// not additional background detection; the original coverage caps apply.
const expandedMasks=new WeakMap();
function expandMask(mask){
 if(expandedMasks.has(mask))return expandedMasks.get(mask);
 const out=mask.slice();let count=0;
 for(let y=0;y<120;y++)for(let x=0;x<120;x++)if(mask[y*120+x]){
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy;if(nx>=0&&nx<120&&ny>=0&&ny<120)out[ny*120+nx]=1}
 }
 for(const v of out)count+=v;
 const result=count<=120*120*.30?out:null;expandedMasks.set(mask,result);return result;
}
// Only the worker's immutable, serial batch enables this cache. It holds
// scaled patches for ONE query, and weakly keyed alignment results for its
// already decoded reference blocks. No extra full gallery is retained.
let batch=null;
function clearQuery(){
 if(!batch)return;
 for(const mats of batch.patches.values())for(const m of mats)m.delete();
 batch.patches.clear();batch.crossMode.clear();batch.fft?.resetQuery();batch.query=null;batch.hypotheses=null;batch.retained=null;
}
function beginBatch(cv,duplicates=null,fft=null){
 endBatch();
 batch={cv,fft,query:null,patches:new Map(),crossMode:new Map(),hypotheses:null,queryAlignments:new WeakMap(),queryGeneration:0,alignmentEntries:0,alignmentBytes:0,retained:null,scratch:null,duplicates,scoreCache:new WeakMap(),stats:{patchBuilds:0,patchHits:0,alignmentBuilds:0,alignmentHits:0,crossQueryAlignmentHits:0,alignmentCacheEntries:0,alignmentCacheBytes:0,alignmentCacheRejected:0,skippedRemaps:0,scratchBuilds:0,scratchHits:0,packedReferenceCopies:0,packedCanvasCopies:0,scoreCacheHits:0,scoreCacheEntries:0,patchMs:0,alignmentMs:0,templateCalls:0,templateReusedAcrossModes:0,patchByteMatches:0,remapCalls:0,remapMs:0,scoreMs:0,modes:{tile:{calls:0,ms:0},verify:{calls:0,ms:0},retry:{calls:0,ms:0}},backgroundCalls:0,backgroundMs:0,fine:{calls:0,ms:0,templateCalls:0,transforms:0},tileStrongAlignment:{count:0,scaleX:{},scaleY:{},offsetX:{},offsetY:{}},preferredBand:Object.fromEntries(['tile','verify','retry'].map(mode=>[mode,{comparisons:0,strong:0,strongWinnerInBand:0,fullTopKInBand:0,strongTopKInBand:0,winnerScale:{},strongWinnerScale:{}}]))}};
 batch.stats.finalPoolAudit={slots:0,full:0,policies:{5:{compared:0,winnerChanges:0,decisionChanges:0,runnerUpChanges:0},10:{compared:0,winnerChanges:0,decisionChanges:0,runnerUpChanges:0},15:{compared:0,winnerChanges:0,decisionChanges:0,runnerUpChanges:0}}};
 if(fft)batch.stats.fft=fft.stats;
 return batch.stats
}
function endBatch(){if(batch){const old=batch;try{clearQuery()}finally{try{for(const m of old.scratch?.mats??[])m.delete()}finally{batch=null}}}}
function scratch(cv,keep,active){
 if(active&&batch.scratch){batch.stats.scratchHits++;return batch.scratch}
 const mats=[],make=(...args)=>{const m=active?new cv.Mat(...args):keep(new cv.Mat(...args));if(active)mats.push(m);return m};
 try{const s={mats,mapX:make(W,W,cv.CV_32FC1),mapY:make(W,W,cv.CV_32FC1),aligned:make(),reference:active?make(120,120,cv.CV_8UC3):null,canvas:active?make(104,104,cv.CV_8UC3):null,match:active?make():null,baseValid:new Uint8Array(N),xs:new Float32Array(W),ys:new Float32Array(W),xValid:new Uint8Array(W)};if(active){batch.scratch=s;batch.stats.scratchBuilds++}return s}catch(e){for(const m of mats)m.delete();throw e}
}
function recordAlignment(stats,h,pw,ph,x0,y0){const [,x,y,w,height]=h,a=stats.tileStrongAlignment;const bin=(o,v)=>{const k=String(Math.round(v*100)/100);o[k]=(o[k]??0)+1};a.count++;bin(a.scaleX,w/pw);bin(a.scaleY,height/ph);bin(a.offsetX,(x+8-x0*w/pw)/120);bin(a.offsetY,(y+8-y0*height/ph)/120)}
// Verify/retry have the same source rectangle, but different scale grids.
// Identical dimensions alone do NOT establish identical interpolation.
// Check the complete resized RGB bytes once per query before sharing NCC.
function equalPatch(a,b){
 if(a.rows!==b.rows||a.cols!==b.cols)return false;
 const x=a.data,y=b.data;if(x.length!==y.length)return false;
 for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;return true
}
function crossModeIndices(mode,mats){
 if(mode==='tile')return null;
 if(batch.crossMode.has(mode))return batch.crossMode.get(mode);
 const other=mode==='verify'?'retry':'verify',prior=batch.patches.get(other);
 if(!prior)return null;
 const indices=mats.map(a=>prior.findIndex(b=>equalPatch(a,b)));
 batch.crossMode.set(mode,indices);batch.stats.patchByteMatches+=indices.filter(i=>i>=0).length;
 return indices
}
function recordBand(stats,mode,hyp,bestHyp,best,pw,ph){
 const s=stats.preferredBand[mode],inBand=h=>h&&h[3]/pw>=1.045&&h[3]/pw<=1.235&&h[4]/ph>=1.045&&h[4]/ph<=1.235;
 const topK=hyp.slice(0,mode==='verify'?2:3).every(inBand),strong=best>=.85;
 s.comparisons++;if(topK)s.fullTopKInBand++;
 if(strong){s.strong++;if(topK)s.strongTopKInBand++;if(inBand(bestHyp))s.strongWinnerInBand++}
 if(bestHyp){const k=(bestHyp[3]/pw).toFixed(2)+':'+(bestHyp[4]/ph).toFixed(2);s.winnerScale[k]=(s.winnerScale[k]??0)+1;if(strong)s.strongWinnerScale[k]=(s.strongWinnerScale[k]??0)+1}
}
function patchesFor(cv,query,mode,x0,y0,pw,ph,step,end){
 const active=batch?.cv===cv;
 if(active&&batch.query!==query){clearQuery();batch.query=query;batch.queryGeneration++;let entry=batch.queryAlignments.get(query);if(!entry){entry=new WeakMap();batch.queryAlignments.set(query,entry)}batch.retained=entry;batch.hypotheses=new WeakMap()}
 if(active&&batch.patches.has(mode)){batch.stats.patchHits++;return batch.patches.get(mode)}
 const q=cv.matFromArray(106,106,cv.CV_8UC3,query),mats=[];let patch=null;
 try{
  patch=q.roi(new cv.Rect(x0,y0,pw,ph));
  for(let k=0;.82+k*step<end;k++){
   const scale=.82+k*((.82+step)-.82),scaled=new cv.Mat();mats.push(scaled);
   cv.resize(patch,scaled,new cv.Size(0,0),scale,scale,cv.INTER_LINEAR)
  }
  if(active){batch.patches.set(mode,mats);batch.stats.patchBuilds++}
  return mats
 }catch(e){for(const m of mats)m.delete();throw e}
 finally{patch?.delete();q.delete()}
}
const ALIGNMENT_BUDGET=8*1024*1024,ALIGNMENT_LIMIT=16384;
const orderHyp=(a,b)=>{for(let i=0;i<5;i++){if(a[i]!==b[i])return b[i]-a[i]}return 0};
function retainAlignment(buffer,key,byScale){
 // Float64 preserves every original numeric field. The packed payload
 // plus an explicit entry cap avoids unbounded object overhead.
 const bytes=byScale.length*5*8;
 if(batch.alignmentBytes+bytes>ALIGNMENT_BUDGET||batch.alignmentEntries>=ALIGNMENT_LIMIT){batch.stats.alignmentCacheRejected++;return}
 let map=batch.retained.get(buffer);if(!map){map=new Map();batch.retained.set(buffer,map)}
 if(map.has(key))return;
 const packed=Float64Array.from(byScale.flat());map.set(key,packed);
 batch.alignmentBytes+=bytes;batch.alignmentEntries++;batch.stats.alignmentCacheBytes=batch.alignmentBytes;batch.stats.alignmentCacheEntries=batch.alignmentEntries
}
function recallAlignment(buffer,key){
 const packed=batch.retained.get(buffer)?.get(key);if(!packed)return null;
 const byScale=[];for(let i=0;i<packed.length;i+=5)byScale.push(Array.from(packed.subarray(i,i+5)));
 return {byScale,sorted:byScale.slice().sort(orderHyp),generation:batch.queryGeneration}
}
function score(cv,query,reference,mode,background=null){
 if(!(query instanceof Uint8Array)||query.length!==106*106*3||!(reference instanceof Uint8Array)||reference.length!==120*120*3)throw Error('invalid precision dimensions');
 if(!['tile','verify','retry'].includes(mode))throw Error('invalid precision mode');
 // Only exact duplicate queries and immutable batch reference buffers.
 const reusable=!background&&batch?.cv===cv&&batch.duplicates?.has(query);let cache=null,scoreKey=null;
 if(reusable){let refs=batch.scoreCache.get(query);cache=refs?.get(reference.buffer);scoreKey=reference.byteOffset+':'+mode;if(cache?.has(scoreKey)){batch.stats.scoreCacheHits++;return cache.get(scoreKey)}if(batch.stats.scoreCacheEntries<32768&&!cache){if(!refs){refs=new WeakMap();batch.scoreCache.set(query,refs)}cache=new Map();refs.set(reference.buffer,cache)}}
 const tile=mode==='tile',weak=mode==='retry',x0=tile?30:36,y0=tile?20:30,pw=tile?48:45,ph=tile?45:31;
 const step=mode==='verify'?.08:.04,end=tile?1.361:1.401,owned=[];
 const centralIndices=background?Array.from({length:pw*ph},(_,i)=>(y0+Math.floor(i/pw))*W+x0+i%pw):null;
 const keep=m=>{owned.push(m);return m};
 const active=batch?.cv===cv,stats=active?batch.stats:null,start=stats?performance.now():0;let bestHyp=null,operation='patches';
 if(stats){stats.modes[mode].calls++;if(background)stats.backgroundCalls++}
 try{
  const patchStart=stats?performance.now():0,mats=patchesFor(cv,query,mode,x0,y0,pw,ph,step,end);if(stats)stats.patchMs+=performance.now()-patchStart;
  if(!active)owned.push(...mats);
  operation='reference';const workspace=scratch(cv,keep,active),ref=active?workspace.reference:keep(cv.matFromArray(120,120,cv.CV_8UC3,reference));
  if(active){const bytes=ref.data;if(bytes.length!==43200)throw Error('invalid reference workspace');bytes.set(reference);stats.packedReferenceCopies++}
  let byOffset=null,hyp=null;
  const key=reference.byteOffset+':'+mode;
  if(active){
   byOffset=batch.hypotheses.get(reference.buffer);
   if(!byOffset){byOffset=new Map();batch.hypotheses.set(reference.buffer,byOffset)}
   let entry=byOffset.get(key);if(!entry){entry=recallAlignment(reference.buffer,key);if(entry){byOffset.set(key,entry);batch.stats.crossQueryAlignmentHits++}}
   hyp=entry?.sorted;
  }
  if(hyp){batch.stats.alignmentHits++}
  else{
   operation='alignment';const alignStart=stats?performance.now():0,canvas=active?workspace.canvas:keep(ref.roi(new cv.Rect(8,8,104,104))),match=active?workspace.match:keep(new cv.Mat()),byScale=[];
   if(active){const bytes=canvas.data;if(bytes.length!==104*104*3)throw Error('invalid canvas workspace');for(let y=0;y<104;y++)bytes.set(reference.subarray(((y+8)*120+8)*3,((y+8)*120+112)*3),y*312);stats.packedCanvasCopies++}
   if(active&&batch.fft)batch.fft.prepare(reference,canvas);
   const other=mode==='verify'?'retry':'verify',otherKey=reference.byteOffset+':'+other,previous=active&&mode!=='tile'?(byOffset.get(otherKey)??recallAlignment(reference.buffer,otherKey)):null;
   const indices=previous?crossModeIndices(mode,mats):null;
   for(let i=0;i<mats.length;i++){
    const scaled=mats[i],j=indices?.[i]??-1;
    if(j>=0&&previous.byScale[j]){byScale.push(previous.byScale[j]);stats.templateReusedAcrossModes++;continue}
    if(active&&batch.fft){const peak=batch.fft.peak(scaled);if(peak){byScale.push([peak.maxVal,peak.maxLoc.x,peak.maxLoc.y,scaled.cols,scaled.rows]);if(stats)stats.templateCalls++;continue}}
    operation='matchTemplate:'+i;cv.matchTemplate(canvas,scaled,match,cv.TM_CCOEFF_NORMED);
    operation='minMaxLoc:'+i;const m=cv.minMaxLoc(match);
    byScale.push([m.maxVal,m.maxLoc.x,m.maxLoc.y,scaled.cols,scaled.rows]);if(stats)stats.templateCalls++;
   }
   hyp=byScale.slice().sort(orderHyp);
   if(active){byOffset.set(key,{sorted:hyp,byScale,generation:batch.queryGeneration});retainAlignment(reference.buffer,key,byScale);stats.alignmentBuilds++;stats.alignmentMs+=performance.now()-alignStart}
  }
  const {mapX,mapY,aligned,baseValid,xs,ys,xValid}=workspace;
  let best=-2;
  for(const hypothesis of hyp.slice(0,mode==='verify'?2:3)){
   const [rawCentral,xx,yy,w,h]=hypothesis;
   // Correlations cannot exceed one and distance penalties cannot be
   // negative. This exact bound does not apply after background masking.
   if(!background&&.35*rawCentral+.65+1e-9<best){if(active)batch.stats.skippedRemaps++;continue}
   operation='remap-grid';const mx=mapX.data32F,my=mapY.data32F;if(mx.length!==N||my.length!==N)throw Error('invalid remap workspace');baseValid.fill(0);
   // The map is separable. Preserve Float32 rounding and the original
   // arithmetic order while calculating only 106 values per axis.
   for(let x=0;x<W;x++){xs[x]=(x-x0+.5)*(w/pw)+xx+7.5;xValid[x]=xs[x]>=13&&xs[x]<107?1:0}
   for(let y=0;y<W;y++)ys[y]=(y-y0+.5)*(h/ph)+yy+7.5;
   for(let y=0;y<W;y++){const start=y*W;mx.set(xs,start);my.fill(ys[y],start,start+W);if(ys[y]>=13&&ys[y]<107)baseValid.set(xValid,start)}
   operation='remap';const remapStart=stats?performance.now():0;cv.remap(ref,aligned,mapX,mapY,cv.INTER_LINEAR,cv.BORDER_CONSTANT,new cv.Scalar(0,0,0,0));if(stats){stats.remapCalls++;stats.remapMs+=performance.now()-remapStart}
   operation='correlation';const pixels=aligned.data,maskX=background?mapX.data32F:null,maskY=background?mapY.data32F:null;if(pixels.length!==N*3)throw Error('invalid remapped RGB');
   for(const mask of background||[null]){
   let central=rawCentral;const valid=mask?baseValid.slice():baseValid;
   if(mask){
    let original=0,removed=0;
    for(const i of visible)if(valid[i]){original++;if(mask[Math.round(maskY[i])*120+Math.round(maskX[i])])removed++}
    if(removed<40||removed>original*.30)continue;
    for(let i=0;i<N;i++)if(valid[i]&&mask[Math.round(maskY[i])*120+Math.round(maskX[i])])valid[i]=0;
    const cp=corr(query,pixels,centralIndices,valid,Math.floor(pw*ph*.70));if(!cp)continue;
    central=cp[0];
   }
   if(tile){
    const ts=[];
    for(const mask of tiles){const c=corr(query,pixels,mask,valid,130);if(c)ts.push(c[0]-.12*c[1]/75)}
    if(ts.length>=8){ts.sort((a,b)=>a-b);const v=.35*central+.65*ts.slice(2).reduce((s,v)=>s+v,0)/(ts.length-2);if(v>best)bestHyp=hypothesis;best=Math.max(best,v)}
   }else{
    const [hc,fc]=corrPair(query,pixels,weak?retry:visible,weak?retryHeldFlags:heldFlags,valid,weak?500:700);
    if(hc&&fc){const v=.35*central+.45*hc[0]+.2*fc[0]-.12*fc[1]/75;if(v>best)bestHyp=hypothesis;best=Math.max(best,v)}
   }
   }
  }
  if(!Number.isFinite(best))throw Error('nonfinite precision score');
  if(stats&&!background){recordBand(stats,mode,hyp,bestHyp,best,pw,ph);if(tile&&best>=.85&&bestHyp)recordAlignment(stats,bestHyp,pw,ph,x0,y0)}
  if(cache&&stats.scoreCacheEntries<32768){cache.set(scoreKey,best);stats.scoreCacheEntries++}
  return background&&best===-2?null:best;
 }catch(e){throw Error('precision '+mode+' '+operation+': '+String(e?.message??e),{cause:e})}finally{for(let i=owned.length-1;i>=0;i--)owned[i].delete();if(stats){const elapsed=performance.now()-start;stats.scoreMs+=elapsed;stats.modes[mode].ms+=elapsed;if(background)stats.backgroundMs+=elapsed}}
}
// Fine recovery only: fit the central patch at two original retry
// peaks, then score the independent held region at the selected geometry.
// Same candidate set and absolute/margin gates are enforced by ordered.js.
function fineScore(cv,q,reference){
 if(!(q instanceof Uint8Array)||q.length!==N*3||!(reference instanceof Uint8Array)||reference.length!==43200)throw Error('invalid fine precision dimensions');
 const owned=[],keep=m=>(owned.push(m),m),stats=batch?.cv===cv?batch.stats:null,started=stats?performance.now():0;
 if(stats)stats.fine.calls++;
 try{
  const ref=keep(cv.matFromArray(120,120,cv.CV_8UC3,reference)),canvas=keep(ref.roi(new cv.Rect(8,8,104,104))),query=keep(cv.matFromArray(106,106,cv.CV_8UC3,q)),patch=keep(query.roi(new cv.Rect(36,30,45,31))),scaled=keep(new cv.Mat()),match=keep(new cv.Mat());
  const hyp=[];for(let k=0;.82+k*.04<1.401;k++){
   const scale=.82+k*((.82+.04)-.82);
   cv.resize(patch,scaled,new cv.Size(0,0),scale,scale,cv.INTER_LINEAR);
   cv.matchTemplate(canvas,scaled,match,cv.TM_CCOEFF_NORMED);const m=cv.minMaxLoc(match);
   hyp.push([m.maxVal,m.maxLoc.x,m.maxLoc.y,scaled.cols,scaled.rows]);if(stats)stats.fine.templateCalls++;
  }
  const px=keep(new cv.Mat(31,45,cv.CV_32FC1)),py=keep(new cv.Mat(31,45,cv.CV_32FC1)),small=keep(new cv.Mat()),mx=keep(new cv.Mat(W,W,cv.CV_32FC1)),my=keep(new cv.Mat(W,W,cv.CV_32FC1)),aligned=keep(new cv.Mat()),valid=new Uint8Array(N),border=new cv.Scalar(0,0,0,0);
  const qpatch=new Uint8Array(31*45*3);
  for(let y=0;y<31;y++)qpatch.set(q.subarray(((y+30)*W+36)*3,((y+30)*W+81)*3),y*135);
  const n=31*45,sa=[0,0,0],aa=[0,0,0];
  for(let j=0;j<qpatch.length;j++){const k=j%3,v=qpatch[j];sa[k]+=v;aa[k]+=v*v}
  const av=aa.reduce((sum,v,k)=>sum+v-sa[k]*sa[k]/n,0);
  function central(rgb){
   const sb=[0,0,0],bb=[0,0,0],ab=[0,0,0];
   for(let j=0;j<rgb.length;j++){const k=j%3,v=rgb[j];sb[k]+=v;bb[k]+=v*v;ab[k]+=v*qpatch[j]}
   let bv=0,num=0;for(let k=0;k<3;k++){bv+=bb[k]-sb[k]*sb[k]/n;num+=ab[k]-sa[k]*sb[k]/n}
   const den=Math.sqrt(Math.max(0,av)*Math.max(0,bv));return den>1e-9?num/den:0
  }
  let best=-2;
  for(const [,xx,yy,w,h] of hyp.sort(orderHyp).slice(0,2)){
   const sx=w/45,sy=h/31,bx=xx+7.5+(.5-36)*sx,by=yy+7.5+(.5-30)*sy;let winner=null;
   for(const dx of [-.5,0,.5])for(const dy of [-.5,0,.5])for(const ax of [-.02,0,.02])for(const ay of [-.02,0,.02]){
    const nx=sx+ax,ny=sy+ay,ox=bx+dx-58*ax,oy=by+dy-45*ay;
    if(nx<.80||nx>1.42||ny<.80||ny>1.42||36*nx+ox<8||80*nx+ox>=112||30*ny+oy<8||60*ny+oy>=112)continue;
    const xmap=px.data32F,ymap=py.data32F;for(let y=0;y<31;y++)for(let x=0;x<45;x++){const k=y*45+x;xmap[k]=(x+36)*nx+ox;ymap[k]=(y+30)*ny+oy}
    cv.remap(ref,small,px,py,cv.INTER_LINEAR,cv.BORDER_CONSTANT,border);
    const v=central(small.data);if(stats)stats.fine.transforms++;
    if(!winner||v>winner[0])winner=[v,nx,ny,ox,oy]
   }
   if(!winner)continue;
   const [v,nx,ny,ox,oy]=winner,xmap=mx.data32F,ymap=my.data32F;
   for(let y=0;y<W;y++)for(let x=0;x<W;x++){const k=y*W+x;xmap[k]=x*nx+ox;ymap[k]=y*ny+oy;valid[k]=xmap[k]>=13&&xmap[k]<107&&ymap[k]>=13&&ymap[k]<107?1:0}
   cv.remap(ref,aligned,mx,my,cv.INTER_LINEAR,cv.BORDER_CONSTANT,border);
   const [hc,fc]=corrPair(q,aligned.data,retry,retryHeldFlags,valid,500);
   if(hc&&fc)best=Math.max(best,.35*v+.45*hc[0]+.2*fc[0]-.12*fc[1]/75)
  }
  if(!Number.isFinite(best))throw Error('nonfinite fine precision score');return best
 }finally{for(let i=owned.length-1;i>=0;i--)owned[i].delete();if(stats)stats.fine.ms+=performance.now()-started}
}
function initialPoolAudit(variants){if(!batch)return;const a=batch.stats.initialPoolAudit??={groups:0,policies:{}};a.groups++;for(const [k,v] of Object.entries(variants)){const r=a.policies[k]??={};for(const [field,value] of Object.entries(v))r[field]=(r[field]??0)+value}}
function finalPoolAudit(full,variants){if(!batch)return;const a=batch.stats.finalPoolAudit;a.slots++;a.full+=full;for(const [k,v] of Object.entries(variants)){const r=a.policies[k];r.compared+=v.compared;r.winnerChanges+=v.winnerChanges;r.decisionChanges+=v.decisionChanges;r.runnerUpChanges+=v.runnerUpChanges}}
root.NuvellRecognitionPrecision=Object.freeze({score,fineScore,finalPoolAudit,initialPoolAudit,beginBatch,endBatch,backgroundMask,expandMask,scoreBackground:(cv,q,r,mode,mask)=>mask?score(cv,q,r,mode,[mask,expandMask(mask)].filter(Boolean)):null});
})(globalThis);
