/* Native BOX import workspace. The parent app remains the only writer. */
(function(root){'use strict';
function open(ctx){
 const make=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
 const d=make('dialog');d.className='nvRecognitionImport';const header=make('div'),top=make('div'),heading=make('h2','BOX画像から登録'),close=make('button','閉じる'),steps=make('div'),accountRow=make('div'),select=make('select'),notice=make('p'),body=make('div'),host=make('div');
 header.className='nvRecognitionHeader';top.className='nvRecognitionTop';steps.className='nvRecognitionSteps';accountRow.className='nvRecognitionAccount';notice.className='nvRecognitionNotice';notice.setAttribute('role','status');body.className='nvRecognitionBody';host.className='nvRecognitionCapture';
 top.append(heading,close);header.append(top,accountRow);d.append(header,notice,body);body.append(host);
 const markers=['画像選択','認識結果','登録確認'].map((name,j)=>{const x=make('span');x.append(make('b',String(j+1)),make('span',name));steps.append(x);return x});
 let stage='images',committing=false,checking=false,closed=false,reviewPanel=null,controller=null,isBusy=false;
 select.setAttribute('aria-label','登録先アカウント');const placeholder=make('option','登録先を選択');placeholder.value='';select.append(placeholder);
 for(const a of ctx.accounts){const o=make('option',a.name);o.value=a.id;select.append(o)}
 if(ctx.initialAccount&&ctx.accounts.some(a=>a.id===ctx.initialAccount))select.value=ctx.initialAccount;
 const label=make('label','登録先');label.append(select);const accountHint=make('small','最初に登録先のアカウントを選んでください。');accountHint.className='nvRecognitionAccountHint';accountRow.append(label,accountHint);
 function paint(){const idx=stage==='images'?0:stage==='review'?1:2;markers.forEach((x,j)=>{if(j===idx)x.setAttribute('aria-current','step');else x.removeAttribute('aria-current');x.classList.toggle('done',j<idx)});select.disabled=isBusy||checking||committing||stage!=='images';accountHint.hidden=true;close.disabled=committing;notice.hidden=!notice.textContent}
 function setStage(next){stage=next;paint()}
 select.onchange=()=>{paint();controller?.refresh()};
 close.onclick=()=>{if(!committing&&(reviewPanel?.dataset.noChanges==='true'||(!reviewPanel&&!controller?.hasWork())||confirm('画像認識を終了しますか？')))d.close()};
 d.oncancel=e=>{e.preventDefault();close.click()};
 const vv=window.visualViewport;function fit(){if(!vv)return;d.style.setProperty('--nv-import-height',Math.round(vv.height)+'px')}
 d.onclose=()=>{closed=true;vv?.removeEventListener('resize',fit);controller?.dispose();d.remove();ctx.closed()};
 const search=(query,revision)=>{if(closed||committing||checking||reviewPanel)throw Error('修正できません');return ctx.search(query,revision)};
 const submit=async(report,plan)=>{
  if(closed||committing||checking||reviewPanel||!select.value)throw Error('登録先を選択してください');
  const accountId=select.value;checking=true;notice.textContent='登録内容を確認中…';paint();
  try{
   const pending=await ctx.review(accountId,report,plan);
   if(closed)return;
   host.hidden=true;reviewPanel=make('section');reviewPanel.className='nvRecognitionSummary';reviewPanel.dataset.noChanges=String(pending.diff.add===0);
   const content=make('div');content.className='nvRecognitionSummaryContent';const title=make('h3','登録内容の確認'),accountLabel=make('p',ctx.accounts.find(a=>a.id===accountId)?.name||'');accountLabel.className='nvRecognitionTarget';
   const stats=make('div');stats.className='nvRecognitionTotals';
   for(const [label,n] of [['読み取り',pending.diff.total],['登録済み',pending.diff.existing],['新規追加',pending.diff.add]]){const box=make('div');box.append(make('small',label),make('strong',String(n)+'体'));stats.append(box)}
   content.append(title,accountLabel,stats);
   const list=make('div');list.className='nvRecognitionDiff';
   for(const r of pending.diff.rows.filter(x=>x.add)){const row=make('div'),img=make('img'),info=make('span'),value=make('strong',r.existing+' → '+(r.existing+r.add)+'体');img.alt='';img.loading='lazy';const icon=ctx.icon?.(r.dexNo);if(icon)img.src=icon;else img.hidden=true;info.append(make('span',ctx.name(r.dexNo)),make('small','No. '+r.dexNo));row.append(img,info,value);list.append(row)}
   content.append(list);
   const actions=make('div'),back=make('button','認識結果へ戻る'),save=make('button',pending.diff.add?pending.diff.add+'体を登録':'追加する個体なし');actions.className='nvRecognitionSummaryActions';save.className='nvPrimary';
   back.onclick=()=>{if(committing)return;reviewPanel.remove();reviewPanel=null;host.hidden=false;notice.textContent='';setStage('review')};
   save.onclick=async()=>{if(committing||closed)return;if(!pending.diff.add){d.close();return}committing=true;save.disabled=back.disabled=true;notice.textContent='保存中…';paint();try{await ctx.commit(pending);d.close();ctx.success(pending.diff.add,accountId)}catch(e){notice.textContent=e.message||'保存できませんでした';save.disabled=false;back.disabled=false}finally{committing=false;paint()}};
   actions.append(back,save);reviewPanel.append(content,actions);body.append(reviewPanel);notice.textContent='';setStage('confirm');
  }finally{checking=false;if(!reviewPanel&&!closed)notice.textContent='';paint()}
 };
 document.body.append(d);d.showModal();fit();vv?.addEventListener('resize',fit);
 try{const frame=make('iframe');frame.title='BOX画像認識';frame.nuvellOptions={search,submit,ownedCount:n=>ctx.ownedCount?.(select.value,n)||0,canStart:()=>!!select.value,stage:setStage,busy:v=>{isBusy=v;paint()}};controller={refresh:()=>frame.contentWindow?.nuvellCaptureController?.refresh(),hasWork:()=>frame.contentWindow?.nuvellCaptureController?.hasWork(),dispose:()=>{frame.contentWindow?.nuvellCaptureController?.dispose();frame.remove()}};frame.addEventListener('load',()=>{if(closed)return;const ready=frame.contentWindow?.nuvellCaptureController;if(ready){notice.textContent='';ready.refresh()}else{notice.textContent='画像認識画面を開けませんでした。閉じてもう一度開いてください。'}paint()});frame.src='./recognition-capture.html?embedded=1&v=46';host.append(frame);paint()}
 catch(e){d.close();throw e}
 return d;
}
root.NuvellRecognitionImportDialog=Object.freeze({open});
})(globalThis);
