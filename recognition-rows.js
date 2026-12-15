/* Port of recognition_rows.py: physical five-column slots, not identity dedup. */
(function(root){'use strict';
const round=x=>{const f=Math.floor(x);return x-f===.5?f+(f%2):Math.round(x)};
const median=a=>{if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y),i=s.length>>1;return s.length%2?s[i]:(s[i-1]+s[i])/2};
const mod=(a,b)=>((a%b)+b)%b;
function check(images,g,count,occlusions){
 if(!Array.isArray(images)||!images.length||!Number.isSafeInteger(count)||count<1||count>2000||!g||!Array.isArray(g.xs)||g.xs.length!==5||!Array.isArray(g.patch)||g.patch.length!==4)throw Error('invalid row batch');
 const {width,height}=images[0];
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>20000000||images.some(im=>im.width!==width||im.height!==height||!(im.rgb instanceof Uint8Array)||im.rgb.length!==width*height*3))throw Error('geometry mismatch');
 const s=g.icon_size,[x0,y0,x1,y1]=g.patch;
 if(!Number.isInteger(s)||s<1||!Number.isFinite(g.pitch)||g.pitch<=s||!Number.isInteger(g.top)||!Number.isInteger(g.bottom)||g.top<0||g.bottom>height||g.top>=g.bottom||g.xs.some((x,i)=>!Number.isInteger(x)||x<0||x+s>width||(i&&x<g.xs[i-1]+s))||!(g.first_y==null||Number.isFinite(g.first_y))||g.patch.some(x=>!Number.isInteger(x))||x0<0||y0<0||x1>s||y1>s||x1<=x0||y1<=y0)throw Error('invalid geometry');
 if(!Array.isArray(occlusions)||occlusions.length!==images.length||occlusions.some(rs=>!Array.isArray(rs)||rs.some(r=>!Array.isArray(r)||r.length!==4||r.some(x=>!Number.isInteger(x))||r[0]<0||r[1]<0||r[2]>width||r[3]>height||r[0]>=r[2]||r[1]>=r[3])))throw Error('invalid occlusion rectangles');
}
function phase(cv,im,g){
 const scale=106/g.icon_size,owned=[],keep=m=>(owned.push(m),m);
 try{
  const src=keep(cv.matFromArray(im.height,im.width,cv.CV_8UC3,im.rgb)),gray=keep(new cv.Mat()),out=keep(new cv.Mat());
  cv.cvtColor(src,gray,cv.COLOR_RGB2GRAY);
  cv.resize(gray,out,new cv.Size(0,0),scale,scale,scale<1?cv.INTER_AREA:cv.INTER_LINEAR);
  const a=out.data,W=out.cols,H=out.rows,xs=g.xs.map(x=>round(x*scale)),top=round(g.top*scale),bottom=round(g.bottom*scale),pitch=g.pitch*scale,period=round(pitch);
  if(period<=106||top<0||bottom>H||xs.some(x=>x<2||x+109>W))throw Error('invalid phase geometry');
  const dx=(y,x)=>x===0||x===W-1?0:Math.abs(a[y*W+x+1]-a[y*W+x-1]);
  const dy=(y,x)=>y===0||y===H-1?0:Math.abs(a[(y+1)*W+x]-a[(y-1)*W+x]);
  const side=xs.map(x=>{
   const p=new Float64Array(H+1);
   for(let y=0;y<H;y++){let v=0;for(let j=x-2;j<x+4;j++)v=Math.max(v,dx(y,j));for(let j=x+102;j<x+109;j++)v=Math.max(v,dx(y,j));p[y+1]=p[y]+v}return p
  });
  const edge=xs.map(x=>Float64Array.from({length:H},(_,y)=>{let v=0;for(let j=x+32;j<x+98;j++)v+=dy(y,j);return v/66}));
  const scores=[],tops=[];
  for(let j=0;j<period;j++){
   const ys=[];for(let k=0;k<=Math.floor((bottom-top)/pitch);k++){const y=round(top+j+k*pitch);if(y+106<=bottom&&y-13>=top)ys.push(y)}
   if(ys.length<2){scores.push(-Infinity);tops.push(-Infinity);continue}
   const diff=[],edges=[];
   for(const y of ys)for(let c=0;c<5;c++){
    const p=side[c];diff.push((p[y+96]-p[y+10])/86-(p[y-3]-p[y-13])/10);
    edges.push(Math.max(...edge[c].slice(y-1,y+3)));
   }
   scores.push(median(diff));tops.push(median(edges));
  }
  let peak=0;for(let j=1;j<period;j++)if(scores[j]>scores[peak])peak=j;
  if(!Number.isFinite(scores[peak]))throw Error('insufficient visible rows for automatic phase');
  const dist=j=>Math.min(Math.abs(j-peak),period-Math.abs(j-peak));let best=-1,rival=-Infinity;
  for(let j=0;j<period;j++){if(dist(j)<=8&&(best<0||tops[j]>tops[best]))best=j;if(dist(j)>12)rival=Math.max(rival,scores[j])}
  const margin=scores[peak]-rival;
  if(scores[peak]<15||margin<8||best<0||!Number.isFinite(tops[best]))throw Error('weak or ambiguous row phase');
  return {y:(top+best)/scale,sideScore:scores[peak],phaseMargin:Number.isFinite(margin)?margin:null};
 }finally{for(const m of owned.reverse())m.delete()}
}
function alignOffset(cv,previous,current,offset,g,count){
 const [x0,y0,x1,y1]=g.patch,candidates=[],owned=[],keep=m=>(owned.push(m),m);
 try{
  const a=keep(cv.matFromArray(previous.height,previous.width,cv.CV_8UC3,previous.rgb)),b=keep(cv.matFromArray(current.height,current.width,cv.CV_8UC3,current.rgb));
  const strips=g.xs.map(x=>keep(b.roi(new cv.Rect(x+x0,g.top,x1-x0,g.bottom-g.top))));
  const match=keep(new cv.Mat());
  for(let k=0;k<Math.floor(count/5);k++){
   const y=round(offset+k*g.pitch);if(y+y0<g.top||y+y1>g.bottom)continue;
   const scores=[];
   for(let c=0;c<5;c++){
    const p=a.roi(new cv.Rect(g.xs[c]+x0,y+y0,x1-x0,y1-y0));
    try{
     const bytes=p.isContinuous()?p.data:p.clone();let total=0,sq=0,n=0;
     try{const d=bytes instanceof Uint8Array?bytes:bytes.data;for(const v of d){total+=v;sq+=v*v;n++}}finally{if(!(bytes instanceof Uint8Array))bytes.delete()}
     if(!n||Math.sqrt(Math.max(0,sq/n-(total/n)**2))<5)break;
     cv.matchTemplate(strips[c],p,match,cv.TM_CCOEFF_NORMED);scores.push(Float32Array.from(match.data32F));
    }finally{p.delete()}
   }
   if(scores.length!==5)continue;
   const means=Float64Array.from(scores[0],(_,i)=>scores.reduce((s,a)=>s+a[i],0)/5);
   for(let i=0;i<means.length;i++){
    if(means[i]<.85||scores.some(s=>s[i]<.70)||means[i]<Math.max(...means.slice(Math.max(0,i-3),i+4)))continue;
    const target=g.top+i-y0-k*g.pitch;if(target<=offset+3)candidates.push({score:means[i],target,k});
   }
  }
  if(!candidates.length)throw Error('no full-row overlap');
  const hypotheses=candidates.map(c=>{const per=new Map();for(const r of candidates)if(Math.abs(r.target-c.target)<=3&&(!per.has(r.k)||r.score>per.get(r.k).score))per.set(r.k,r);
   const v=[...per.values()];return {quality:v.reduce((s,r)=>s+r.score,0),offset:median(v.map(r=>r.target)),matchedRows:v.length}
  }).sort((a,b)=>b.quality-a.quality||b.offset-a.offset||b.matchedRows-a.matchedRows);
  const best=hypotheses[0];if(hypotheses.some(h=>Math.abs(h.offset-best.offset)>6&&h.quality>=best.quality-.12))throw Error('ambiguous row overlap');
  return {offset:best.offset,matchedRows:best.matchedRows,scoreSum:best.quality};
 }finally{for(const m of owned.reverse())m.delete()}
}
// Independent fallback for a failed OpenCV template search. Exact RGB
// sums, same five columns and thresholds; search only current row phase
// compatible offsets. No weakening of overlap or full coverage gates.
function phaseOverlap(previous,current,offset,g,count,currentPhase){
 const [x0,y0,x1,y1]=g.patch,W=previous.width,pitch=g.pitch,period=pitch,candidates=[],n=(x1-x0)*(y1-y0)*3;
 const dist=(a,b)=>Math.abs(mod(a-b+period/2,period)-period/2);
 for(let k=0;k<Math.floor(count/5);k++){
  const y=round(offset+k*pitch);if(y+y0<g.top||y+y1>g.bottom)continue;
  const patches=g.xs.map(x=>{const bytes=[];let s=0,ss=0;
   for(let dy=y0;dy<y1;dy++){const start=((y+dy)*W+x+x0)*3;for(let j=0;j<(x1-x0)*3;j++){const v=previous.rgb[start+j];bytes.push(v);s+=v;ss+=v*v}}
   return {bytes,s,ss}
  });
  if(patches.some(p=>Math.sqrt(Math.max(0,p.ss/n-(p.s/n)**2))<5))continue;
  const local=[];
  for(let cy=g.top-y0;cy+y1<=g.bottom;cy++){
   if(dist(cy,currentPhase)>6*g.icon_size/106)continue;
   const target=cy-k*pitch;if(target>offset+3)continue;
   let total=0,ok=true;
   for(let c=0;c<5;c++){
    const p=patches[c],x=g.xs[c];let t=0,tt=0,st=0,j=0;
    for(let dy=y0;dy<y1;dy++){const start=((cy+dy)*W+x+x0)*3;for(let z=0;z<(x1-x0)*3;z++){const v=current.rgb[start+z];t+=v;tt+=v*v;st+=p.bytes[j++]*v}}
    const den=Math.sqrt(Math.max(0,p.ss-p.s*p.s/n)*Math.max(0,tt-t*t/n));
    const score=den>0?(st-p.s*t/n)/den:0;
    if(score<.70){ok=false;break}total+=score
   }
   if(ok&&total/5>=.85)local.push({score:total/5,target,k});
  }
  for(const c of local)if(!local.some(v=>Math.abs(v.target-c.target)<=3&&v.score>c.score))candidates.push(c)
 }
 if(!candidates.length)throw Error('no full-row overlap');
 const hypotheses=candidates.map(c=>{const per=new Map();for(const v of candidates)if(Math.abs(v.target-c.target)<=3&&(!per.has(v.k)||v.score>per.get(v.k).score))per.set(v.k,v);const vs=[...per.values()];return {offset:median(vs.map(v=>v.target)),matchedRows:vs.length,scoreSum:vs.reduce((s,v)=>s+v.score,0)}}).sort((a,b)=>b.scoreSum-a.scoreSum||b.offset-a.offset);
 const best=hypotheses[0];
 if(hypotheses.some(v=>Math.abs(v.offset-best.offset)>6&&v.scoreSum>=best.scoreSum-.12))throw Error('ambiguous row overlap');
 // A single overlap must be very strong on the independent path.
 if(best.matchedRows===1&&best.scoreSum<.95)throw Error('no full-row overlap');
 return best
}
function crop(cv,im,x,y,s){
 const rgb=new Uint8Array(s*s*3);
 for(let j=0;j<s;j++)rgb.set(im.rgb.subarray(((y+j)*im.width+x)*3,((y+j)*im.width+x+s)*3),j*s*3);
 if(s===106)return rgb;
 const src=cv.matFromArray(s,s,cv.CV_8UC3,rgb),dst=new cv.Mat();
 try{cv.resize(src,dst,new cv.Size(106,106),0,0,cv.INTER_AREA);return Uint8Array.from(dst.data)}finally{dst.delete();src.delete()}
}
function select(cv,images,g,count,occlusions){
 check(images,g,count,occlusions);
 const auto=g.first_y==null,phases=auto?images.map((im,i)=>{try{return phase(cv,im,g)}catch(e){if(i===0||!['weak or ambiguous row phase','insufficient visible rows for automatic phase'].includes(e.message))throw Error('row phase frame '+(i+1)+': '+e.message);return null}}):[],alignments=[],rows=new Map(),rowCount=Math.ceil(count/5);
 let offset=auto?phases[0].y:g.first_y;
 for(let i=0;i<images.length;i++){
  if(i){let r,recovered=false;
   try{r=alignOffset(cv,images[i-1],images[i],offset,g,count)}catch(err){
    if(err.message!=='no full-row overlap'||!auto||!phases[i])throw Error('row overlap frames '+i+'-'+(i+1)+': '+err.message);
    try{r=phaseOverlap(images[i-1],images[i],offset,g,count,phases[i].y);recovered=true}catch(e){throw Error('row overlap frames '+i+'-'+(i+1)+': '+e.message)}
   }
   offset=r.offset;const e={matchedRows:r.matchedRows,scoreSum:r.scoreSum,...(recovered?{phaseOverlapRecovered:true}:{})};
   if(auto&&phases[i]){const delta=Math.abs(mod(offset-phases[i].y+g.pitch/2,g.pitch)-g.pitch/2);if(delta>6*g.icon_size/106)throw Error('row overlap contradicts independently detected phase');e.phaseDifference=delta}else if(auto){if(r.matchedRows<2||r.scoreSum/r.matchedRows<.92)throw Error('row phase frame '+(i+1)+': weak overlap evidence');e.phaseRecoveredFromOverlap=true;phases[i]={y:g.top+mod(offset-g.top,g.pitch),recoveredFromOverlap:true}}
   alignments.push(e);
  }
  for(let k=0;k<rowCount;k++){const y=round(offset+k*g.pitch);if(y>=g.top&&y+g.icon_size<=g.bottom){if(!rows.has(k))rows.set(k,[]);rows.get(k).push([i,y])}}
 }
 if(rows.size!==rowCount)throw Error('incomplete row coverage');
 const crops=[],observations=[],provenance=[],held=[];let observed=0;
 for(let row=0;row<rowCount;row++)for(let column=0;column<Math.min(5,count-row*5);column++){
  const x=g.xs[column],s=g.icon_size,slot=crops.length;
  const choices=rows.get(row).map(([image,y])=>({image,x,y,occluded:occlusions[image].some(([a,b,c,d])=>x<c&&x+s>a&&y<d&&y+s>b)}));observed+=choices.length;
  const clean=choices.filter(v=>!v.occluded).sort((a,b)=>Math.min(b.y-g.top,g.bottom-b.y-s)-Math.min(a.y-g.top,g.bottom-a.y-s)||a.image-b.image);
  const selected=clean[0]??null;
  if(!selected){held.push(slot);crops.push(null);observations.push([])}else{
   const v=selected;crops.push(crop(cv,images[v.image],v.x,v.y,s));
   observations.push(clean.map(v=>crop(cv,images[v.image],v.x,v.y,s)));
  }
  provenance.push({slot,row,column,observations:choices,selected});
 }
 return {crops,observations,provenance,held,alignments,rowPhases:phases,observationCount:observed,autoRegister:false};
}
root.NuvellRecognitionRows=Object.freeze({phase,select,phaseOverlap});
})(globalThis);
