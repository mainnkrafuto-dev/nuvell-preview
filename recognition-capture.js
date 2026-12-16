/* Temporary local-only recognition test page; not the final BOX UI. */
(function(){'use strict';
const $=id=>document.getElementById(id),api=NuvellRecognitionReview,reader=NuvellRecognitionCount;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const geometry=Object.freeze({xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]});
const build='grid-recovery-1';let failureLog=null;
let frames=[],worker=null,controller=null,generation=0,busy=false,plan=null,report=null,reviewImages=[],reviewReferences={},read=null,selected=-1,drag=-1,startedAt=0,progressValue=null,progressTimer=null,confirmedOpen=true;
function status(s){$('progress').textContent=s}
function controls(){
 const manual=$('count-wrap').hidden?null:Number($('count').value);
 $('run').disabled=busy||!frames.length||!read||read.status==='conflict'||(read.count===null&&(!Number.isInteger(manual)||manual<1||manual>2000));
 $('cancel').disabled=!busy;$('files').disabled=busy;$('count').disabled=busy;
 for(const b of $('frames').querySelectorAll('button'))b.disabled=busy;
}
function clearReview(){failureLog=null;$('layout-log').hidden=true;nameObserver?.disconnect();plan=null;report=null;reviewImages=[];reviewReferences={};confirmedOpen=true;$('review').hidden=true;$('rows').replaceChildren();$('output').hidden=true}
function releaseFrames(){for(const f of frames)URL.revokeObjectURL(f.url);frames=[];selected=-1;drag=-1;read=null}
function move(from,to){if(busy||from===to||!frames[from]||!frames[to])return;[frames[from],frames[to]]=[frames[to],frames[from]];selected=-1;if(read)read={...read,readings:frames.map(f=>f.reading)};clearReview();drawFrames()}
function drawFrames(){
 const list=$('frames'),left=list.scrollLeft;list.replaceChildren();
 frames.forEach((f,i)=>{
  const card=el('div');card.className='frame'+(selected===i?' selected':'');
  const b=el('button');b.type='button';b.className='frame-pick';b.setAttribute('aria-label',(i+1)+'枚目を拡大');
  const img=el('img');img.src=f.url;img.alt='スクショ '+(i+1);img.draggable=false;b.append(img,el('span',String(i+1)));card.append(b);
  b.onclick=()=>{$('zoom-image').src=f.url;$('zoom-dialog').showModal()};
  const swap=el('button',selected===i?'選択を解除':selected>=0?'ここに入れ替え':'入れ替え');swap.type='button';swap.className='zoom';swap.setAttribute('aria-label',(i+1)+'枚目を入れ替え');swap.setAttribute('aria-pressed',String(selected===i));
  swap.onclick=()=>{if(busy)return;if(selected===i)selected=-1;else if(selected<0)selected=i;else{move(selected,i);return}drawFrames()};card.append(swap);
  const remove=el('button','×');remove.type='button';remove.className='frame-remove';remove.setAttribute('aria-label',(i+1)+'枚目を削除');remove.onclick=()=>removeFrame(i);card.append(remove);list.append(card);
 });list.scrollLeft=left;$('frame-hint').textContent=frames.length?(selected>=0?'入れ替える相手のボタンを押してください':'横にスクロール · 画像タップで拡大'):'';
 controls()
}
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
async function decode(f,native=false){
 const im=new Image();im.src=f.url;await im.decode();const {naturalWidth:w,naturalHeight:h}=im;
 if(!w||!h||w*h>20000000||Math.abs(w/h-707/1536)>.006)throw Error('未対応のスクショ比率：'+f.file.name);
 if(native)return {width:707,height:1536,rgb:nativeRGB(im),labelRgb:labelPixels(im)};
 const c=el('canvas');c.width=707;c.height=1536;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('画像を読み込めません');
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,c.width,c.height);
 const d=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3);
 for(let i=0,j=0;i<d.length;i+=4){rgb[j++]=d[i];rgb[j++]=d[i+1];rgb[j++]=d[i+2]}
 c.width=c.height=1;return {width:707,height:1536,rgb,labelRgb:labelPixels(im)}
}
function countPreview(){
 const f=frames.find(x=>x.image?.labelRgb);
 if(!f)return;
 const c=$('count-image'),ctx=c.getContext('2d'),q=f.image.labelRgb,im=ctx.createImageData(317,37);
 for(let i=0,j=0;i<q.length;i+=3,j+=4){im.data[j]=q[i];im.data[j+1]=q[i+1];im.data[j+2]=q[i+2];im.data[j+3]=255}ctx.putImageData(im,0,0)
}
async function prepareImages(token){
 for(let i=0;i<frames.length;i++){const f=frames[i];status('画像を確認中 '+(i+1)+' / '+frames.length);const image=f.image?.rgb?.byteLength&&f.image.labelRgb?f.image:await decode(f);if(token!==generation)return false;f.image=image}
 read=reader.batch(frames.map(f=>f.image));frames.forEach((f,i)=>f.reading=read.readings[i]);
 $('count-wrap').hidden=read.status==='conflict'||read.count!==null;
 $('count').value=read.count??'';
 $('count-status').textContent=read.status==='conflict'?'画像ごとに表示個体数が違います。画像を選び直してください。':read.count!==null?frames.length+'枚 / '+read.count+'体':'表示個体数を読み取れませんでした。下の画像を見て入力してください。';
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
function endProgress(ok=false){clearInterval(progressTimer);progressTimer=null;$('progress-panel').classList.remove('running');if(ok){progressValue=1;drawProgress()}else $('progress-panel').hidden=true}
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
const sourceThumbnail=slot=>thumbnail(reviewImages[slot],106,'source-thumb','スクショのキャラクター');
const referenceThumbnail=n=>thumbnail(reviewReferences[n],reviewReferences[n]?.length===120*120*3?120:64,'reference-thumb','候補キャラクターの画像');
const name=n=>report?.reviewLabels?.[n]?.name||'No. '+n;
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
function layoutNames(){nameObserver?.disconnect();for(const node of $('rows').querySelectorAll('.character-name')){wrapName(node);nameObserver?.observe(node)}}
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
function compareCard(x){
 const section=el('section');section.className='result-card';section.dataset.slot=x.slot;section.dataset.sourceDex=x.sourceDexNo??'';
 const recognition=!x.recognitionAudited,heading=el('p',recognition?reason(x.slot):x.choices.length>1?'進化先を選択':'登録先を特定できません');heading.className='review-reason';section.append(heading);
 const comparison=el('div');comparison.className='comparison';
 const original=el('div');original.className='compare-side';original.append(el('small','スクショ'),sourceThumbnail(x.slot));comparison.append(original);
 const candidate=el('div');candidate.className='compare-side candidate';candidate.append(el('small',x.recognitionAudited?'認識候補':'参考候補'),referenceThumbnail(x.sourceDexNo),identity(x.sourceDexNo));comparison.append(candidate);section.append(comparison);
 if(x.choices.length>1){const label=el('p','進化先');label.className='review-reason';section.append(label);const choices=el('div');choices.className='choices';
  for(const n of x.choices){const b=el('button');b.type='button';b.className='choice';b.setAttribute('aria-label',name(n)+' No. '+n);b.append(referenceThumbnail(n),identity(n));b.setAttribute('aria-pressed',String(x.target===n));b.onclick=()=>{plan=api.change(plan,x.slot,x.recognitionAudited?'choose':'select',n);render()};choices.append(b)}section.append(choices)}
 else if(x.target!==null&&x.target!==x.sourceDexNo){const target=el('div');target.className='target-row';target.append(el('small','登録先'),referenceThumbnail(x.target),identity(x.target));section.append(target)}
 if(recognition&&x.target!==null){const b=el('button','候補と一致している');b.type='button';b.className='confirm-candidate';b.onclick=()=>{plan=api.change(plan,x.slot,'confirm');render()};section.append(b)}
 if(recognition){const hint=el('small','一致しない場合は確認せず、そのままにしてください。');hint.className='review-hint';section.append(hint)}
 return section
}
function render(){
 const s=api.summary(plan),branch=plan.slots.filter(x=>!x.excluded&&!x.confirmed&&x.recognitionAudited&&x.choices.length>1).length,uncertain=s.pending-branch;
 $('stats').textContent='全 '+s.total+' 体 / 確定 '+s.ready+' / 進化先選択 '+branch+' / 要認識確認 '+uncertain;
 $('preview').disabled=!s.canProceed;$('output').hidden=true;
 const frag=document.createDocumentFragment();
 const pending=plan.slots.filter(x=>!x.confirmed&&!x.excluded);
 if(pending.length){const group=el('div');group.className='result-group pending-group';group.append(el('h3','確認が必要 · '+pending.length+'体'));for(const x of pending)group.append(compareCard(x));frag.append(group)}
 const ready=plan.slots.filter(x=>x.confirmed&&!x.excluded);
 if(ready.length){const details=el('div');details.className='confirmed';details.append(el('h3','確定済み · '+ready.length+'体'));const grid=el('div');grid.className='confirmed-grid';
  for(const x of ready){const card=el('div');card.className='confirmed-card';card.dataset.slot=x.slot;card.dataset.sourceDex=x.sourceDexNo??'';card.append(sourceThumbnail(x.slot),identity(x.sourceDexNo));if(x.target!==x.sourceDexNo){const label=el('small','登録先：'+name(x.target));label.className='dex';card.append(label)}grid.append(card)}details.append(grid);frag.append(details)}
 $('rows').replaceChildren(frag);layoutNames()
}
$('files').onchange=async()=>{
 if(busy)return;const token=++generation;clearReview();releaseFrames();$('error').textContent='';$('count').value='';$('count-wrap').hidden=true;$('count-status').textContent='';
 const files=Array.from($('files').files);if(files.length>60){$('error').textContent='一度に60枚まで選択できます';drawFrames();return}
 frames=files.map(file=>({file,url:URL.createObjectURL(file),image:null,reading:null}));busy=true;drawFrames();
 try{if(frames.length)await prepareImages(token)}catch(e){if(token===generation){read=null;$('error').textContent=e.message;status('')}}finally{if(token===generation){busy=false;controls()}}
};
$('count').oninput=()=>{clearReview();controls()};
$('cancel').onclick=()=>{stop();clearReview();status('中止しました')};
$('run').onclick=async()=>{
 if(busy||$('run').disabled)return;const token=++generation,started=performance.now();busy=true;beginProgress();controller=new AbortController();clearReview();$('error').textContent='';controls();
 const finish=()=>{if(token!==generation)return;worker?.terminate();worker=null;controller=null;busy=false;controls();if(progressValue!==1)endProgress()};
 try{
  const manual=read.count===null?Number($('count').value):null;
  const count=read.count??manual;
  if(!Number.isInteger(count)||count<1||count>2000||read.status==='conflict'||read.readings.some(r=>r&&r.count!==count))throw Error('総個体数を確認してください');
  status('認識データを確認中');const m=await manifest(controller.signal);if(token!==generation)return;
  const images=[];for(let i=0;i<frames.length;i++){const f=frames[i];if(!f.image?.rgb?.byteLength){status('画像を読み込み中 '+(i+1)+' / '+frames.length);f.image=await decode(f)}if(token!==generation)return;images.push({width:707,height:1536,rgb:f.image.rgb})}
  let retries=0;const attempts=[];
  const onError=e=>{if(token!==generation)return;$('error').textContent=e.message||'認識処理でエラー';status('認識停止');finish()};
  const onMessage=async({data:r})=>{if(token!==generation||r.id!==token)return;
   if(r.type==='progress'){progress(r);return}
   if(r.type==='error'){
    if(Array.isArray(r.retryImages)){
     attempts.push({mode:retries?'native-strips':'canvas-scale',message:r.message,layout:r.layoutDiagnostics??null});
     if(retries===0){
      retries++;worker?.terminate();worker=null;
      try{status('画像の読み込み方式を切り替えて再確認中');progressValue=null;
       const retry=[];for(let i=0;i<frames.length;i++){if(token!==generation)return;const f=frames[i];f.image=await decode(f,true);if(token!==generation)return;retry.push({width:707,height:1536,rgb:f.image.rgb})}
       launch(retry);return
      }catch(e){if(token!==generation)return;attempts.push({mode:'native-strips',message:String(e.message||e)})}
     }
     failureLog={build,attempts,images:frames.map(f=>({bytes:f.file.size,type:f.file.type})),count};$('layout-log').hidden=false;
    }
    if(Array.isArray(r.retryImages)&&r.retryImages.length===frames.length&&r.retryImages.every(q=>q instanceof Uint8Array&&q.length===707*1536*3))frames.forEach((f,i)=>{f.image={width:707,height:1536,rgb:r.retryImages[i]}});
    const overlap=r.message.match(/^row overlap frames (\d+)-(\d+): (.*)$/);
    $('error').textContent=(overlap?(overlap[1]+'枚目と'+overlap[2]+'枚目：'+(overlap[3]==='ambiguous row overlap'?'重複位置が複数見つかりました。':'重複位置を確定できませんでした。画像の順序・重複を確認してください。')):null)||(r.message.startsWith('row phase frame ')?'キャラクターの行を判別できませんでした（'+r.message.split(' ')[3]+'枚目）。':null)||({'incomplete row coverage':'画像が足りないか、総個体数が違います。先頭・末尾まで確認してください。','no full-row overlap':'隣り合う画像に同じ横一列がありません。画像の順序を確認してください。','ambiguous row overlap':'画像の重複位置が不明です。順序を確認してください。','weak or ambiguous row phase':'キャラクターの行を判別できませんでした。'})[r.message]||r.message;status('認識停止');finish();return}
   if(r.type==='result'){try{if(r.report.results?.length!==count)throw Error('個体数不一致');plan=api.prepare(r.report,m);reviewImages=Array.isArray(r.reviewImages)&&r.reviewImages.length===count?r.reviewImages:[];reviewReferences=r.reviewReferences&&typeof r.reviewReferences==='object'?r.reviewReferences:{};report={...r.report,countEvidence:read,clientElapsedMs:performance.now()-started};$('review').hidden=false;render();endProgress(true);status('認識完了 / '+(report.clientElapsedMs/1000).toFixed(1)+'秒');$('review').scrollIntoView({behavior:'smooth',block:'start'})}catch(e){clearReview();$('error').textContent=e.message;status('認識停止')}finally{finish()}}
  };
  function launch(batch){worker=new Worker('recognition-worker.js?v='+build);worker.onerror=onError;worker.onmessage=onMessage;worker.postMessage({id:token,type:'run-screenshots',reviewImages:true,revision:m.contentRevision,count,strategy:'attribute-first',geometry,occlusions:frames.map(f=>[reader.occlusion(f.reading)]),images:batch},batch.map(im=>im.rgb.buffer));for(const f of frames)f.image=null}
  status('認識を開始');launch(images);
 }catch(e){if(token===generation){$('error').textContent=e.message;status('認識停止');finish()}}
};

$('preview').onclick=()=>{if(!plan)return;const s=api.summary(plan);if(!s.canProceed)return;$('output').textContent=Object.entries(s.counts).map(([n,c])=>name(n)+' × '+c).join('\n');$('output').hidden=false};
$('layout-log').onclick=()=>{if(!failureLog)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(failureLog,null,2)],{type:'application/json'}));a.href=url;a.download='nuvell-layout-log.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('export').onclick=()=>{if(!report)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));a.href=url;a.download='nuvell-recognition-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
controls();
})();