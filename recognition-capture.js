/* Temporary local-only recognition test page; not the final BOX UI. */
(function(){'use strict';
const $=id=>document.getElementById(id),api=NuvellRecognitionReview,reader=NuvellRecognitionCount;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const geometry=Object.freeze({xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]});
let frames=[],worker=null,controller=null,generation=0,busy=false,plan=null,report=null,reviewImages=[],read=null,selected=-1,drag=-1;
function status(s){$('progress').textContent=s}
function controls(){
 const manual=$('count-wrap').hidden?null:Number($('count').value);
 $('run').disabled=busy||!frames.length||!read||read.status==='conflict'||(read.count===null&&(!Number.isInteger(manual)||manual<1||manual>2000));
 $('cancel').disabled=!busy;$('files').disabled=busy;$('count').disabled=busy;
 for(const b of $('frames').querySelectorAll('button'))b.disabled=busy;
}
function clearReview(){plan=null;report=null;reviewImages=[];$('review').hidden=true;$('rows').replaceChildren();$('output').hidden=true}
function releaseFrames(){for(const f of frames)URL.revokeObjectURL(f.url);frames=[];selected=-1;drag=-1;read=null}
function move(from,to){if(busy||from===to||!frames[from]||!frames[to])return;frames.splice(to,0,frames.splice(from,1)[0]);selected=-1;if(read)read={...read,readings:frames.map(f=>f.reading)};clearReview();drawFrames()}
function drawFrames(){
 const list=$('frames');list.replaceChildren();
 frames.forEach((f,i)=>{
  const card=el('div');card.className='frame'+(selected===i?' selected':'');
  const b=el('button');b.type='button';b.className='frame-pick';b.setAttribute('aria-label',(i+1)+'枚目を移動');b.setAttribute('aria-pressed',String(selected===i));b.draggable=true;
  const img=el('img');img.src=f.url;img.alt='スクショ '+(i+1);img.draggable=false;b.append(img,el('span',String(i+1)));card.append(b);
  b.onclick=()=>{if(busy)return;if(selected<0){selected=i;drawFrames();$('frame-hint').textContent='移動先の画像をタップ'}else if(selected===i){selected=-1;drawFrames()}else move(selected,i)};
  b.ondragstart=e=>{if(busy){e.preventDefault();return}drag=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move'};
  b.ondragover=e=>{if(!busy&&drag>=0)e.preventDefault()};
  b.ondrop=e=>{e.preventDefault();if(drag>=0)move(drag,i);drag=-1};b.ondragend=()=>{drag=-1};
  const zoom=el('button','拡大');zoom.type='button';zoom.className='zoom';zoom.onclick=()=>{$('zoom-image').src=f.url;$('zoom-dialog').showModal()};card.append(zoom);
  list.append(card);
 });$('frame-hint').textContent=frames.length?'画像をタップして移動先を選択（ドラッグでも移動）':'';controls()
}
$('zoom-close').onclick=()=>{$('zoom-dialog').close();$('zoom-image').removeAttribute('src')};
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
async function decode(f){
 const im=new Image();im.src=f.url;await im.decode();const {naturalWidth:w,naturalHeight:h}=im;
 if(!w||!h||w*h>20000000||Math.abs(w/h-707/1536)>.006)throw Error('未対応のスクショ比率：'+f.file.name);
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
 for(let i=0;i<frames.length;i++){const f=frames[i];status('画像を確認中 '+(i+1)+' / '+frames.length);const image=await decode(f);if(token!==generation)return false;f.image=image}
 read=reader.batch(frames.map(f=>f.image));frames.forEach((f,i)=>f.reading=read.readings[i]);
 $('count-wrap').hidden=read.status==='conflict'||read.count!==null;
 $('count').value=read.count??'';
 $('count-status').textContent=read.status==='conflict'?'画像ごとに表示個体数が違います。画像を選び直してください。':read.count!==null?frames.length+'枚 / '+read.count+'体':'表示個体数を読み取れませんでした。下の画像を見て入力してください。';
 if(read.status==='conflict')$('error').textContent='異なる絞り込みの画像が混在しています';
 if(!$('count-wrap').hidden)countPreview();status('');return true;
}
async function manifest(signal){const r=await fetch('./catalog/terminal-candidate/manifest.json',{cache:'no-store',signal});if(!r.ok)throw Error('カタログを読み込めません');const m=await r.json();if(m.schema!==1||!m.contentRevision||!Array.isArray(m.activeDexNos))throw Error('カタログが不正です');return m}
const phases={'asset-load':'認識データを取得中','wasm-init':'認識を準備中','row-alignment':'画像の重複を整理中','attribute-first':'キャラクターを認識中','attribute-probe':'属性を確認中','boundary-range':'属性境界を確認中','boundary-verify':'属性境界を再確認中','initial':'初回照合','range':'前後のキャラクターを照合中','final':'最終確認中'};
function progress(m){status((phases[m.phase]||'認識中')+(m.element?' / '+m.element+'属性':'')+(Number.isInteger(m.done)?' '+m.done+' / '+m.total:''))}
function stop(){++generation;controller?.abort();controller=null;worker?.terminate();worker=null;busy=false;for(const f of frames)f.image=null;controls()}
function sourceThumbnail(slot){
 const q=reviewImages[slot];if(!(q instanceof Uint8Array)||q.length!==106*106*3)return el('span','画像なし');
 const c=el('canvas');c.width=c.height=106;c.className='source-thumb';c.setAttribute('role','img');c.setAttribute('aria-label','個体 '+(slot+1)+' の元画像');
 const ctx=c.getContext('2d'),im=ctx.createImageData(106,106);for(let i=0,j=0;i<q.length;i+=3,j+=4){im.data[j]=q[i];im.data[j+1]=q[i+1];im.data[j+2]=q[i+2];im.data[j+3]=255}ctx.putImageData(im,0,0);return c
}
const name=n=>report?.reviewLabels?.[n]?.name||'No. '+n;
function character(n){return n===null?'不明':report?.reviewLabels?.[n]?.name?name(n)+'（No. '+n+'）':'No. '+n}
function render(){
 const s=api.summary(plan),branch=plan.slots.filter(x=>!x.excluded&&!x.confirmed&&x.recognitionAudited&&x.choices.length>1).length,uncertain=s.pending-branch;
 $('stats').textContent='全 '+s.total+' 体 / 確定 '+s.ready+' / 進化先選択 '+branch+' / 要認識確認 '+uncertain+' / 除外 '+s.excluded;
 $('preview').disabled=!s.canProceed;$('output').hidden=true;
 const frag=document.createDocumentFragment(),sections=[['確認が必要',x=>!x.confirmed&&!x.excluded],['確定済み',x=>x.confirmed&&!x.excluded],['除外済み',x=>x.excluded]];
 for(const [heading,filter] of sections){
  const items=plan.slots.filter(filter);if(!items.length||($('pending').checked&&heading!=='確認が必要'))continue;
  const group=el('div');group.className='result-group';group.append(el('h3',heading+' · '+items.length+'体'));
  for(const x of items){
   const section=el('section');section.className='result-card';const line=el('div');line.className='row';line.append(sourceThumbnail(x.slot));const detail=el('div');detail.className='grow';detail.append(el('strong','#'+(x.slot+1)+' '+character(x.sourceDexNo)));
   if(x.target!==null&&x.target!==x.sourceDexNo)detail.append(el('small','登録先：'+character(x.target)));
   const hint=x.excluded?'除外中':x.confirmed?'確定':!x.recognitionAudited?'認識結果を確認してください':x.choices.length>1?'進化先を選択':'登録先を特定できません';
   detail.append(el('small',hint));line.append(detail);section.append(line);
   if(!x.excluded&&!x.confirmed){
    if(x.choices.length>1){const choices=el('div');choices.className='choices';for(const n of x.choices){const b=el('button',character(n));b.type='button';b.setAttribute('aria-pressed',String(x.target===n));b.onclick=()=>{plan=api.change(plan,x.slot,x.recognitionAudited?'choose':'select',n);render()};choices.append(b)}section.append(choices)}
    if(!x.recognitionAudited&&x.target!==null){const b=el('button','このキャラで合っている');b.type='button';b.onclick=()=>{plan=api.change(plan,x.slot,'confirm');render()};section.append(b)}
   }
   if(x.excluded){const b=el('button','戻す');b.onclick=()=>{plan=api.change(plan,x.slot,'restore');render()};section.append(b)}
   else if(!x.confirmed){const b=el('button','除外');b.className='quiet';b.onclick=()=>{plan=api.change(plan,x.slot,'exclude',true);render()};section.append(b)}
   group.append(section)
  }frag.append(group)
 }$('rows').replaceChildren(frag)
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
 if(busy||$('run').disabled)return;const token=++generation,started=performance.now();busy=true;controller=new AbortController();clearReview();$('error').textContent='';controls();
 const finish=()=>{if(token!==generation)return;worker?.terminate();worker=null;controller=null;busy=false;controls()};
 try{
  const manual=read.count===null?Number($('count').value):null;
  const count=read.count??manual;
  if(!Number.isInteger(count)||count<1||count>2000||read.status==='conflict'||read.readings.some(r=>r&&r.count!==count))throw Error('総個体数を確認してください');
  status('認識データを確認中');const m=await manifest(controller.signal);if(token!==generation)return;
  const images=[];for(let i=0;i<frames.length;i++){const f=frames[i];if(!f.image?.rgb?.byteLength){status('画像を読み込み中 '+(i+1)+' / '+frames.length);f.image=await decode(f)}if(token!==generation)return;images.push({width:707,height:1536,rgb:f.image.rgb})}
  worker=new Worker('recognition-worker.js');
  worker.onerror=e=>{if(token!==generation)return;$('error').textContent=e.message||'認識処理でエラー';status('認識停止');finish()};
  worker.onmessage=({data:r})=>{if(token!==generation||r.id!==token)return;
   if(r.type==='progress'){progress(r);return}
   if(r.type==='error'){$('error').textContent=({'incomplete row coverage':'画像が足りないか、総個体数が違います。先頭・末尾まで確認してください。','no full-row overlap':'隣り合う画像に同じ横一列がありません。画像の順序を確認してください。','ambiguous row overlap':'画像の重複位置が不明です。順序を確認してください。','weak or ambiguous row phase':'キャラクターの行を判別できませんでした。'})[r.message]||r.message;status('認識停止');finish();return}
   if(r.type==='result'){try{if(r.report.results?.length!==count)throw Error('個体数不一致');plan=api.prepare(r.report,m);reviewImages=Array.isArray(r.reviewImages)&&r.reviewImages.length===count?r.reviewImages:[];report={...r.report,countEvidence:read,clientElapsedMs:performance.now()-started};$('review').hidden=false;$('pending').checked=false;render();status('認識完了 / '+(report.clientElapsedMs/1000).toFixed(1)+'秒');$('review').scrollIntoView({behavior:'smooth',block:'start'})}catch(e){clearReview();$('error').textContent=e.message;status('認識停止')}finally{finish()}}
  };
  status('認識を開始');
  worker.postMessage({id:token,type:'run-screenshots',reviewImages:true,revision:m.contentRevision,count,strategy:'attribute-first',geometry,occlusions:frames.map(f=>[reader.occlusion(f.reading)]),images},images.map(im=>im.rgb.buffer));for(const f of frames)f.image=null;
 }catch(e){if(token===generation){$('error').textContent=e.message;status('認識停止');finish()}}
};
$('pending').onchange=()=>{if(plan)render()};
$('preview').onclick=()=>{if(!plan)return;const s=api.summary(plan);if(!s.canProceed)return;$('output').textContent=Object.entries(s.counts).map(([n,c])=>name(n)+' × '+c).join('\n');$('output').hidden=false};
$('export').onclick=()=>{if(!report)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));a.href=url;a.download='nuvell-recognition-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
controls();
})();