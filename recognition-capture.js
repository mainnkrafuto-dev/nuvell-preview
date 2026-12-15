/* Isolated capture experiment. Only public assets fetched; screenshots stay local. */
(function(){'use strict';
const $=id=>document.getElementById(id),api=NuvellRecognitionReview;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const geometry=Object.freeze({xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]});
let frames=[],worker=null,controller=null,generation=0,busy=false,plan=null,report=null,reviewImages=[];
function status(s){$('progress').textContent=s}
function controls(){const count=Number($('count').value);$('run').disabled=busy||!frames.length||($('count').value!==''&&(!Number.isInteger(count)||count<1||count>2000));$('cancel').disabled=!busy;for(const id of ['files','count','strategy'])$(id).disabled=busy;for(const x of $('frames').querySelectorAll('button,input'))x.disabled=busy||x.dataset.edge==='true'}
function clearReview(){plan=null;report=null;reviewImages=[];$('review').hidden=true;$('rows').replaceChildren();$('output').hidden=true}
function drawFrames(){
 const list=$('frames');list.replaceChildren();
 frames.forEach((f,i)=>{
  const li=el('li'),line=el('div');line.className='row';const name=el('span',f.file.name);name.className='grow';line.append(name);
  for(const [delta,label] of [[-1,'↑'],[1,'↓']]){const b=el('button',label);b.type='button';b.setAttribute('aria-label',i+1+'枚目を'+(delta<0?'前':'後')+'へ');b.dataset.edge=String(i+delta<0||i+delta>=frames.length);b.onclick=()=>{if(busy||i+delta<0||i+delta>=frames.length)return;[frames[i],frames[i+delta]]=[frames[i+delta],frames[i]];clearReview();drawFrames()};line.append(b)}
  const label=el('label'),box=el('input');box.type='checkbox';box.checked=f.overlay;box.setAttribute('aria-label',i+1+'枚目の右下重なり');box.onchange=()=>{f.overlay=box.checked;clearReview()};label.append(box,document.createTextNode('右下重なり'));line.append(label);li.append(line);list.append(li)
 });controls();
}
async function decode(file){
 // Blob URLs are local and revoked immediately after decoding.
 const url=URL.createObjectURL(file),im=new Image();
 try{im.src=url;await im.decode();const {naturalWidth:w,naturalHeight:h}=im;
  if(!w||!h||w*h>20000000||Math.abs(w/h-707/1536)>.006)throw Error('未対応のスクショ比率：'+file.name);
  const c=document.createElement('canvas');c.width=707;c.height=1536;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('画像を読み込めません');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,c.width,c.height);
  const d=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3);
  for(let i=0,j=0;i<d.length;i+=4){rgb[j++]=d[i];rgb[j++]=d[i+1];rgb[j++]=d[i+2]}
  c.width=c.height=1;return {width:707,height:1536,rgb};
 }finally{URL.revokeObjectURL(url)}
}
async function manifest(signal){const r=await fetch('./catalog/terminal-candidate/manifest.json',{cache:'no-store',signal});if(!r.ok)throw Error('カタログを読み込めません');const m=await r.json();if(m.schema!==1||!m.contentRevision||!Array.isArray(m.activeDexNos))throw Error('カタログが不正です');return m}
const phases={'asset-load':'認識データの取得','wasm-init':'認識エンジン初期化','row-alignment':'重複行・切り出しを確認','attribute-first':'属性別の初回照合','attribute-probe':'全属性の比較','boundary-range':'境界の範囲照合','boundary-verify':'境界の再確認','initial':'初回照合','range':'前後No.の範囲確認','final':'最終画像確認'};
function progress(m){status((phases[m.phase]||m.phase||'処理中')+(m.element?' / '+m.element:'')+(Number.isInteger(m.done)?' '+m.done+'/'+m.total:''))}
function stop(){++generation;controller?.abort();controller=null;worker?.terminate();worker=null;busy=false;controls()}
function sourceThumbnail(slot){
 const q=reviewImages[slot];
 if(!(q instanceof Uint8Array)||q.length!==106*106*3)return null;
 const canvas=el('canvas');canvas.width=canvas.height=106;canvas.className='source-thumb';canvas.setAttribute('role','img');canvas.setAttribute('aria-label','個体 '+(slot+1)+' の元画像');
 const ctx=canvas.getContext('2d'),im=ctx.createImageData(106,106);
 for(let i=0,j=0;i<q.length;i+=3,j+=4){im.data[j]=q[i];im.data[j+1]=q[i+1];im.data[j+2]=q[i+2];im.data[j+3]=255}
 ctx.putImageData(im,0,0);return canvas;
}
function render(){
 const s=api.summary(plan);$('stats').textContent='全 '+s.total+' 体 / 確認済 '+s.ready+' / 未確認 '+s.pending+' / 除外 '+s.excluded;$('preview').disabled=!s.canProceed;$('output').hidden=true;
 const frag=document.createDocumentFragment();
 for(const x of plan.slots){
  if($('pending').checked&&(x.confirmed||x.excluded))continue;
  const section=el('section'),line=el('div');line.className='row';const thumb=sourceThumbnail(x.slot);if(thumb)line.append(thumb);const title=el('strong','#'+(x.slot+1)+' 元No. '+(x.sourceDexNo??'不明'));title.className='grow';line.append(title);
  const select=el('select');select.setAttribute('aria-label','個体 '+(x.slot+1)+' の進化先');const ph=el('option','進化先を選択');ph.value='';select.append(ph);
  for(const n of x.choices){const op=el('option','No. '+n);op.value=String(n);select.append(op)}
  select.value=x.target??'';select.disabled=x.excluded||!x.choices.length;select.onchange=()=>{if(select.value){plan=api.change(plan,x.slot,'select',Number(select.value));render()}else select.value=x.target??''};line.append(select);
  const b=el('button',x.confirmed?'確認済':'確認');b.disabled=x.confirmed||x.excluded||x.target===null;b.onclick=()=>{plan=api.change(plan,x.slot,'confirm');render()};line.append(b);
  const label=el('label'),ex=el('input');ex.type='checkbox';ex.checked=x.excluded;ex.onchange=()=>{plan=api.change(plan,x.slot,'exclude',ex.checked);render()};label.append(ex,document.createTextNode('除外'));line.append(label);
  const reason=report.results[x.slot]?.reasons||[];section.append(line,el('small',x.confirmed?'確認済み':x.excluded?'除外中':reason.length?reason.join(' / '):'進化先・認識結果を確認'));frag.append(section)
 }$('rows').replaceChildren(frag)
}
$('files').onchange=()=>{if(busy)return;clearReview();$('error').textContent='';$('count').value='';$('count-status').textContent='';frames=Array.from($('files').files,f=>({file:f,overlay:true}));if(frames.length>60){frames=[];$('error').textContent='一度に60枚まで選択できます'}drawFrames()};
$('count').oninput=()=>{clearReview();$('count-status').textContent='';controls()};$('strategy').onchange=clearReview;
$('cancel').onclick=()=>{stop();clearReview();status('中止しました')};
$('run').onclick=async()=>{
 if(busy||$('run').disabled)return;const token=++generation,started=performance.now();busy=true;controller=new AbortController();clearReview();$('error').textContent='';controls();
 const finish=()=>{if(token!==generation)return;worker?.terminate();worker=null;controller=null;busy=false;controls()};
 try{
  status('認識資産のバージョン確認');const m=await manifest(controller.signal);if(token!==generation)return;
  const images=[];for(let i=0;i<frames.length;i++){status('画像読み込み '+(i+1)+'/'+frames.length);images.push(await decode(frames[i].file));if(token!==generation)return}
  const read=NuvellRecognitionCount.batch(images),manual=$('count').value!==''?Number($('count').value):null;
  if(read.status==='conflict')throw Error('スクショ間で表示個体数が異なります。絞り込み条件を確認してください');
  if(read.status==='agrees'&&manual!==null&&manual!==read.count)throw Error('入力個体数とスクショの表示個体数が一致しません');
  if(read.status!=='agrees'&&manual===null)throw Error('総個体数を自動判別できません。右下の表示個体数を入力してください');
  const count=read.count??manual;
  if(read.readings.some(r=>r&&r.count!==count))throw Error('読み取れた個体数と入力値が一致しません');
  $('count').value=String(count);$('count-status').textContent=(read.status==='agrees'?'スクショの表示個体数：':'手入力の個体数：')+count+'体';
  worker=new Worker('recognition-worker.js');
  worker.onerror=e=>{if(token!==generation)return;$('error').textContent=e.message||'認識Workerでエラー';status('認識停止');finish()};
  worker.onmessage=({data:r})=>{if(token!==generation||r.id!==token)return;
   if(r.type==='progress'){progress(r);return}
   if(r.type==='error'){$('error').textContent=r.message;status('認識停止');finish();return}
   if(r.type==='result'){try{if(r.report.results?.length!==count)throw Error('個体数不一致');plan=api.prepare(r.report,m);reviewImages=Array.isArray(r.reviewImages)&&r.reviewImages.length===count?r.reviewImages:[];report={...r.report,countEvidence:read,clientElapsedMs:performance.now()-started};$('review').hidden=false;render();status('認識完了 / '+(report.clientElapsedMs/1000).toFixed(1)+'秒')}catch(e){clearReview();$('error').textContent=e.message;status('認識停止')}finally{finish()}}
  };
  status('認識エンジン起動');
  worker.postMessage({id:token,type:'run-screenshots',reviewImages:true,revision:m.contentRevision,count,strategy:$('strategy').value,geometry,occlusions:frames.map((f,i)=>f.overlay?[NuvellRecognitionCount.occlusion(read.readings[i])]:[]),images},images.map(im=>im.rgb.buffer));
 }catch(e){if(token===generation){$('error').textContent=e.message;status('認識停止');finish()}}
};
$('pending').onchange=()=>{if(plan)render()};
$('preview').onclick=()=>{if(!plan)return;const s=api.summary(plan);if(!s.canProceed)return;$('output').textContent=Object.entries(s.counts).map(([n,c])=>'No. '+n+' × '+c).join('\n');$('output').hidden=false};
$('export').onclick=()=>{if(!report)return;const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));a.href=url;a.download='nuvell-recognition-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
controls();
})();
