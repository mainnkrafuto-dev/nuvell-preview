/* Shared capture controller. Recognition evidence is independent of presentation. */
(function(root){'use strict';
function mount(surface,options={}){
const $=id=>surface.getElementById(id),api=NuvellRecognitionReview,reader=NuvellRecognitionCount;
const product=options.product===true,scope=product?surface.querySelector('.capture-body'):document.body;
const importHost=options.submit||null,importSearch=options.search||null;
const params=product?new URLSearchParams('ncc=fft-contig&final=selective&initial=adaptive&coarse=simd-seeded&accept=bounded-boundary'):new URLSearchParams(location.search);
let stage='images',disposed=false,confirmedLimit=80,confirmedQuery='';
let originalPlan=null;const manualLabels=new Map();
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const geometry=Object.freeze({xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]});
const build='engine-metrics-50',nccParam=params.get('ncc'),nccBackend=['fft','fft-contig'].includes(nccParam)?nccParam:'opencv';const finalPolicy=params.get('final')==='selective'?'selective':'full';if(nccBackend!=='opencv'){const note=$('ncc-experiment');note.hidden=false;if(nccBackend==='fft-contig')note.textContent='FFT連続メモリアクセス実験（登録不可）';}if(finalPolicy==='selective')$('final-experiment').hidden=false;const initialPolicy=finalPolicy==='selective'&&params.get('initial')==='adaptive'?'adaptive':'full';if(initialPolicy==='adaptive')$('initial-experiment').hidden=false;const coarseParam=params.get('coarse'),coarseBackend=['simd','simd-seeded'].includes(coarseParam)?coarseParam:'js';if(coarseBackend!=='js'){const note=$('coarse-experiment');note.hidden=false;if(coarseBackend==='simd-seeded')note.textContent='粗照合SIMD先行評価実験：同一スコア・登録不可';}const acceptParam=params.get('accept'),acceptPolicy=['bounded','bounded-boundary'].includes(acceptParam)?acceptParam:'strict';if(acceptPolicy!=='strict'){const note=$('bounded-experiment');note.hidden=false;if(acceptPolicy==='bounded-boundary')note.textContent='順序絶対条件・属性境界救済実験（登録不可）';}let failureLog=null,reviewView=null,layoutHistory=[];
let frames=[],worker=null,controller=null,generation=0,busy=false,plan=null,report=null,reviewImages=[],reviewReferences={},read=null,selected=-1,drag=-1,startedAt=0,progressValue=null,progressTimer=null,confirmedOpen=true;
function status(s){$('progress').textContent=s}
function setStage(next){if(!product)return;stage=next;$('error').textContent='';$('capture-input').hidden=false;$('review').hidden=next!=='review';$('input-actions').hidden=false;$('review-actions').hidden=next!=='review';$('return-results').hidden=true;if(next==='review'){const top=$('review').getBoundingClientRect().top-scope.getBoundingClientRect().top+scope.scrollTop;scope.scrollTo({top,behavior:'instant'})}else scope.scrollTop=0;options.stage?.(next);controls()}
function controls(){
 const manual=$('count-wrap').hidden?null:Number($('count').value);
 $('run').disabled=(product&&!options.canStart?.())||busy||!!dragging||!frames.length||!read||read.status==='conflict'||(read.count===null&&(!Number.isInteger(manual)||manual<1||manual>2000));
 $('cancel').disabled=!busy;$('files').disabled=busy||!!dragging;$('count').disabled=busy;
 for(const b of $('frames').querySelectorAll('button'))b.disabled=busy;
 if(product){$('add-files').disabled=busy||!!dragging||!options.canStart?.();$('files').disabled=$('add-files').disabled;$('clear-files').hidden=!frames.length;$('clear-files').disabled=busy||!!dragging;$('return-results').hidden=true;if(plan)$('preview').disabled=busy||!!dragging||!options.canStart?.()||!api.summary(plan).canProceed;options.busy?.(busy||!!dragging)}
}
function clearReview(preserveLayoutHistory=false){resetFrameMeter();if(!preserveLayoutHistory){layoutHistory=[];failureLog=null;$('layout-log').hidden=true;}nameObserver?.disconnect();reviewView=null;plan=null;originalPlan=null;manualLabels.clear();report=null;reviewImages=[];reviewReferences={};confirmedOpen=true;confirmedLimit=80;confirmedQuery='';$('review').hidden=true;$('rows').replaceChildren();$('output').hidden=true;if(product&&stage==='review')setStage('images')}
function releaseFrames(){resetFrameMeter();for(const f of frames)URL.revokeObjectURL(f.url);frames=[];selected=-1;drag=-1;read=null}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const list=$('frames'),cards=new WeakMap();let dragging=null,dragRAF=0,frameMeter=null,lastMeterPaint=0;
// Draw the actual completed portion. No stroke dashes or moving mask.
const ringPath='M50 2 H92 A6 6 0 0 1 98 8 V206 A6 6 0 0 1 92 212 H8 A6 6 0 0 1 2 206 V8 A6 6 0 0 1 8 2 H50 Z';
const ringSegments=[
 ['line',50,2,92,2],['arc',92,8,-Math.PI/2],
 ['line',98,8,98,206],['arc',92,206,0],
 ['line',92,212,8,212],['arc',8,206,Math.PI/2],
 ['line',2,206,2,8],['arc',8,8,Math.PI],
 ['line',8,2,50,2]
];
const segmentLength=s=>s[0]==='line'?Math.hypot(s[3]-s[1],s[4]-s[2]):3*Math.PI;
const ringLength=ringSegments.reduce((sum,s)=>sum+segmentLength(s),0);
function partialRing(progress){
 const p=Math.max(0,Math.min(1,progress));if(p===1)return ringPath;
 let remaining=ringLength*p,d='M50 2';
 for(const s of ringSegments){
  if(remaining<=1e-8)break;
  const length=segmentLength(s),fraction=Math.min(1,remaining/length);
  if(s[0]==='line'){d+=' L'+(s[1]+(s[3]-s[1])*fraction).toFixed(5)+' '+(s[2]+(s[4]-s[2])*fraction).toFixed(5)}
  else{const angle=s[3]+Math.PI/2*fraction;d+=' A6 6 0 0 1 '+(s[1]+6*Math.cos(angle)).toFixed(5)+' '+(s[2]+6*Math.sin(angle)).toFixed(5)}
  remaining-=length
 }
 return d
}
const attributeColors=Object.freeze({'火':'#f27676','水':'#65b8fa','木':'#83d39a','光':'#f4d368','闇':'#ba91f4'});
const ringBands=new WeakMap();
function ringSlice(from,to){
 let d='',offset=0;
 for(const s of ringSegments){
  const len=segmentLength(s),a=Math.max(0,from*ringLength-offset),b=Math.min(len,to*ringLength-offset);offset+=len;
  if(b<=a)continue;
  const point=t=>{if(s[0]==='line')return [s[1]+(s[3]-s[1])*t,s[2]+(s[4]-s[2])*t];const angle=s[3]+Math.PI/2*t;return [s[1]+6*Math.cos(angle),s[2]+6*Math.sin(angle)]};
  const xy=q=>q.map(v=>v.toFixed(5)).join(' ');
  if(!d)d='M'+xy(point(a/len));
  d+=(s[0]==='line'?' L':' A6 6 0 0 1 ')+xy(point(b/len));
 }
 return d
}
function syncRead(){if(read)read={...read,readings:frames.map(f=>f.reading)}}
function insertFrame(from,to){if(from===to||!frames[from]||to<0||to>=frames.length)return;const [f]=frames.splice(from,1);frames.splice(to,0,f);syncRead();drawFrames(true)}
function animateCards(before,except){if(reduced())return;for(const f of frames){if(f===except)continue;const card=cards.get(f),old=before.get(f);if(!card||old===undefined)continue;const dx=old-card.getBoundingClientRect().left;if(Math.abs(dx)>1){card.getAnimations().forEach(a=>a.cancel());card.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0)'}],{duration:190,easing:'cubic-bezier(.2,.8,.2,1)'})}}}
function drawFrames(animated=false){
 const left=list.scrollLeft,before=new Map(frames.filter(f=>cards.has(f)).map(f=>[f,cards.get(f).getBoundingClientRect().left]));
 if(animated)for(const f of frames)cards.get(f)?.getAnimations().forEach(a=>a.cancel());
 const keep=new Set();
 frames.forEach((f,i)=>{
  let card=cards.get(f);
  if(!card){
   card=el('div');card.className='frame';
   const b=el('button');b.type='button';b.className='frame-pick';
   const img=el('img');img.src=f.url;img.draggable=false;b.append(img,el('span'));
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 214');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');svg.classList.add('frame-ring');
   for(const cls of ['ring-track','ring-value']){const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',cls==='ring-track'?ringPath:partialRing(0));path.setAttribute('class',cls);if(cls==='ring-value')path.style.visibility='hidden';svg.append(path)}b.append(svg);card.append(b);
   b.onclick=()=>{if(dragging||busy)return;$('zoom-image').src=f.url;$('zoom-dialog').showModal()};
   const handle=el('button','⠿ 並び替え');handle.type='button';handle.className='zoom drag-handle';handle.onpointerdown=e=>beginDrag(e,f);handle.onkeydown=e=>{if(busy||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const i=frames.indexOf(f),j=i+(e.key==='ArrowLeft'?-1:1);if(j>=0&&j<frames.length){insertFrame(i,j);clearReview();centerFrame(f);handle.focus({preventScroll:true})}};card.append(handle);
   const remove=el('button','×');remove.type='button';remove.className='frame-remove';remove.onclick=()=>removeFrame(frames.indexOf(f));card.append(remove);cards.set(f,card)
  }
  card.querySelector('.frame-pick').setAttribute('aria-label',(i+1)+'枚目を拡大');card.querySelector('img').alt='スクショ '+(i+1);card.querySelector('.frame-pick span').textContent=i+1;
  card.querySelector('.drag-handle').setAttribute('aria-label',(i+1)+'枚目を並び替え');card.querySelector('.frame-remove').setAttribute('aria-label',(i+1)+'枚目を削除');
  keep.add(card);if(list.children[i]!==card)list.insertBefore(card,list.children[i]??null)
 });
 for(const card of [...list.children])if(!keep.has(card))card.remove();
 list.scrollLeft=left;if(animated)animateCards(before,dragging?.f);
 $('frame-hint').textContent='';controls()
}
function centerFrame(f){const card=cards.get(f);if(!card)return;const a=list.getBoundingClientRect(),b=card.getBoundingClientRect();list.scrollTo({left:list.scrollLeft+b.left+b.width/2-a.left-a.width/2,behavior:reduced()?'instant':'smooth'})}
function beginDrag(e,f){if(busy||dragging||e.button!==0)return;e.preventDefault();const card=cards.get(f);card.getAnimations().forEach(a=>a.cancel());dragging={f,id:e.pointerId,x:e.clientX,startX:e.clientX,startY:e.clientY,origin:e.clientX-card.getBoundingClientRect().left,order:frames.slice(),activated:false};list.setPointerCapture(e.pointerId);controls()}
function dragTick(){
 if(!dragging)return;const d=dragging,a=list.getBoundingClientRect();const edge=30,dx=d.x<a.left+edge?-Math.min(12,(a.left+edge-d.x)/3):d.x>a.right-edge?Math.min(12,(d.x-a.right+edge)/3):0;if(dx)list.scrollLeft+=dx;
 const i=frames.indexOf(d.f),card=cards.get(d.f);card.style.transform='';let to=i;
 const mid=d.x-d.origin+card.offsetWidth/2;
 for(let j=0;j<frames.length;j++){if(j===i)continue;const other=cards.get(frames[j]),x=list.getBoundingClientRect().left+other.offsetLeft-list.scrollLeft+other.offsetWidth/2;if(j<i&&mid<x){to=j;break}if(j>i&&mid>x)to=j}
 if(to!==i)insertFrame(i,to);
 card.style.transform='translateX('+(d.x-d.origin-card.getBoundingClientRect().left)+'px) scale(1.025)';
 dragRAF=requestAnimationFrame(dragTick)
}
function finishDrag(e){if(!dragging||e.pointerId!==dragging.id)return;const d=dragging,f=d.f,card=cards.get(f),x=card.getBoundingClientRect().left;cancelAnimationFrame(dragRAF);dragging=null;card.style.transform='';card.classList.remove('held');list.classList.remove('dragging');if(list.hasPointerCapture(e.pointerId))list.releasePointerCapture(e.pointerId);const changed=d.activated&&frames.some((v,i)=>v!==d.order[i]);if(changed&&e.type!=='pointerup'){frames=d.order;syncRead();drawFrames(false)}else if(changed){clearReview();endProgress()}for(const v of frames)cards.get(v)?.getAnimations().forEach(a=>a.cancel());if(d.activated&&!reduced())card.animate([{transform:'translateX('+(x-card.getBoundingClientRect().left)+'px)'},{transform:'translateX(0)'}],{duration:180,easing:'ease-out'});controls()}
list.addEventListener('pointermove',e=>{if(dragging&&e.pointerId===dragging.id){e.preventDefault();const d=dragging;d.x=e.clientX;if(!d.activated&&Math.abs(e.clientX-d.startX)>=8){d.activated=true;list.classList.add('dragging');cards.get(d.f).classList.add('held');dragTick()}}},{passive:false});for(const event of ['pointerup','pointercancel','lostpointercapture'])list.addEventListener(event,finishDrag);
const contextMenu=e=>{if(!e.target.closest('input,textarea'))e.preventDefault()};surface.addEventListener('contextmenu',contextMenu);
function paintRing(card,p,bands=null,total=0){
 const path=card.querySelector('.ring-value'),last=Number(card.dataset.ringProgress??-1),svg=path.parentNode;
 if(p===0)ringBands.delete(card);
 else if(Array.isArray(bands)&&total>0)ringBands.set(card,bands.map(b=>[b[0],b[1]/total]));
 const colors=ringBands.get(card)||[],signature=JSON.stringify(colors);
 if(p===last&&card.dataset.ringBands===signature)return;
 card.dataset.ringProgress=String(p);card.dataset.ringBands=signature;
 path.setAttribute('d',partialRing(p));path.style.visibility=p>0?'visible':'hidden';
 for(const old of svg.querySelectorAll('.ring-segment'))old.remove();
 if(!colors.length){path.style.removeProperty('stroke');return}
 path.style.stroke='transparent';
 let from=0;
 function segment(to,element){if(to<=from+1e-9)return;const part=document.createElementNS(svg.namespaceURI,'path');part.setAttribute('class','ring-segment');part.setAttribute('d',ringSlice(from,to));part.setAttribute('stroke',attributeColors[element]||'#a99bb9');part.setAttribute('data-element',element||'');svg.append(part);from=to}
 for(const [element,amount] of colors){segment(Math.min(p,from+amount),element);if(from>=p)break}
 if(from<p)segment(p,null)
}
function resetFrameMeter(){frameMeter=null;lastMeterPaint=0;list.classList.remove('processing');for(const f of frames){const c=cards.get(f);if(c){c.classList.remove('waiting','active','done');paintRing(c,0)}}}
function completeFrameMeter(){
 frameMeter=null;lastMeterPaint=0;list.classList.remove('processing');
 for(const f of frames){const c=cards.get(f);if(c){c.classList.remove('waiting','active');c.classList.add('done');paintRing(c,1)}}
}
function frameProgress(key,done,total,active,source=frames,bands=null){
 if(!Array.isArray(total)||total.length!==source.length||!Array.isArray(done)||done.length!==source.length)return;
 const now=performance.now(),previous=frameMeter,newStage=!previous||previous.key!==key,changed=newStage||previous.active!==active;
 if(newStage){resetFrameMeter()}
 // A completed card may never regress within the same pass. This also
 // prevents a late or partial progress event from wiping its outline.
 const next=source.map((f,i)=>{const old=newStage?0:Number(cards.get(f)?.dataset.ringProgress??0);return Math.max(old,total[i]>0?Math.min(1,Math.max(0,done[i]/total[i])):0)});
 const completion=source.some((f,i)=>next[i]===1&&Number(cards.get(f)?.dataset.ringProgress??0)!==1);
 if(!changed&&!completion&&now-lastMeterPaint<125&&active!==null)return;
 lastMeterPaint=now;frameMeter={key,active};list.classList.add('processing');
 for(let i=0;i<source.length;i++){const card=cards.get(source[i]);if(!card)continue;const n=total[i],p=next[i];card.classList.toggle('waiting',n>0&&p<1&&i!==active);card.classList.toggle('active',n>0&&p<1&&i===active);card.classList.toggle('done',p===1);paintRing(card,p,bands?.[i],n)}
 if(changed&&active!==null&&source[active])centerFrame(source[active])
}
function preparationMeter(i,complete,key='画像読み込み'){const total=frames.map(()=>1),done=frames.map((_,j)=>j<i||j===i&&complete?1:0);frameProgress(key,done,total,complete?(i+1<frames.length?i+1:null):i)}
function closeZoom(){$('zoom-dialog').close();$('zoom-image').removeAttribute('src')}
$('zoom-close').onclick=closeZoom;$('zoom-image').onclick=closeZoom;$('zoom-dialog').onclose=()=>{$('zoom-image').removeAttribute('src')};
async function removeFrame(i){
 if(busy||!frames[i])return;
 const [f]=frames.splice(i,1);URL.revokeObjectURL(f.url);selected=-1;clearReview();endProgress();read=null;$('count').value='';$('count-wrap').hidden=true;$('count-status').textContent='';$('error').textContent='';
 const token=++generation;busy=true;drawFrames();
 try{if(frames.length)await prepareImages(token);else status('')}catch(e){if(token===generation){read=null;$('error').textContent=e.message;status('')}}finally{if(token===generation){busy=false;controls()}}
}
function labelPixels(im){
 // Read the small native-resolution label crop, then normalize using
 // deterministic area averaging, independent of browser resize quality.
 const sx=im.naturalWidth/707,sy=im.naturalHeight/1536,X=350,Y=1293,W=317,H=37;
 const x0=Math.floor(X*sx),y0=Math.floor(Y*sy),x1=Math.ceil((X+W)*sx),y1=Math.ceil((Y+H)*sy);
 const canvas=el('canvas');canvas.width=x1-x0;canvas.height=y1-y0;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,x0,y0,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
 const d=ctx.getImageData(0,0,canvas.width,canvas.height).data,out=new Uint8Array(W*H*3);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const l=(X+x)*sx-x0,r=(X+x+1)*sx-x0,t=(Y+y)*sy-y0,b=(Y+y+1)*sy-y0,s=[0,0,0];let weight=0;
  for(let j=Math.floor(t);j<Math.ceil(b);j++)for(let i=Math.floor(l);i<Math.ceil(r);i++){
   if(i<0||j<0||i>=canvas.width||j>=canvas.height)continue;
   const w=Math.max(0,Math.min(r,i+1)-Math.max(l,i))*Math.max(0,Math.min(b,j+1)-Math.max(t,j)),p=(j*canvas.width+i)*4;weight+=w;
   for(let c=0;c<3;c++)s[c]+=d[p+c]*w;
  }for(let c=0;c<3;c++)out[(y*W+x)*3+c]=Math.round(s[c]/weight);
 }
 canvas.width=canvas.height=1;return out;
}
function nativeRGB(im){
 const W=707,H=1536,w=im.naturalWidth,h=im.naturalHeight,sx=w/W,sy=h/H,out=new Uint8Array(W*H*3),c=el('canvas');c.width=w;
 const weights=Array.from({length:W},(_,x)=>{const l=x*sx,r=(x+1)*sx,a=[];for(let i=Math.floor(l);i<Math.ceil(r)&&i<w;i++)a.push([i,Math.min(r,i+1)-Math.max(l,i)]);return a});
 try{for(let y0=0;y0<H;y0+=64){
  const end=Math.min(H,y0+64),top=Math.floor(y0*sy),bottom=Math.min(h,Math.ceil(end*sy));c.height=bottom-top;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,top,w,bottom-top,0,0,w,bottom-top);
  const data=ctx.getImageData(0,0,w,bottom-top).data;
  for(let y=y0;y<end;y++){const t=y*sy,b=(y+1)*sy;for(let x=0;x<W;x++){let a=0,g=0,z=0,weight=0;for(let j=Math.floor(t);j<Math.ceil(b)&&j<h;j++){const wy=Math.min(b,j+1)-Math.max(t,j);for(const [i,wx] of weights[x]){const q=((j-top)*w+i)*4,k=wx*wy;a+=data[q]*k;g+=data[q+1]*k;z+=data[q+2]*k;weight+=k}}const k=(y*W+x)*3;out[k]=Math.round(a/weight);out[k+1]=Math.round(g/weight);out[k+2]=Math.round(z/weight)}}
 }}finally{c.width=c.height=1}return out
}
// Compare numerical signal by vertical BOX band. Do not replace a good
// original with an empty/partially blank Safari canvas readback.
function frameSignal(rgb){
 const bands=[];for(let y=492;y<1361;y+=64){let n=0;for(let yy=y;yy<Math.min(y+64,1361);yy+=8)for(let x=40;x<665;x+=8){const p=(yy*707+x)*3;if(Math.max(rgb[p],rgb[p+1],rgb[p+2])>24)n++}bands.push(n)}return bands
}
function usableReplacement(before,after){
 if(!(after instanceof Uint8Array)||after.length!==707*1536*3)return false;
 const a=frameSignal(before),b=frameSignal(after);
 return b.some(n=>n>20)&&a.every((n,i)=>n<20||b[i]>=n*.2)
}
async function decode(f,native=false,fresh=false){
 const im=new Image(),source=fresh?URL.createObjectURL(f.file):f.url;
 try{im.src=source;await im.decode();const {naturalWidth:w,naturalHeight:h}=im;
 if(!w||!h||w*h>20000000||Math.abs(w/h-707/1536)>.006)throw Error('未対応のスクショ比率：'+f.file.name);
 if(native)return {width:707,height:1536,rgb:nativeRGB(im),labelRgb:labelPixels(im)};
 const c=el('canvas');c.width=707;c.height=1536;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('画像を読み込めません');
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,c.width,c.height);
 const d=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3);
 for(let i=0,j=0;i<d.length;i+=4){rgb[j++]=d[i];rgb[j++]=d[i+1];rgb[j++]=d[i+2]}
 c.width=c.height=1;return {width:707,height:1536,rgb,labelRgb:labelPixels(im)}
 }finally{if(fresh){im.removeAttribute('src');URL.revokeObjectURL(source)}}
}
function countPreview(){
 const f=frames.find(x=>x.image?.labelRgb);
 if(!f)return;
 const c=$('count-image'),ctx=c.getContext('2d'),q=f.image.labelRgb,im=ctx.createImageData(317,37);
 for(let i=0,j=0;i<q.length;i+=3,j+=4){im.data[j]=q[i];im.data[j+1]=q[i+1];im.data[j+2]=q[i+2];im.data[j+3]=255}ctx.putImageData(im,0,0)
}
async function prepareImages(token){
 for(let i=0;i<frames.length;i++){const f=frames[i];status('画像を確認中 '+(i+1)+' / '+frames.length);preparationMeter(i,false);const image=f.image?.rgb?.byteLength&&f.image.labelRgb?f.image:await decode(f);if(token!==generation)return false;f.image=image;preparationMeter(i,true)}
 resetFrameMeter();list.scrollTo({left:0,behavior:'instant'});read=reader.batch(frames.map(f=>f.image));frames.forEach((f,i)=>f.reading=read.readings[i]);
 $('count-wrap').hidden=read.status==='conflict'||read.count!==null;
 $('count').value=read.count??'';
 $('count-status').textContent=read.status==='conflict'?'画像ごとに表示個体数が違います。画像を選び直してください。':read.count!==null?frames.length+'枚 / '+read.count+'体':product?frames.length+'枚 / 個体数を入力':'表示個体数を読み取れませんでした。下の画像を見て入力してください。';
 if(read.status==='conflict')$('error').textContent='異なる絞り込みの画像が混在しています';
 if(!$('count-wrap').hidden)countPreview();status('');return true;
}
async function manifest(signal){const r=await fetch('./catalog/terminal-candidate/manifest.json',{cache:'no-store',signal});if(!r.ok)throw Error('カタログを読み込めません');const m=await r.json();if(m.schema!==1||!m.contentRevision||!Array.isArray(m.activeDexNos))throw Error('カタログが不正です');return m}
const phases={'asset-load':'認識データを取得中','wasm-init':'認識を準備中','row-alignment':'画像の重複を整理中','attribute-first':'キャラクターを認識中','attribute-probe':'属性を確認中','boundary-range':'属性境界を確認中','boundary-verify':'属性境界を再確認中','initial':'初回照合','range':'前後のキャラクターを照合中','final':'最終確認中','fallback':'属性を再確認中','review-images':'候補画像を準備中'};
function timeLabel(seconds){return seconds<60?Math.ceil(seconds)+'秒':Math.ceil(seconds/60)+'分'}
function drawProgress(){
 const elapsed=Math.max(0,(performance.now()-startedAt)/1000),p=progressValue;
 $('elapsed').textContent='経過 '+timeLabel(elapsed);
 $('progress-percent').textContent=p===null?'計測中':Math.floor(p*100)+'%（目安）';
 $('progress-fill').style.width=p===null?'28%':(p*100)+'%';
 $('progress-track').classList.toggle('indeterminate',p===null);
 $('eta').textContent=p!==null&&p>=.12&&p<1&&elapsed>=4?'残り 約'+timeLabel(elapsed*(1-p)/p):p===1?'完了':'残り時間を計算中';
}
function beginProgress(){startedAt=performance.now();progressValue=null;$('progress-panel').hidden=false;$('progress-panel').classList.add('running');clearInterval(progressTimer);progressTimer=setInterval(drawProgress,1000);drawProgress()}
function endProgress(ok=false){if(ok)completeFrameMeter();else resetFrameMeter();clearInterval(progressTimer);progressTimer=null;$('progress-panel').classList.remove('running');if(ok){progressValue=1;drawProgress()}else $('progress-panel').hidden=true}
function progress(m){
 status((phases[m.phase]||'認識中')+(m.element?' / '+m.element+'属性':'')+(Number.isInteger(m.done)?' '+m.done+' / '+m.total:''));
 if(m.phase==='fallback'){progressValue=null}
 else if(Number.isFinite(m.overall))progressValue=Math.max(progressValue??0,Math.min(.99,m.overall));
 else if(m.phase==='attribute-probe'&&Number.isFinite(m.done)&&m.total){const k=['火','水','木','光','闇'].indexOf(m.element);progressValue=.08+.34*(Math.max(0,k)+m.done/m.total)/5}
 else if(m.phase==='review-images'&&m.total)progressValue=.94+.05*m.done/m.total;
 drawProgress()
}
function stop(){endProgress();++generation;controller?.abort();controller=null;worker?.terminate();worker=null;busy=false;for(const f of frames)f.image=null;controls()}
function thumbnail(q,size,cls,alt){
 if(!(q instanceof Uint8Array)||q.length!==size*size*3){const empty=el('span','画像なし');empty.className='missing-thumb';return empty}
 const c=el('canvas');c.width=c.height=size;c.className=cls;c.setAttribute('role','img');c.setAttribute('aria-label',alt);
 const ctx=c.getContext('2d'),im=ctx.createImageData(size,size);for(let i=0,j=0;i<q.length;i+=3,j+=4){im.data[j]=q[i];im.data[j+1]=q[i+1];im.data[j+2]=q[i+2];im.data[j+3]=255}ctx.putImageData(im,0,0);return c
}
const validSource=slot=>reviewImages[slot] instanceof Uint8Array&&reviewImages[slot].length===106*106*3;
const validReference=n=>reviewReferences[n] instanceof Uint8Array&&[64*64*3,120*120*3].includes(reviewReferences[n].length);
const sourceThumbnail=slot=>thumbnail(reviewImages[slot],106,'source-thumb','スクショのキャラクター');
const referenceThumbnail=n=>thumbnail(reviewReferences[n],reviewReferences[n]?.length===120*120*3?120:64,'reference-thumb','候補キャラクターの画像');
const name=n=>manualLabels.get(n)?.name||report?.reviewLabels?.[n]?.name||'No. '+n;
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'word'}):null;
const graphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
const nameValues=new WeakMap(),nameWidths=new WeakMap(),measure=el('canvas').getContext('2d');
function nameNode(value){const strong=el('strong',value);strong.className='character-name';nameValues.set(strong,value);return strong}
function wrapName(node){
 const value=nameValues.get(node),width=node.clientWidth;if(!value||!width||!measure)return;
 const style=getComputedStyle(node),font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily,key=width+':'+font;
 if(nameWidths.get(node)===key)return;nameWidths.set(node,key);measure.font=font;
 // Do not insert breaks at all when the entire name fits.
 if(measure.measureText(value).width<=width){node.textContent=value;return}
 const gs=graphemes?[...graphemes.segment(value)].map(x=>x.segment):Array.from(value),n=gs.length;
 const boundaries=new Set(segmenter?[...segmenter.segment(value)].map(x=>x.index):[]),offset=[0];
 for(const g of gs)offset.push(offset.at(-1)+g.length);
 const quoteDepth=[0];let depth=0;
 for(const g of gs){if('「『｢（【〔〈《('.includes(g))depth++;if('」』｣）】〕〉》)'.includes(g))depth=Math.max(0,depth-1);quoteDepth.push(depth)}
 const dp=Array(n+1).fill(null);dp[n]={lines:0,cost:0,next:n};
 for(let i=n-1;i>=0;i--)for(let j=i+1;j<=n;j++){
  const line=gs.slice(i,j).join('').trim();if(!line)continue;
  const measured=measure.measureText(line).width;if(measured>width&&j>i+1)break;
  const tail=dp[j];if(!tail)continue;
  const space=/^\s+$/u.test(gs[j-1])||/^\s+$/u.test(gs[j]||'');
  const penalty=j===n?0:(space?0:boundaries.has(offset[j])?10:30)+(quoteDepth[j]>0?60:0)+('」』｣）】〕〉》)、。！？'.includes(gs[j])&&gs[j]?100:0)+('「『｢（【〔〈《('.includes(gs[j-1])?100:0);
  const cost=tail.cost+penalty+(j===n?0:(width-Math.min(width,measured))/Math.max(width,1)),lines=tail.lines+1;
  if(!dp[i]||lines<dp[i].lines||lines===dp[i].lines&&cost<dp[i].cost)dp[i]={lines,cost,next:j};
 }
 if(!dp[0]){node.textContent=value;return}
 const parts=[];for(let i=0;i<n;){const j=dp[i]?.next??n;const line=gs.slice(i,j).join('').trim();if(line)parts.push(line);i=j}
 node.replaceChildren(...parts.flatMap((line,i)=>i?[document.createElement('br'),document.createTextNode(line)]:[document.createTextNode(line)]));
}
const nameObserver=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{for(const entry of entries)wrapName(entry.target)}):null;
function layoutNames(added){for(const card of added)for(const node of card.querySelectorAll('.character-name')){wrapName(node);nameObserver?.observe(node)}}
function detachCard(card){for(const node of card.querySelectorAll('.character-name'))nameObserver?.unobserve(node);card.remove()}
function identity(n){const box=el('div');box.className='identity';box.append(nameNode(n===null?'候補なし':report?.reviewLabels?.[n]?.name||'名称不明'));if(n!==null){const no=el('small','No. '+n);no.className='dex';box.append(no)}return box}
function reason(slot){
 const r=report.results[slot],rs=r?.reasons||[];
 if(rs.some(s=>s.includes('occluded')))return '画像が重なっていて読み取れません';
 if(rs.some(s=>s.includes('attribute')||s.includes('boundary')))return '属性または境界を特定できません';
 if(rs.some(s=>s.includes('order')||s.includes('range_image')))return '前後の並び順と認識結果が一致しません';
 if(rs.some(s=>s.includes('disagreement')))return '初回と最終確認の候補が一致しません';
 if(rs.some(s=>s.includes('ambiguous')))return '似たキャラとの一致度の差が不足';
 if(rs.some(s=>s.includes('weak')))return '画像の一致度が不足';
 return '認識結果を確認してください'
}
function correctionButton(x){
 const b=el('button',x.manualTarget?'修正・戻す':'別のキャラに修正');b.type='button';b.className='manual-correct';b.onclick=()=>openCorrection(x);return b
}
function openCorrection(x){
 if(!importSearch||!plan||busy)return;
 const dialog=el('dialog'),header=el('div'),q=el('input'),list=el('div'),hint=el('p'),close=el('button','閉じる');
 dialog.className='manual-picker';header.className='row';header.append(sourceThumbnail(x.slot),el('strong','登録するキャラを選択'),close);dialog.append(header);if(product){const current=el('p','現在の登録先：'+(x.target?name(x.target)+'（No. '+x.target+'）':'未確定'));current.className='current-target';dialog.append(current)}
 if(!validSource(x.slot))dialog.append(el('p','元画像の切り出しがありません。BOXの'+(x.slot+1)+'体目を元のスクショで確認してください。'));
 if(!product)dialog.append(el('p','最終進化形態を選んでください。ここでの選択は手動確認として登録されます。'));
 q.type='search';q.placeholder='キャラ名・図鑑No.';q.setAttribute('aria-label','修正キャラ検索');list.className='manual-list';hint.setAttribute('role','status');dialog.append(q,hint,list);let chosen=null;const apply=el('button','このキャラに変更');if(product){apply.className='primary';apply.disabled=true;dialog.append(apply);apply.onclick=()=>{if(!chosen)return;manualLabels.set(chosen.dexNo,chosen);plan=api.correct(plan,x.slot,chosen.dexNo,new Set([chosen.dexNo]));dialog.close();render()}}
 if(product&&!x.manualTarget&&x.recognitionAudited&&x.choices.length>1){const choices=el('div');choices.className='choices';for(const n of x.choices){const b=el('button');b.className='choice';b.append(referenceThumbnail(n),identity(n),branchCount(n,x.slot));b.setAttribute('aria-pressed',String(x.target===n));b.disabled=!validReference(n);b.onclick=()=>{plan=api.change(plan,x.slot,'choose',n);dialog.close();render()};choices.append(b)}dialog.append(choices)}
 if(x.manualTarget){const reset=el('button','認識時の結果に戻す');reset.onclick=()=>{plan=api.resetCorrection(plan,originalPlan,x.slot);dialog.close();render()};dialog.append(reset)}
 close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 function draw(){
  list.replaceChildren();chosen=null;if(product)apply.disabled=true;if(!q.value.trim()){hint.textContent='名前または図鑑No.を入力してください';return}
  let found;try{found=importSearch(q.value,plan.revision)}catch(e){hint.textContent=e.message;return}
  hint.textContent=found.length?found.length+'件（最大80件表示）':'該当キャラがいません';
  for(const row of found){
   const button=el('button');button.className='manual-choice';const icon=el('img');icon.alt='';icon.loading='lazy';if(row.icon){icon.src=row.icon;icon.onerror=()=>icon.removeAttribute('src')}const label=el('span');label.append(el('strong',row.name),el('small','No. '+row.dexNo+' / '+(row.formation||'')+' / '+(row.element||'')));button.append(icon,label);
   button.onclick=()=>{if(product){chosen=row;for(const item of list.children)item.setAttribute('aria-pressed',String(item===button));apply.disabled=false;return}if(!confirm(row.name+'（No. '+row.dexNo+'）を登録先にしますか？'))return;manualLabels.set(row.dexNo,row);plan=api.correct(plan,x.slot,row.dexNo,new Set(found.map(v=>v.dexNo)));dialog.close();render()};list.append(button)
  }
 }
 q.oninput=draw;draw();scope.append(dialog);dialog.showModal();if(product)for(const n of dialog.querySelectorAll('.choice .character-name'))wrapName(n);
}
function updateBranchCount(node,n,slot){
 const existing=options.ownedCount?.(n)||0,selected=plan.slots.filter(v=>v.slot!==slot&&v.confirmed&&!v.excluded&&v.target===n).length;
 node.replaceChildren(el('span','登録済 '+existing+'体'),el('span','今回検出 '+selected+'体'));
}
function branchCount(n,slot){
 const node=el('small');node.className='branch-count';node.dataset.target=String(n);updateBranchCount(node,n,slot);return node
}
function compareCard(x){
 const section=el('section');section.className='result-card';section.dataset.slot=x.slot;section.dataset.sourceDex=x.sourceDexNo??'';
 const recognition=!x.recognitionAudited,heading=el('p',recognition?reason(x.slot):x.choices.length>1?'進化先を選択':'登録先を特定できません');heading.className='review-reason';section.append(heading);
 const comparison=el('div');comparison.className='comparison';
 const original=el('div');original.className='compare-side';original.append(el('small','スクショ'),sourceThumbnail(x.slot));comparison.append(original);
 const candidate=el('div');candidate.className='compare-side candidate';candidate.append(el('small',x.recognitionAudited?'認識候補':'参考候補'),referenceThumbnail(x.sourceDexNo),identity(x.sourceDexNo));comparison.append(candidate);section.append(comparison);
 if(x.choices.length>1){const label=el('p','進化先');label.className='review-reason';section.append(label);const choices=el('div');choices.className='choices';
  for(const n of x.choices){const b=el('button');b.type='button';b.className='choice';b.setAttribute('aria-label',name(n)+' No. '+n);b.append(referenceThumbnail(n),identity(n));if(product&&options.ownedCount)b.append(branchCount(n,x.slot));b.setAttribute('aria-pressed',String(x.target===n));b.disabled=!validReference(n);b.onclick=()=>{if(!validReference(n))return;plan=api.change(plan,x.slot,x.recognitionAudited?'choose':'select',n);render()};choices.append(b)}section.append(choices)}
 else if(x.target!==null&&x.target!==x.sourceDexNo){const target=el('div');target.className='target-row';target.append(el('small','登録先'),referenceThumbnail(x.target),identity(x.target));section.append(target)}
 if(recognition&&x.target!==null){const b=el('button','候補と一致している');b.type='button';b.className='confirm-candidate';const comparable=()=>validSource(x.slot)&&validReference(x.sourceDexNo)&&(x.target===x.sourceDexNo||validReference(x.target));b.disabled=!comparable();b.onclick=()=>{if(!comparable())return;plan=api.change(plan,x.slot,'confirm');render()};section.append(b)}
 if(recognition){const hint=el('small','一致しない場合は確認せず、そのままにしてください。');hint.className='review-hint';section.append(hint)}
 if(importSearch)section.append(correctionButton(x));
 return section
}
function confirmedCard(x){
 if(product){const card=el('button');card.type='button';card.className='confirmed-card';card.dataset.slot=x.slot;card.dataset.sourceDex=x.sourceDexNo??'';card.setAttribute('aria-label',name(x.target)+' No. '+x.target+' 登録先を確認・修正');card.append(sourceThumbnail(x.slot));if(x.target!==x.sourceDexNo){const from=el('small',name(x.sourceDexNo));from.className='registration-name';const label=el('small','登録先');label.className='target-label';card.append(from,label);if(validReference(x.target)){const thumb=referenceThumbnail(x.target);thumb.classList.add('target-thumb');card.append(thumb)}}card.append(nameNode(name(x.target)));const no=el('small','No. '+x.target);no.className='dex';card.append(no);if(x.manualTarget){const label=el('small','手動確認');label.className='manual-mark';card.append(label)}card.onclick=()=>openCorrection(x);return card}
 const card=el('div');card.className='confirmed-card';card.dataset.slot=x.slot;card.dataset.sourceDex=x.sourceDexNo??'';card.append(sourceThumbnail(x.slot),x.manualTarget?nameNode(name(x.target)):identity(x.sourceDexNo));if(x.manualTarget){const no=el('small','No. '+x.target+' / 手動確認');no.className='dex';card.append(no)}if(x.boundedAcceptance&&!importHost){card.append(referenceThumbnail(x.sourceDexNo),el('small','条件付き救済'))}if(!x.manualTarget&&x.target!==x.sourceDexNo){const label=el('small','登録先：'+name(x.target));label.className='dex registration-name';card.append(label)}if(importSearch)card.append(correctionButton(x));return card
}
// Models from Review.change are immutable: unchanged slots retain identity.
// Preserve the DOM and Canvas of every unchanged card. Only a changed slot
// can require a new thumbnail or name layout.
function view(){
 if(reviewView)return reviewView;
 const pending=el('div'),ph=el('h3'),confirmed=el('div'),ch=el('h3'),grid=el('div'),rescued=el('div'),rh=el('h3'),rg=el('div');rescued.className='confirmed';rg.className='confirmed-grid';rescued.append(rh,rg);
 pending.className='result-group pending-group';confirmed.className='confirmed';grid.className='confirmed-grid';
 pending.append(ph);confirmed.append(ch);let more=null;if(product){const search=el('input');search.type='search';search.placeholder='確定済みのキャラ名・No.で検索';search.setAttribute('aria-label','確定済みキャラ検索');search.className='confirmed-search';search.value=confirmedQuery;search.oninput=()=>{confirmedQuery=search.value;confirmedLimit=80;render()};more=el('button','さらに表示');more.className='confirmed-more';more.onclick=()=>{confirmedLimit+=80;render()};confirmed.append(search,grid,more);confirmed.ontoggle=()=>{if(!disposed&&plan&&reviewView?.confirmed===confirmed)render()}}else confirmed.append(grid);
 return reviewView={pending,ph,confirmed,ch,grid,rescued,rh,rg,more,nodes:new WeakMap()}
}
function reconcileCards(container,models,header,make,v,added){
 const desired=models.map(x=>{let node=v.nodes.get(x);if(!node){node=make(x);v.nodes.set(x,node)}return node}),wanted=new Set(desired);
 for(const node of [...container.children])if(node!==header&&!wanted.has(node))detachCard(node);
 let cursor=header?header.nextElementSibling:container.firstElementChild;
 for(const node of desired){
  if(node===cursor){cursor=cursor.nextElementSibling;continue}
  if(node.parentNode!==container)added.push(node);
  container.insertBefore(node,cursor)
 }
}
function render(){
 const s=api.summary(plan),branch=plan.slots.filter(x=>!x.excluded&&!x.confirmed&&x.recognitionAudited&&x.choices.length>1).length,uncertain=s.pending-branch;
 $('stats').textContent='全 '+s.total+' 体 / 確定 '+s.ready+' / 進化先選択 '+branch+' / 要認識確認 '+uncertain;if(product){$('stat-total').textContent=s.total;$('stat-ready').textContent=s.ready;$('stat-pending').textContent=s.pending;$('review-message').textContent='';$('preview').textContent=s.pending?'残り '+s.pending+'体を確認':'登録内容を確認';}
 if(report?.boundedAcceptance&&!importHost)$('stats').textContent+=' / 条件付き救済 '+report.boundedAcceptance.promoted+'体';$('preview').disabled=!s.canProceed||(product&&!options.canStart?.());$('output').hidden=true;
 const v=view(),pending=plan.slots.filter(x=>!x.confirmed&&!x.excluded),ready=plan.slots.filter(x=>x.confirmed&&!x.excluded),added=[],rows=$('rows');
 v.ph.textContent='確認が必要 · '+pending.length+'体';v.ch.textContent='確定済み · '+ready.length+'体';
 const rescued=importHost?[]:ready.filter(x=>x.boundedAcceptance),normal=importHost?ready:ready.filter(x=>!x.boundedAcceptance);v.rh.textContent='条件付き救済 · '+rescued.length+'体（元画像・候補）';v.ch.textContent='確定済み · '+normal.length+'体';reconcileCards(v.pending,pending,v.ph,compareCard,v,added);reconcileCards(v.rg,rescued,null,confirmedCard,v,added);if(product){const q=confirmedQuery.normalize('NFKC').toLowerCase().trim(),filtered=q?normal.filter(x=>String(x.target).includes(q)||name(x.target).normalize('NFKC').toLowerCase().includes(q)):normal;const visible=filtered;reconcileCards(v.grid,visible,null,confirmedCard,v,added);v.more.hidden=true;v.more.textContent='さらに表示（残り '+Math.max(0,filtered.length-confirmedLimit)+'体）'}else reconcileCards(v.grid,normal,null,confirmedCard,v,added);
 if(pending.length){if(v.pending.parentNode!==rows)rows.insertBefore(v.pending,rows.firstChild)}else v.pending.remove();
 if(rescued.length){if(v.rescued.parentNode!==rows)rows.insertBefore(v.rescued,v.confirmed.parentNode===rows?v.confirmed:null)}else v.rescued.remove();if(normal.length){if(v.confirmed.parentNode!==rows)rows.append(v.confirmed)}else v.confirmed.remove();
 if(product&&options.ownedCount){for(const num of rows.querySelectorAll('.branch-count')){const n=Number(num.dataset.target),slot=Number(num.closest('[data-slot]').dataset.slot);updateBranchCount(num,n,slot)}}
 layoutNames(added)
}
$('files').onchange=async()=>{
 if(busy)return;const files=Array.from($('files').files);if(product)$('files').value='';if(product&&!files.length)return;if(product&&frames.length+files.length>60){$('error').textContent='一度に60枚まで選択できます';return}const token=++generation;clearReview();if(!product)releaseFrames();$('error').textContent='';$('count').value='';$('count-wrap').hidden=true;$('count-status').textContent='';
 if(files.length>60){$('error').textContent='一度に60枚まで選択できます';drawFrames();return}
 frames=[...frames,...files.map(file=>({file,url:URL.createObjectURL(file),image:null,reading:null}))];busy=true;drawFrames();
 try{if(frames.length)await prepareImages(token)}catch(e){if(token===generation){read=null;$('error').textContent=e.message;status('')}}finally{if(token===generation){busy=false;controls()}}
};
$('count').oninput=()=>{clearReview();if(product&&read&&read.count===null&&read.status!=='conflict'){const n=Number($('count').value);$('count-status').textContent=frames.length+'枚 / '+(Number.isInteger(n)&&n>0&&n<=2000?n+'体':'個体数を入力')}controls()};
$('cancel').onclick=()=>{stop();clearReview();status('中止しました')};
$('run').onclick=async()=>{
 if(busy||$('run').disabled)return;const token=++generation,started=performance.now();busy=true;beginProgress();controller=new AbortController();clearReview(true);$('error').textContent='';controls();
 const finish=()=>{if(token!==generation)return;worker?.terminate();worker=null;controller=null;busy=false;controls();if(progressValue!==1)endProgress()};
 try{
  const manual=read.count===null?Number($('count').value):null;
  const count=read.count??manual;
  if(!Number.isInteger(count)||count<1||count>2000||read.status==='conflict'||read.readings.some(r=>r&&r.count!==count))throw Error('総個体数を確認してください');
  status('認識データを確認中');const m=await manifest(controller.signal);if(token!==generation)return;
  const inputFrames=frames.slice(),inputRead=read;const images=[];for(let i=0;i<frames.length;i++){const f=frames[i];if(!f.image?.rgb?.byteLength){status('画像を読み込み中 '+(i+1)+' / '+frames.length);const image=await decode(f);if(token!==generation)return;f.image=image}if(token!==generation)return;images.push({width:707,height:1536,rgb:f.image.rgb})}
  let retries=0,decodePasses=0;const attempts=[],maxDecodePasses=2,invalidFrames=new Set();
  // Keep bounded layout evidence for the same input selection, including
  // a failed run followed by a successful retry. Never retain RGB here.
  function recordLayout(outcome){if(!attempts.length)return;layoutHistory.push({outcome,attempts:attempts.slice(),images:inputFrames.map(f=>({bytes:f.file.size,type:f.file.type})),count});if(layoutHistory.length>3)layoutHistory.shift();failureLog={build,history:layoutHistory.slice(),attempts:attempts.slice(),images:inputFrames.map(f=>({bytes:f.file.size,type:f.file.type})),count};$('layout-log').hidden=false;}
  const onError=(e,owner)=>{if(token!==generation||worker!==owner)return;$('error').textContent=e.message||'認識処理でエラー';status('認識停止');finish()};
  const onMessage=async({data:r},owner)=>{if(token!==generation||worker!==owner)return;if(!r||typeof r!=='object'){onError({message:'認識処理の応答が不正です'},owner);return}if(r.id!==token)return;
   if(r.type==='layout'){const order=r.frameOrder;if(Array.isArray(order)&&order.length===inputFrames.length&&new Set(order).size===order.length&&order.every(i=>Number.isInteger(i)&&i>=0&&i<inputFrames.length)){frames=order.map(i=>inputFrames[i]);syncRead();drawFrames(true)}return}
   if(r.type==='progress'){progress(r);if(r.frameProgress){const p=r.frameProgress;frameProgress(p.key,p.done,p.total,p.active,inputFrames,p.bands)}else if(r.phase==='fallback')resetFrameMeter();return}
   if(r.type==='error'){
    if(Array.isArray(r.retryImages)&&r.retryImages.length===inputFrames.length&&r.retryImages.every(q=>q instanceof Uint8Array&&q.length===707*1536*3)){
     attempts.push({mode:retries?'native-strips':'canvas-scale',message:r.message,layout:r.layoutDiagnostics??null,occlusions:inputFrames.map(f=>reader.occlusion(f.reading))});
     const original=r.retryImages,diagnostics=r.layoutDiagnostics??[],weak=diagnostics.flatMap((d,i)=>d?.candidates?.[0]?.strong?[]:[i]),order=diagnostics.every(d=>Number.isFinite(d.scroll))?diagnostics.map((_,i)=>i).sort((a,b)=>diagnostics[a].scroll-diagnostics[b].scroll):[];
     const pair=r.message.match(/^row overlap frames (\d+)-(\d+):/),phase=r.message.match(/^row phase frame (\d+):/),indices=new Set(weak);
     if(phase)indices.add(Number(phase[1])-1);
     if(!indices.size&&pair)for(const n of [Number(pair[1])-1,Number(pair[2])-1]){indices.add(n);if(order.length)indices.add(order[n])}
     if(!indices.size)for(let i=0;i<inputFrames.length;i++)indices.add(i);
     if(phase)for(const i of indices)invalidFrames.add(i);
     if(decodePasses<maxDecodePasses){
      worker?.terminate();worker=null;
      try{
       const retry=original.map(rgb=>({width:707,height:1536,rgb})),replaced=new Set(),pending=new Set([...indices].filter(i=>inputFrames[i])),passes=[];
       // The same file can return a transient empty/partial Safari readback.
       // Do not spend the retry budget relaunching identical invalid frames.
       // Re-open the original File with a fresh blob URL on the second pass.
       while(decodePasses<maxDecodePasses&&pending.size){
        const fresh=decodePasses>0;decodePasses++;
        status('画像の読み込みを再確認中 '+decodePasses+' / '+maxDecodePasses);progressValue=null;
        if(fresh){await new Promise(resolve=>setTimeout(resolve,120));if(token!==generation)return}
        const pass={mode:fresh?'fresh-native-strips':'native-strips',replaced:[],retained:[]};
        for(const i of [...pending]){
         if(token!==generation)return;
         try{const image=await decode(inputFrames[i],true,fresh);if(token!==generation)return;
          if(usableReplacement(original[i],image.rgb)){retry[i]={width:707,height:1536,rgb:image.rgb};replaced.add(i+1);pending.delete(i);pass.replaced.push(i+1)}
          else pass.retained.push(i+1)
         }catch(e){pass.retained.push(i+1);if(token!==generation)return}
        }
        passes.push(pass);
        if(!phase||!pending.size)break;
       }
       attempts.at(-1).retrySelection={replaced:[...replaced],retained:[...pending].map(i=>i+1),passes};
       // For a missing grid, every known weak frame must be read successfully;
       // a genuine overlap failure may still require a new layout evaluation.
       if((!phase||!pending.size)&& (replaced.size||!phase&&retries===0)){retries++;launch(retry);return}
      }catch(e){if(token!==generation)return;attempts.push({mode:'native-strips',message:String(e.message||e)})}
     }
     recordLayout('failed');
    }
    if(Array.isArray(r.retryImages)&&r.retryImages.length===inputFrames.length&&r.retryImages.every(q=>q instanceof Uint8Array&&q.length===707*1536*3))inputFrames.forEach((f,i)=>{f.image=invalidFrames.has(i)?null:{width:707,height:1536,rgb:r.retryImages[i]}});
    const overlap=r.message.match(/^row overlap frames (\d+)-(\d+): (.*)$/);
    $('error').textContent=(overlap?(overlap[1]+'枚目と'+overlap[2]+'枚目：'+(overlap[3]==='ambiguous row overlap'?'重複位置が複数見つかりました。':'重複位置を確定できませんでした。画像の順序・重複を確認してください。')):null)||(r.message.startsWith('row phase frame ')?'キャラクターの行を判別できませんでした（'+r.message.split(' ')[3]+'枚目）。':null)||({'incomplete row coverage':'画像が足りないか、総個体数が違います。先頭・末尾まで確認してください。','no full-row overlap':'隣り合う画像に同じ横一列がありません。画像の順序を確認してください。','ambiguous row overlap':'画像の重複位置が不明です。順序を確認してください。','weak or ambiguous row phase':'キャラクターの行を判別できませんでした。'})[r.message]||r.message;status('認識停止');finish();return}
   if(r.type==='result'){try{if(r.report.results?.length!==count)throw Error('個体数不一致');plan=api.prepare(r.report,m);originalPlan=plan;reviewImages=Array.isArray(r.reviewImages)&&r.reviewImages.length===count?r.reviewImages:[];reviewReferences=r.reviewReferences&&typeof r.reviewReferences==='object'?r.reviewReferences:{};recordLayout('recovered');report={...r.report,countEvidence:inputRead,clientElapsedMs:performance.now()-started,...(layoutHistory.length?{layoutRetryHistory:layoutHistory.slice()}: {})};$('review').hidden=false;render();endProgress(true);status('認識完了 / '+(report.clientElapsedMs/1000).toFixed(1)+'秒');if(product){$('layout-log').hidden=true;setStage('review')}else $('review').scrollIntoView({behavior:'smooth',block:'start'})}catch(e){clearReview();$('error').textContent=e.message;status('認識停止')}finally{finish()}}
  };
  function launch(batch){const owner=new Worker('recognition-worker.js?v='+build);worker=owner;owner.onerror=e=>onError(e,owner);owner.onmessageerror=()=>onError({message:'認識処理のデータを受信できません'},owner);owner.onmessage=e=>onMessage(e,owner).catch(error=>onError(error,owner));owner.postMessage({id:token,type:'run-screenshots',reviewImages:true,revision:m.contentRevision,count,strategy:'attribute-first',nccBackend,finalPolicy,initialPolicy,coarseBackend,acceptPolicy,geometry,occlusions:inputFrames.map(f=>[reader.occlusion(f.reading)]),images:batch},batch.map(im=>im.rgb.buffer));for(const f of frames)f.image=null}
  status('認識を開始');launch(images);
 }catch(e){if(token===generation){$('error').textContent=e.message;status('認識停止');finish()}}
};

$('preview').onclick=async()=>{if(!plan||$('preview').disabled)return;const s=api.summary(plan);if(!s.canProceed)return;if(importHost){const button=$('preview'),message=product?$('review-message'):$('error');button.disabled=true;button.textContent='登録内容を確認中…';scope.inert=true;$('error').textContent='';message.textContent='';try{await importHost(report,plan)}catch(e){message.textContent=e?.message||'登録内容を確認できませんでした';message.setAttribute('role','alert')}finally{scope.inert=false;button.textContent='登録内容を確認';controls()}return}$('output').textContent=Object.entries(s.counts).map(([n,c])=>name(n)+' × '+c).join('\n');$('output').hidden=false};
$('layout-log').onclick=()=>{if(!failureLog)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(failureLog,null,2)],{type:'application/json'}));a.href=url;a.download='nuvell-layout-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('export').onclick=()=>{if(!report)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));a.href=url;a.download='nuvell-recognition-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
if(product){
 for(const id of ['ncc-experiment','final-experiment','initial-experiment','coarse-experiment','bounded-experiment','export'])$(id).hidden=true;
 $('add-files').onclick=()=>$('files').click();
 $('clear-files').onclick=()=>{if(busy||!frames.length||!confirm('選択した画像をすべて削除しますか？'))return;++generation;clearReview();releaseFrames();endProgress();$('count').value='';$('count-wrap').hidden=true;$('count-status').textContent='';$('error').textContent='';status('');drawFrames()};
 $('back-to-images').onclick=()=>setStage('images');$('return-results').onclick=()=>{if(plan)setStage('review')};
}
controls();
return Object.freeze({refresh(){if(plan&&product)render();controls()},hasWork:()=>frames.length>0||busy||!!plan,dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(dragRAF);dragging=null;surface.removeEventListener('contextmenu',contextMenu);stop();clearReview();releaseFrames();nameObserver?.disconnect();for(const d of scope.querySelectorAll('dialog[open]'))d.close()}});
}
root.NuvellRecognitionCapture=Object.freeze({mount});
if(!window.frameElement?.nuvellOptions&&document.getElementById('frames')&&document.getElementById('review'))mount(document);
})(globalThis);