/* Experimental browser coarse recognition. Pure RGB math, no ownership or network. */
(function(root){'use strict';
const ELEMENTS={'火':'fire','水':'water','木':'wood','光':'light','闇':'dark'};
const MASK=[],INNER=[];
for(let y=0;y<12;y++)for(let x=0;x<12;x++){const i=(y*12+x)*3;if(!((y<2&&x<2)||(y>=10&&x<2)||(y<2&&x>=10)))for(let c=0;c<3;c++)MASK.push(i+c);if(x>=2&&x<10&&y>=2&&y<10)for(let c=0;c<3;c++)INNER.push(i+c)}
const round=x=>{const f=Math.floor(x);return x-f===.5?f+(f%2):Math.round(x)};
function variants(rect){
 const out=[];
 for(const scale of [.87,1,1.12,1.25,1.38,1.48])for(const dx of [-.10,-.05,0,.05,.10])for(const dy of [-.10,-.05,0,.05,.10]){
  const cx=(rect[0]+rect[2])/2+dx,cy=(rect[1]+rect[3])/2+dy,hx=(rect[2]-rect[0])*scale/2,hy=(rect[3]-rect[1])*scale/2;
  const v=[cx-hx,cy-hy,cx+hx,cy+hy];if(v.every(x=>x>=0&&x<=1))out.push(v);
 }return out;
}
function weights(start,end,size){
 const scale=(end-start)/size,support=Math.max(1,scale),out=[];
 for(let i=0;i<size;i++){const center=start+(i+.5)*scale;let sum=0;const a=[];
  for(let j=Math.max(start,Math.floor(center-support+.5));j<Math.min(end,Math.floor(center+support+.5));j++){const v=Math.max(0,1-Math.abs(j+.5-center)/support);if(v){a.push([j,v]);sum+=v}}
  out.push({indices:Int32Array.from(a,p=>p[0]*3),coefficients:Float64Array.from(a,p=>p[1]/sum)});
 }return out;
}
// Geometry-only coefficients: independent of the player image. Bounded per worker.
const plans=new Map();let metrics=null,repeated=null,rankCache=null,screening=null;
const rankBudget=8*1024*1024;
function beginBatch(duplicates=null,screen=null){plans.clear();repeated=duplicates;rankCache=new WeakMap();screening=screen;metrics={rankCalls:0,rankMs:0,featureMs:0,variants:0,referenceVariantPairs:0,planBuilds:0,planHits:0,horizontalBuilds:0,horizontalHits:0,rankCacheHits:0,rankCacheBytes:0,...(screen?{screening:screen.stats}:{})};return metrics}
function endBatch(){plans.clear();metrics=null;repeated=null;rankCache=null;screening?.release();screening=null}
function resizeCrop(rgb,width,height,rect,horizontal=null){
 if(!(rgb instanceof Uint8Array)||rgb.length!==width*height*3||!Number.isInteger(width)||!Number.isInteger(height)||width<32||height<32)throw Error('invalid RGB crop');
 const [x0,y0,x1,y1]=rect.map((x,i)=>round(x*(i%2?height:width)));
 if(x1<=x0||y1<=y0)throw Error('empty feature crop');
 const key=[x0,y0,x1,y1].join(':');let plan=plans.get(key);
 if(!plan){plan={wx:weights(x0,x1,12),wy:weights(y0,y1,12)};if(plans.size>=256)plans.delete(plans.keys().next().value);plans.set(key,plan);if(metrics)metrics.planBuilds++}else if(metrics)metrics.planHits++;
 const {wx,wy}=plan,out=new Uint8Array(432),keyX=x0+':'+x1;
 let h=horizontal?.get(keyX);
 if(!h){const start=horizontal?0:y0,end=horizontal?height:y1,tmp=new Uint8Array((end-start)*36);
  for(let y=start;y<end;y++){const row=y*width*3,target=(y-start)*36;for(let x=0;x<12;x++){const {indices,coefficients}=wx[x];let r=0,g=0,b=0;for(let j=0;j<indices.length;j++){const k=row+indices[j],a=coefficients[j];r+=rgb[k]*a;g+=rgb[k+1]*a;b+=rgb[k+2]*a}const k=target+x*3;tmp[k]=Math.round(r);tmp[k+1]=Math.round(g);tmp[k+2]=Math.round(b)}}
  h={start,tmp};if(horizontal){horizontal.set(keyX,h);if(metrics)metrics.horizontalBuilds++}
 }else if(metrics)metrics.horizontalHits++;
 for(let y=0;y<12;y++){const {indices,coefficients}=wy[y];for(let x=0;x<36;x+=3){let r=0,g=0,b=0;for(let j=0;j<indices.length;j++){const k=indices[j]*12-h.start*36+x,a=coefficients[j];r+=h.tmp[k]*a;g+=h.tmp[k+1]*a;b+=h.tmp[k+2]*a}const k=y*36+x;out[k]=Math.round(r);out[k+1]=Math.round(g);out[k+2]=Math.round(b)}}
 return out;
}
function vector(data,mask){
 const raw=Float32Array.from(mask,i=>data[i]);let mean=0,sq=0;
 for(const x of raw){mean+=x;sq+=x*x}mean/=raw.length;sq/=raw.length;
 let ss=0;for(const x of raw)ss+=(x-mean)**2;
 const d=Math.max(Math.sqrt(ss),1e-5);
 const normalized=Float32Array.from(raw,x=>(x-mean)/d);let norm2=0;for(const x of normalized)norm2+=x*x;return {raw,normalized,sq,norm:Math.sqrt(norm2)};
}
// Keep the original IEEE-754 accumulation order. Unrolling only removes
// loop-control overhead; do not reassociate, quantize or prune candidates.
function dot(a,b){let s=0,i=0;const n=a.length;for(;i+7<n;i+=8){s+=a[i]*b[i];s+=a[i+1]*b[i+1];s+=a[i+2]*b[i+2];s+=a[i+3]*b[i+3];s+=a[i+4]*b[i+4];s+=a[i+5]*b[i+5];s+=a[i+6]*b[i+6];s+=a[i+7]*b[i+7]}for(;i<n;i++)s+=a[i]*b[i];return s}
function createGallery(manifest,element,rows,bytes){
 if(manifest?.schema!==1||manifest.feature?.algorithm!=='central-rgb12-multicrop-v1'||manifest.feature.stride!==1296||!manifest.terminalRevision||!ELEMENTS[element])throw Error('invalid recognition manifest');
 const shard=manifest.shards.find(x=>x.key===ELEMENTS[element]+'-gacha');
 if(!shard||!Array.isArray(rows)||rows.length!==shard.count||!rows.length||!(bytes instanceof Uint8Array)||bytes.length!==rows.length*1296)throw Error('invalid gallery size');
 const seen=new Set(),refs=rows.map((row,i)=>{
  if(!Number.isSafeInteger(row.dexNo)||row.dexNo<=0||seen.has(row.dexNo)||row.element!==element||row.acquisition!=='gacha'||row.offset!==i*1296)throw Error('invalid gallery identity');seen.add(row.dexNo);
  const a=bytes.subarray(i*1296+432,i*1296+864);return {dexNo:row.dexNo,main:vector(a,MASK),inner:vector(a,INNER)};
 });
 return {element,revision:manifest.terminalRevision,rect:manifest.feature.crops[1],refs};
}
async function verifiedGallery(manifest,element,rows,bytes){
 const shard=manifest.shards?.find(x=>x.key===ELEMENTS[element]+'-gacha');
 if(!shard||!root.crypto?.subtle)throw Error('gallery verification unavailable');
 const digest=Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==shard.sha256)throw Error('gallery checksum mismatch');
 return createGallery(manifest,element,rows,bytes);
}
// The SIMD pass is a bounded rejector, not a new approximate ranker.
// Same f64 scores, variant order and tie rules as the JS scalar path.
async function createScreening(bytes,backend='simd'){
 if(!['simd','simd-seeded'].includes(backend))throw Error('invalid coarse SIMD backend');
 if(!root.crypto?.subtle)throw Error('coarse SIMD checksum unavailable');
 const hash=Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==(backend==='simd-seeded'?'c02af5c5f69f214466ff951e1ddf5eb033c28ce710e548d5713710f360185f6f':'5681a2947388399f0834bfc7ed4609aec463cfbc405a7aeb01edc91052244507'))throw Error('coarse SIMD checksum mismatch');
 const {instance}=await WebAssembly.instantiate(bytes),e=instance.exports,mem=e.memory.buffer;
 if(mem.byteLength!==5242880||MASK.length!==396||INNER.length!==192)throw Error('coarse SIMD workspace mismatch');
 const stats={backend:backend==='simd-seeded'?'simd-seeded-bounded-exact':'simd-bounded-exact',rankCalls:0,parityChecks:0,referencePacks:0,packMs:0,kernelMs:0,scalarFallbacks:0,workspaceBytes:mem.byteLength};
 let galleryRef=null,checked=new WeakSet();
 const eligible=r=>r.main.normalized.length===396&&r.inner.normalized.length===192&&r.main.raw.length===396&&[r.main.norm,r.inner.norm].every(n=>Number.isFinite(n)&&n>=0&&n<=1.000001)&&Number.isFinite(r.main.sq)&&r.main.sq>=0;
 function pack(rows,ptr,metaPtr){
  const a=new Float32Array(mem,ptr,rows.length*984),m=new Float64Array(mem,metaPtr,rows.length*2);
  for(let i=0;i<rows.length;i++){const r=rows[i],off=i*984;a.set(r.main.normalized,off);a.set(r.inner.normalized,off+396);a.set(r.main.raw,off+588);m[i*2]=r.main.sq;m[i*2+1]=r.inner.norm}
 }
 function rank(gallery,qs){
  if(gallery.refs.length>1024||qs.length>150||!gallery.refs.length||!qs.every(eligible)){stats.scalarFallbacks++;return null}
  const start=performance.now();
  if(galleryRef!==gallery){
   if(!gallery.refs.every(eligible)){stats.scalarFallbacks++;return null}
   pack(gallery.refs,e.refs_ptr(),e.ref_meta_ptr());galleryRef=gallery;stats.referencePacks++;
  }
  pack(qs,e.queries_ptr(),e.query_meta_ptr());const middle=performance.now();stats.packMs+=middle-start;
  if(e.rank(gallery.refs.length,qs.length)!==gallery.refs.length)throw Error('coarse SIMD rank shape mismatch');
  const a=new Float64Array(mem,e.out_ptr(),gallery.refs.length),out=gallery.refs.map((r,i)=>({dexNo:r.dexNo,coarse:a[i]}));stats.kernelMs+=performance.now()-middle;stats.rankCalls++;
  if(out.some(r=>!Number.isFinite(r.coarse)))throw Error('nonfinite SIMD rank');
  // Once per immutable gallery object, compare every score against the
  // original JS implementation. Never silently accept a differing rank.
  if(!checked.has(gallery)){
   const oracle=rankScalar(gallery,qs);
   if(out.some((r,i)=>!Object.is(r.coarse,oracle[i].coarse)))throw Error('coarse SIMD exact parity mismatch');
   checked.add(gallery);stats.parityChecks++;
  }
  return out
 }
 return {rank,stats,release(){galleryRef=null;checked=new WeakSet()}}
}
function rankFeatures(gallery,features,limit=30){
 if(!Array.isArray(features)||!features.length||features.some(a=>a.length!==432)||!Number.isInteger(limit)||limit<1)throw Error('invalid feature query');
 const qs=features.map(a=>({main:vector(a,MASK),inner:vector(a,INNER)}));
 const out=screening?.rank(gallery,qs)??rankScalar(gallery,qs);
 return out.sort((a,b)=>b.coarse-a.coarse||a.dexNo-b.dexNo).slice(0,limit);
}
function rankScalar(gallery,qs){
 return gallery.refs.map(ref=>{
  let best=-Infinity;for(const q of qs){
   const c=dot(q.main.normalized,ref.main.normalized);
   // Cauchy-Schwarz upper bound on the inner correlation. The distance
   // penalty is always nonnegative. Skip only provably non-winning variants.
   if(.7*c+.3*q.inner.norm*ref.inner.norm+1e-9<best)continue;
   const c2=dot(q.inner.normalized,ref.inner.normalized),upper=.7*c+.3*c2;
   if(upper+1e-9<best)continue;
   const ms=Math.max(q.main.sq+ref.main.sq-2*dot(q.main.raw,ref.main.raw)/q.main.raw.length,0);
   best=Math.max(best,upper-.15*Math.sqrt(ms)/75);
  }return {dexNo:ref.dexNo,coarse:best}
 });
}
function rankRGB(gallery,rgb,w,h,limit=30){
 if(!Number.isInteger(limit)||limit<1)throw Error('invalid feature query');
 const reusable=metrics&&w===106&&h===106&&repeated?.has(rgb);let entries=reusable?rankCache.get(gallery):null,cached=entries?.get(rgb);
 if(cached){metrics.rankCacheHits++;return Array.from(cached.dexNos.subarray(0,limit),(dexNo,i)=>({dexNo,coarse:cached.scores[i]}))}
 const t=metrics?performance.now():0,horizontal=new Map(),features=variants(gallery.rect).map(v=>resizeCrop(rgb,w,h,v,horizontal)),middle=metrics?performance.now():0;
 const bytes=gallery.refs.length*16,save=reusable&&metrics.rankCacheBytes+bytes<=rankBudget;
 const result=rankFeatures(gallery,features,save?gallery.refs.length:limit);
 if(metrics){metrics.rankCalls++;metrics.variants+=features.length;metrics.referenceVariantPairs+=features.length*gallery.refs.length;metrics.featureMs+=middle-t;metrics.rankMs+=performance.now()-middle}
 if(save){if(!entries){entries=new WeakMap();rankCache.set(gallery,entries)}entries.set(rgb,{dexNos:Float64Array.from(result,x=>x.dexNo),scores:Float64Array.from(result,x=>x.coarse)});metrics.rankCacheBytes+=bytes;return result.slice(0,limit)}return result
}
root.NuvellRecognitionCoarse=Object.freeze({variants,resizeCrop,createGallery,verifiedGallery,rankFeatures,rankRGB,beginBatch,endBatch,createScreening});
})(globalThis);
