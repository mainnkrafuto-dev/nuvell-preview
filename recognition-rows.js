/* Deterministic local grid and global row stitching. Normalized BOX pixels only. */
(function(root){'use strict';
const rnd=x=>{const f=Math.floor(x);return x-f===.5?f+(f%2):Math.round(x)};
const med=a=>{a=[...a].sort((x,y)=>x-y);let i=a.length>>1;return a.length%2?a[i]:(a[i-1]+a[i])/2};
function viewport(im,g){
 if(im.width!==707||im.height!==1536||g.top!==442)return g.top;
 // Search input's broad neutral light background, not a skin/color match.
 let start=-1,bands=[];
 for(let y=300;y<=520;y++){
  let n=0;for(let x=48;x<350;x++){const p=(y*707+x)*3,a=im.rgb[p],b=im.rgb[p+1],c=im.rgb[p+2];if(Math.min(a,b,c)>170&&Math.max(a,b,c)-Math.min(a,b,c)<20)n++}
  if(n>302*.70&&y<520){if(start<0)start=y}else if(start>=0){if(y-start>=24&&y-start<=75)bands.push([start,y-1]);start=-1}
 }
 return bands.length===1?bands[0][1]+14:g.top
}
function phaseCandidates(im,g,top){
 const W=im.width,H=im.height,s=g.icon_size;if(s!==106)throw Error('unsupported local grid scale');
 const gray=new Uint8Array(W*H);for(let i=0,j=0;i<gray.length;i++,j+=3)gray[i]=(4899*im.rgb[j]+9617*im.rgb[j+1]+1868*im.rgb[j+2]+8192)>>14;
 const side=[],edges=[];
 for(const x of g.xs){const p=new Float64Array(H+1),e=new Float64Array(H);
  for(let y=top-16;y<g.bottom+3;y++){let v=0,z=y*W;for(let j=x-2;j<x+4;j++)v=Math.max(v,Math.abs(gray[z+j+1]-gray[z+j-1]));for(let j=x+102;j<x+109;j++)v=Math.max(v,Math.abs(gray[z+j+1]-gray[z+j-1]));p[y+1]=p[y]+v;let sum=0;for(let j=x+32;j<x+98;j++)sum+=Math.abs(gray[z+W+j]-gray[z-W+j]);e[y]=sum/66}side.push(p);edges.push(e)
 }
 const period=rnd(g.pitch),scores=[],tops=[];
 for(let j=0;j<period;j++){
  const ds=[],es=[];for(let k=0;k<=Math.ceil((g.bottom-top)/g.pitch);k++){const y=rnd(top+j+k*g.pitch);if(y-13<top||y+106>g.bottom)continue;for(let c=0;c<5;c++){const p=side[c],e=edges[c];ds.push((p[y+96]-p[y+10])/86-(p[y-3]-p[y-13])/10);es.push(Math.max(...e.slice(y-1,y+3)))}}
  scores[j]=ds.length>=10?med(ds):-Infinity;tops[j]=es.length>=10?med(es):-Infinity
 }
 const ranked=scores.map((score,j)=>({score,j})).filter(v=>Number.isFinite(v.score)).sort((a,b)=>b.score-a.score||a.j-b.j),out=[];
 const dist=(a,b)=>Math.min(Math.abs(a-b),period-Math.abs(a-b));
 for(const {score,j:peak} of ranked){
  if(score<5||out.some(v=>dist(v.peak,peak)<=16))continue;
  let best=-1,rival=-Infinity;for(let j=0;j<period;j++){if(dist(j,peak)<=8&&(best<0||tops[j]>tops[best]))best=j;if(dist(j,peak)>12)rival=Math.max(rival,scores[j])}
  if(best>=0&&Number.isFinite(tops[best]))out.push({y:top+best,top,sideScore:score,phaseMargin:score-rival,peak,strong:score>=15&&score-rival>=8});
  if(out.length===3)break
 }
 return out
}
function localPhase(im,g,top){const f=phaseCandidates(im,g,top)[0];if(!f?.strong)throw Error('weak or ambiguous row phase');const {peak,strong,...result}=f;return result}
function scrollPosition(im){
 if(im.width!==707||im.height!==1536)return null;const runs=[];let start=-1;
 for(let y=300;y<=1361;y++){let n=0;for(let x=685;x<698;x++){const i=(y*707+x)*3,a=im.rgb[i],b=im.rgb[i+1],c=im.rgb[i+2];if(Math.min(a,b,c)>100&&Math.max(a,b,c)-Math.min(a,b,c)<20)n++}
  if(n>6&&y<1361){if(start<0)start=y}else if(start>=0){if(y-start>=24&&y-start<=48)runs.push([start,y]);start=-1}}
 const pairs=[];for(let i=1;i<runs.length;i++){const a=runs[i-1],b=runs[i],gap=b[0]-a[1];if(gap>=12&&gap<=34&&Math.abs((a[1]-a[0])-(b[1]-b[0]))<=8)pairs.push((a[0]+b[1])/2)}return pairs.length===1?pairs[0]:null
}
function candidatePlan(images,g,count,occlusions,options,scroll=null){
 const N=Math.ceil(count/5),p=g.pitch,s=g.icon_size,regions=[[36,20,78,33],[36,47,78,60],[16,35,34,47],[16,47,34,60],[16,24,34,35]],step=3;
 const rows=options.map(fs=>fs.map(f=>{const out=[];for(let k=-1;k<=Math.ceil((g.bottom-f.top)/p);k++){const y=rnd(f.y+k*p);if(y+60<=g.bottom&&y+20>=f.top)out.push({k,y})}return out}));
 const blocked=(rs,x,y,b)=>rs.some(([l,t,r,d])=>x+b[0]<r&&x+b[2]>l&&y+b[1]<d&&y+b[3]>t);
 const patch=(i,top,x,y,b)=>{const im=images[i];if(y+b[1]<top||y+b[3]>g.bottom||blocked(occlusions[i],x,y,b))return null;const v=[];let sum=0,sq=0;for(let yy=b[1];yy<b[3];yy+=step)for(let xx=b[0];xx<b[2];xx+=step)for(let c=0;c<3;c++){const a=im.rgb[((y+yy)*im.width+x+xx)*3+c];v.push(a);sum+=a;sq+=a*a}const variance=sq-sum*sum/v.length;return variance>=25*v.length?{v,sum,variance}:null};
 const corr=(a,b)=>{if(!a||!b)return null;let dot=0;for(let i=0;i<a.v.length;i++)dot+=a.v[i]*b.v[i];return (dot-a.sum*b.sum/a.v.length)/Math.sqrt(a.variance*b.variance)};
 const cache=images.map(()=>new Map());
 function patches(i,f,y){const m=cache[i],key=f.top+':'+y;if(!m.has(key))m.set(key,g.xs.map(x=>regions.map(b=>patch(i,f.top,x,y,b))));return m.get(key)}
 const full=options.map(fs=>fs.map(f=>{const ks=[];for(let k=-1;k<=Math.ceil((g.bottom-f.top)/p);k++){const y=rnd(f.y+k*p);if(y>=f.top&&y+s<=g.bottom)ks.push(k)}return ks}));
 function edgeChoices(from,to,ai,bi){const af=options[from][ai],bf=options[to][bi],byStep=new Map();
  for(const a of rows[from][ai])for(const b of rows[to][bi]){
   const advance=a.k-b.k;if(advance<0||advance>Math.ceil((g.bottom-af.top)/p))continue;
   for(let dy=-8;dy<=8;dy++){
    const A=patches(from,af,a.y),B=patches(to,bf,b.y+dy),cs=[];
    for(let c=0;c<5;c++){
     const v=A[c].slice(0,2).map((q,j)=>corr(q,B[c][j])).filter(x=>x!==null);
     if(v.length&&Math.min(...v)>=.78)cs.push({column:c+1,score:v.reduce((x,y)=>x+y,0)/v.length});
     else if(!v.length){
      // A conservative count-label rectangle may obscure the central
      // patches of column 3 even though its left edge is still visible.
      // Use TWO independent, genuinely unobscured patches in that case.
      const alt=[2,3].map(j=>corr(A[c][j],B[c][j]));
      if(alt.every(x=>x!==null&&x>=.78))cs.push({column:c+1,score:(alt[0]+alt[1])/2,side:true});
      else{
       // Both central regions are unavailable. The lower left patch may
       // be rendered differently; use two disjoint upper-left regions
       // only with stronger evidence. Same column, same displacement,
       // genuine unoccluded RGB; no reduction in required columns.
       const upper=[4,2].map(j=>corr(A[c][j],B[c][j]));
       if(upper.every(x=>x!==null&&x>=.94))cs.push({column:c+1,score:(upper[0]+upper[1])/2,side:true,upper:true})
      }
     }
    }
    if(cs.length<3)continue;cs.sort((a,b)=>b.score-a.score);const chosen=cs.slice(0,Math.min(4,cs.length)),mean=chosen.reduce((s,v)=>s+v.score,0)/chosen.length;if(mean<.88)continue;
    const value={row:a.k,otherRow:b.k,dy,mean,columns:chosen.map(v=>v.column).sort((a,b)=>a-b),...(chosen.some(v=>v.side)?{sideColumns:chosen.filter(v=>v.side).map(v=>v.column)}:{}),...(chosen.some(v=>v.upper)?{upperSideColumns:chosen.filter(v=>v.upper).map(v=>v.column)}:{})};
    if(!byStep.has(advance))byStep.set(advance,new Map());const m=byStep.get(advance),old=m.get(a.k);if(!old||mean>old.mean)m.set(a.k,value)
   }
  }
  return [...byStep].map(([advance,m])=>{const evidence=[...m.values()],quality=evidence.reduce((s,v)=>s+v.mean,0);return {advance,quality,matchedRows:evidence.length,evidence}})
 }
 function extend(state,i,choice,start,edge){const visible=full[i][choice].map(k=>start+k).filter(k=>k>=0&&k<N);if(!visible.length||visible[0]>state.end+1)return null;return {choice,start,end:Math.max(state.end,visible.at(-1)),score:state.score+(edge?.quality??0),path:edge?[...state.path,edge]:state.path,starts:[...state.starts,start],choices:[...state.choices,choice]}}
 // Scroll positions are hints, not a proof of row order. When the simple
 // sorted order fails, search only frames close to the earliest unused
 // scroll position. Reuse the identical multi-column row evidence and
 // global coverage checks. Abort rather than prune unresolved ambiguity.
 if(scroll){
  const n=images.length,all=(1n<<BigInt(n))-1n,bit=i=>1n<<BigInt(i),edges=new Map();
  const nearby=mask=>{const left=scroll.map((v,i)=>({v,i})).filter(x=>!(mask&bit(x.i))),known=left.filter(x=>Number.isFinite(x.v)).sort((a,b)=>a.v-b.v||a.i-b.i),unknown=left.filter(x=>!Number.isFinite(x.v));return [...known.filter(x=>x.v-known[0].v<=8),...unknown].map(x=>x.i)};
  const getEdge=(a,b,ai,bi)=>{
   const k=[a,b,ai,bi].join(':');if(!edges.has(k)){
    if(edges.size>=240)throw Error('ambiguous row overlap');
    try{edges.set(k,edgeChoices(a,b,ai,bi))}finally{cache[a].clear();cache[b].clear()}
   }return edges.get(k)
  };
  let states=[];
  for(const i of nearby(0n))for(let j=0;j<options[i].length;j++){const v=extend({end:-1,score:0,path:[],starts:[],choices:[]},i,j,0,null);if(v)states.push({...v,order:[i],mask:bit(i)})}
  for(let depth=1;depth<n;depth++){
   const next=[];
   for(const state of states)for(const i of nearby(state.mask))for(let j=0;j<options[i].length;j++){
    for(const edge of getEdge(state.order.at(-1),i,state.choice,j)){
     const start=state.start+edge.advance;if(start>=N)continue;
     const v=extend(state,i,j,start,edge);if(!v)continue;
     next.push({...v,order:[...state.order,i],mask:state.mask|bit(i)});
     if(next.length>64)throw Error('ambiguous row overlap');
    }
   }
   if(!next.length)throw Error('no reliable row overlap');
   states=next;
  }
  const finals=states.filter(v=>v.mask===all&&v.end===N-1).sort((a,b)=>b.score-a.score);
  if(!finals.length)throw Error('incomplete row coverage');
  const win=finals[0];
  if(finals.some((v,i)=>i&&win.score-v.score<.12&&(v.order.some((x,j)=>x!==win.order[j])||v.starts.some((x,j)=>x!==win.starts[j])||v.choices.some((x,j)=>Math.abs(options[v.order[j]][x].y-options[win.order[j]][win.choices[j]].y)>6))))throw Error('ambiguous row overlap');
  return {frameOrder:win.order,phases:win.choices.map((x,i)=>options[win.order[i]][x]),starts:win.starts,alignments:win.path.map(e=>({method:'local-grid-global-coverage',matchedRows:e.matchedRows,scoreSum:e.quality,advance:e.advance,columnEvidence:e.evidence})),full:win.choices.map((x,i)=>full[win.order[i]][x])};
 }
 let states=new Map();for(let j=0;j<options[0].length;j++){const v=extend({end:-1,score:0,path:[],starts:[],choices:[]},0,j,0,null);if(v)states.set(j+':0:'+v.end,[v])}
 if(!states.size)throw Error('incomplete row coverage');
 for(let i=1;i<images.length;i++){
  const next=new Map(),edges=new Map();for(const group of states.values())for(const state of group)for(let j=0;j<options[i].length;j++){
   const ekey=state.choice+':'+j;if(!edges.has(ekey))edges.set(ekey,edgeChoices(i-1,i,state.choice,j));
   for(const edge of edges.get(ekey)){const start=state.start+edge.advance;if(start>=N)continue;const v=extend(state,i,j,start,edge);if(!v)continue;const key=j+':'+start+':'+v.end,a=next.get(key)??[];a.push(v);a.sort((a,b)=>b.score-a.score);next.set(key,a.slice(0,2))}
  }
  if(!next.size)throw Error('row overlap frames '+i+'-'+(i+1)+': no reliable row overlap');states=next;cache[i-1].clear()
 }
 const finals=[...states.values()].flat().filter(v=>v.end===N-1).sort((a,b)=>b.score-a.score);if(!finals.length)throw Error('incomplete row coverage');
 const win=finals[0];if(finals.some((v,i)=>i&&win.score-v.score<.12&&(v.starts.some((x,j)=>x!==win.starts[j])||v.choices.some((x,j)=>Math.abs(options[j][x].y-options[j][win.choices[j]].y)>6))))throw Error('ambiguous row overlap');
 return {phases:win.choices.map((x,i)=>options[i][x]),starts:win.starts,alignments:win.path.map(e=>({method:'local-grid-global-coverage',matchedRows:e.matchedRows,scoreSum:e.quality,advance:e.advance,columnEvidence:e.evidence})),full:win.choices.map((x,i)=>full[i][x])}
}
function diagnose(images,g,onFrame=()=>{}){return images.map((im,i)=>{const top=viewport(im,g),candidates=phaseCandidates(im,g,top),result={top,candidates,scroll:scrollPosition(im)};onFrame(i);return result})}
function plan(images,g,count,occlusions,onFrame=()=>{}){
 const diagnostics=diagnose(images,g,onFrame),original=images.map((_,i)=>i),sorted=[...original].sort((a,b)=>diagnostics[a].scroll-diagnostics[b].scroll),canSort=diagnostics.every(d=>Number.isFinite(d.scroll));
 if(images.length===1&&!diagnostics[0].candidates[0]?.strong)throw Error('row phase frame 1: weak or ambiguous row phase');
 let failure;for(const order of [original,...(canSort&&sorted.some((v,i)=>v!==i)?[sorted]:[])]){
  const ordered=order.map(i=>images[i]),occ=order.map(i=>occlusions[i]),options=order.map(i=>diagnostics[i].candidates);
  if(options.some(a=>!a.length)){failure=Error('row phase frame '+(order[options.findIndex(a=>!a.length)]+1)+': no grid evidence');continue}
  for(const mode of ['primary','multiple']){
   if(mode==='primary'&&options.some(a=>!a[0].strong))continue;
   try{const p=candidatePlan(ordered,g,count,occ,mode==='primary'?options.map(a=>a.slice(0,1)):options);return {...p,frameOrder:order,phaseStrategy:mode,orderStrategy:order===original?'input-order':'scroll-verified',diagnostics}}catch(e){failure=e}
  }
 }
 // At equal or near-equal positions, exact sorting cannot resolve the
 // order. Search local alternatives only after both cheap paths fail.
 const missing=diagnostics.filter(d=>!Number.isFinite(d.scroll)).length;
 if(diagnostics.every(d=>d.candidates.length)&&((canSort&&sorted.some((v,i)=>i&&diagnostics[v].scroll-diagnostics[sorted[i-1]].scroll<=8))||(missing>0&&(images.length<=12||missing<=3)))){
  const options=diagnostics.map(d=>d.candidates);
  for(const mode of ['primary','multiple']){
   if(mode==='primary'&&options.some(a=>!a[0].strong))continue;
   try{const p=candidatePlan(images,g,count,occlusions,mode==='primary'?options.map(a=>a.slice(0,1)):options,diagnostics.map(d=>d.scroll));return {...p,phaseStrategy:mode,orderStrategy:missing?'partial-scroll-overlap-search':'scroll-overlap-search',diagnostics}}catch(e){failure=e}
  }
 }
 throw failure??Error('no reliable grid layout')
}
root.NuvellRecognitionGrid=Object.freeze({viewport,localPhase,phaseCandidates,scrollPosition,diagnose,plan});
})(globalThis);
/* Port of recognition_rows.py: physical five-column slots, not identity dedup. */
(function(root){'use strict';
const round=x=>{const f=Math.floor(x);return x-f===.5?f+(f%2):Math.round(x)};
const median=a=>{if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y),i=s.length>>1;return s.length%2?s[i]:(s[i-1]+s[i])/2};
const mod=(a,b)=>((a%b)+b)%b;
function check(images,g,count,occlusions){
 if(!Array.isArray(images)||!images.length||images.length>60||!Number.isSafeInteger(count)||count<1||count>2000||!g||!Array.isArray(g.xs)||g.xs.length!==5||!Array.isArray(g.patch)||g.patch.length!==4)throw Error('invalid row batch');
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
// Recovery compares two independent icon regions. A bad badge, overlay or
// local rendering difference must not invalidate four other matching icons.
// Only a unique row displacement may be accepted; never invent a missing row.
function robustOverlap(previous,current,offset,g,count,currentPhase,previousOcclusions=[],currentOcclusions=[]){
 const W=previous.width,s=g.icon_size,pitch=g.pitch,[x0,y0,x1,y1]=g.patch;
 const shift=Math.min(Math.round(s*.26),s-y1),regions=[[x0,y0,x1,y1],[x0,y0+shift,x1,y1+shift]];
 const blocked=(x,y,b,rs)=>rs.some(([l,t,r,d])=>x+b[0]<r&&x+b[2]>l&&y+b[1]<d&&y+b[3]>t);
 const validY=y=>y+regions[0][1]>=g.top&&y+regions[1][3]<=g.bottom;
 const candidates=[],phaseKnown=Number.isFinite(currentPhase),dist=(a,b)=>Math.abs(mod(a-b+pitch/2,pitch)-pitch/2);
 function sample(im,x,y,b){
  if(!validY(y))return null;
  const values=[],step=Math.max(1,Math.round(s/40));let sum=0,sq=0;
  for(let yy=b[1];yy<b[3];yy+=step)for(let xx=b[0];xx<b[2];xx+=step)for(let c=0;c<3;c++){
   const v=im.rgb[((y+yy)*W+x+xx)*3+c];values.push(v);sum+=v;sq+=v*v
  }
  const n=values.length,variance=sq-sum*sum/n;
  return variance>=25*n?{values,sum,variance}:null
 }
 function similarity(p,im,x,y,b){
  if(!p)return null;const step=Math.max(1,Math.round(s/40));let sum=0,sq=0,dot=0,j=0;
  for(let yy=b[1];yy<b[3];yy+=step)for(let xx=b[0];xx<b[2];xx+=step)for(let c=0;c<3;c++){
   const v=im.rgb[((y+yy)*W+x+xx)*3+c];sum+=v;sq+=v*v;dot+=p.values[j++]*v
  }
  const variance=sq-sum*sum/j;return variance>=25*j?(dot-p.sum*sum/j)/Math.sqrt(p.variance*variance):null
 }
 for(let k=0;k<Math.floor(count/5);k++){
  const y=round(offset+k*pitch);if(!validY(y))continue;
  const patches=g.xs.map(x=>regions.map(b=>blocked(x,y,b,previousOcclusions)?null:sample(previous,x,y,b)));
  for(let cy=g.top-y0;validY(cy);cy++){
   if(phaseKnown&&dist(cy,currentPhase)>12*s/106)continue;
   const target=cy-k*pitch;if(target>offset+3)continue;
   const scores=[];
   for(let c=0;c<5;c++){
    const values=regions.map((b,j)=>blocked(g.xs[c],cy,b,currentOcclusions)?null:similarity(patches[c][j],current,g.xs[c],cy,b)).filter(v=>v!==null);
    if(values.length) scores.push({column:c,mean:values.reduce((a,b)=>a+b,0)/values.length,regions:values.length,min:Math.min(...values)})
   }
   scores.sort((a,b)=>b.mean-a.mean||a.column-b.column);
   // Match each icon only at its original horizontal column. For a
   // three-column recovery, require agreement in both image regions
   // for each of the three, even if an overlay obscures the other two.
   let matched=scores.slice(0,4);
   let quality=matched.reduce((a,b)=>a+b.mean,0)/4;
   if(matched.length<4||matched[3].mean<.86||quality<.92){
    matched=scores.filter(v=>v.regions===2&&v.min>=.94).slice(0,3);
    if(matched.length<3)continue;
    quality=matched.reduce((a,b)=>a+b.mean,0)/3;
    if(quality<.96)continue;
   }
   candidates.push({k,target,quality,columns:matched.length,columnPositions:matched.map(v=>v.column).sort((a,b)=>a-b)})
  }
 }
 if(!candidates.length)throw Error('no reliable row overlap');
 // Merge pixel jitter within the same physical displacement, not distinct rows.
 const hypotheses=candidates.map(c=>{const per=new Map();for(const v of candidates)if(Math.abs(v.target-c.target)<=3&&(!per.has(v.k)||v.quality>per.get(v.k).quality))per.set(v.k,v);
  const vs=[...per.values()];return {offset:median(vs.map(v=>v.target)),matchedRows:vs.length,scoreSum:vs.reduce((s,v)=>s+v.quality,0),matchedColumns:Math.min(...vs.map(v=>v.columns)),columnEvidence:vs.map(v=>({row:v.k,columns:v.columnPositions.map(c=>c+1)}))};
 }).sort((a,b)=>b.scoreSum-a.scoreSum||b.matchedRows-a.matchedRows||b.matchedColumns-a.matchedColumns||b.offset-a.offset);
 const best=hypotheses[0];
 if(hypotheses.some(v=>Math.abs(v.offset-best.offset)>Math.max(6,12*s/106)&&v.scoreSum>=best.scoreSum-.12))throw Error('ambiguous row overlap');
 return best
}
function crop(cv,im,x,y,s){
 const rgb=new Uint8Array(s*s*3);
 for(let j=0;j<s;j++)rgb.set(im.rgb.subarray(((y+j)*im.width+x)*3,((y+j)*im.width+x+s)*3),j*s*3);
 if(s===106)return rgb;
 const src=cv.matFromArray(s,s,cv.CV_8UC3,rgb),dst=new cv.Mat();
 try{cv.resize(src,dst,new cv.Size(106,106),0,0,cv.INTER_AREA);return Uint8Array.from(dst.data)}finally{dst.delete();src.delete()}
}
function select(cv,images,g,count,occlusions,onFrame=()=>{}){
 check(images,g,count,occlusions);
 const useLocal=g.first_y==null&&images[0].width===707&&images[0].height===1536&&g.icon_size===106&&g.top===442&&g.bottom===1361&&g.xs.join(',')==='40,168,296,424,552'&&Math.abs(g.pitch-125.9)<.01;
 if(useLocal){
  const p=root.NuvellRecognitionGrid.plan(images,g,count,occlusions,onFrame),rows=new Map(),rowCount=Math.ceil(count/5);
  for(let i=0;i<images.length;i++)for(const k of p.full[i]){
   const row=p.starts[i]+k;if(row<0||row>=rowCount)continue;
   if(!rows.has(row))rows.set(row,[]);rows.get(row).push([p.frameOrder[i],round(p.phases[i].y+k*g.pitch)])
  }
  if(rows.size!==rowCount)throw Error('incomplete row coverage');
  const phases=Array(images.length);p.frameOrder.forEach((n,i)=>phases[n]=p.phases[i]);
  return {...collect(cv,images,g,count,occlusions,rows,p.alignments,phases,'local-grid-global-coverage'),frameOrder:p.frameOrder,phaseStrategy:p.phaseStrategy,orderStrategy:p.orderStrategy};
 }
 const auto=g.first_y==null,phases=auto?images.map((im,i)=>{try{return phase(cv,im,g)}catch(e){if(i===0||!['weak or ambiguous row phase','insufficient visible rows for automatic phase'].includes(e.message))throw Error('row phase frame '+(i+1)+': '+e.message);return null}}):[],alignments=[],rows=new Map(),rowCount=Math.ceil(count/5);
 let offset=auto?phases[0].y:g.first_y;
 for(let i=0;i<images.length;i++){
  if(i){let r,method='template';
   const phaseY=phases[i]?.y,delta=y=>Number.isFinite(phaseY)?Math.abs(mod(y-phaseY+g.pitch/2,g.pitch)-g.pitch/2):0;
   const acceptable=x=>delta(x.offset)<=6*g.icon_size/106&&(!auto||phases[i]||x.matchedRows>=2&&x.scoreSum/x.matchedRows>=.92);
   try{const x=alignOffset(cv,images[i-1],images[i],offset,g,count);if(acceptable(x))r=x}catch(err){if(!['no full-row overlap','ambiguous row overlap'].includes(err.message))throw err}
   if(!r&&Number.isFinite(phaseY)){
    try{const x=phaseOverlap(images[i-1],images[i],offset,g,count,phaseY);if(acceptable(x)){r=x;method='rgb'}}catch(err){if(!['no full-row overlap','ambiguous row overlap'].includes(err.message))throw err}
   }
   if(!r){
    try{r=robustOverlap(images[i-1],images[i],offset,g,count,phaseY,occlusions[i-1],occlusions[i]);method='multi-region'}catch(err){throw Error('row overlap frames '+i+'-'+(i+1)+': '+err.message)}
    if(auto&&!phases[i]&&r.matchedRows<2&&!(r.matchedColumns===4&&r.scoreSum>=.97))throw Error('row overlap frames '+i+'-'+(i+1)+': insufficient overlap evidence');
   }
   offset=r.offset;const e={matchedRows:r.matchedRows,scoreSum:r.scoreSum,method,...(method==='rgb'?{phaseOverlapRecovered:true}:{}),...(method==='multi-region'?{matchedColumns:r.matchedColumns,columnEvidence:r.columnEvidence}:{})};
   if(auto&&phases[i])e.phaseDifference=delta(offset);
   else if(auto){e.phaseRecoveredFromOverlap=true;phases[i]={y:g.top+mod(offset-g.top,g.pitch),recoveredFromOverlap:true}}
   alignments.push(e);
  }
  for(let k=0;k<rowCount;k++){const y=round(offset+k*g.pitch);if(y>=g.top&&y+g.icon_size<=g.bottom){if(!rows.has(k))rows.set(k,[]);rows.get(k).push([i,y])}}
 }
 if(rows.size!==rowCount)throw Error('incomplete row coverage');
 return collect(cv,images,g,count,occlusions,rows,alignments,phases,'legacy');
}
function collect(cv,images,g,count,occlusions,rows,alignments,phases,layoutStrategy){
 const rowCount=Math.ceil(count/5),top=i=>phases[i]?.top??g.top;
 const crops=[],observations=[],provenance=[],held=[];let observed=0;
 for(let row=0;row<rowCount;row++)for(let column=0;column<Math.min(5,count-row*5);column++){
  const x=g.xs[column],s=g.icon_size,slot=crops.length;
  const choices=rows.get(row).map(([image,y])=>({image,x,y,occluded:occlusions[image].some(([a,b,c,d])=>x<c&&x+s>a&&y<d&&y+s>b)}));observed+=choices.length;
  const clean=choices.filter(v=>!v.occluded).sort((a,b)=>Math.min(b.y-top(b.image),g.bottom-b.y-s)-Math.min(a.y-top(a.image),g.bottom-a.y-s)||a.image-b.image);
  const selected=clean[0]??null;
  if(!selected){held.push(slot);crops.push(null);observations.push([])}else{
   const v=selected,q=crop(cv,images[v.image],v.x,v.y,s);crops.push(q);
   observations.push(clean.map(v=>v===selected?q:crop(cv,images[v.image],v.x,v.y,s)));
  }
  provenance.push({slot,row,column,observations:choices,selected});
 }
 return {crops,observations,provenance,held,alignments,rowPhases:phases,layoutStrategy,observationCount:observed,autoRegister:false};
}
root.NuvellRecognitionRows=Object.freeze({phase,select,phaseOverlap,robustOverlap});
})(globalThis);
