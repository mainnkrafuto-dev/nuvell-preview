/* Native BOX import workspace. The parent app remains the only writer. */
(function(root){'use strict';
function open(ctx){
 const make=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
 const d=make('dialog');d.className='nvRecognitionImport';const header=make('div'),top=make('div'),heading=make('h2','BOX画像から登録'),close=make('button','閉じる'),steps=make('div'),accountRow=make('div'),select=make('select'),notice=make('p'),body=make('div'),host=make('div');
 header.className='nvRecognitionHeader';top.className='nvRecognitionTop';steps.className='nvRecognitionSteps';accountRow.className='nvRecognitionAccount';notice.className='nvRecognitionNotice';notice.setAttribute('role','status');body.className='nvRecognitionBody';host.className='nvRecognitionCapture';
 top.append(heading,close);header.append(top,accountRow);d.append(header,notice,body);body.append(host);
 const markers=['画像選択','認識結果','登録確認'].map((name,j)=>{const x=make('span');x.append(make('b',String(j+1)),make('span',name));steps.append(x);return x});
 let stage='images',committing=false,checking=false,closed=false,reviewPanel=null,controller=null,isBusy=false,reviewPayload=null;
 select.setAttribute('aria-label','登録先アカウント');const placeholder=make('option','登録先を選択');placeholder.value='';placeholder.disabled=true;select.append(placeholder);
 for(const a of ctx.accounts){const o=make('option',a.name);o.value=a.id;select.append(o)}
 if(ctx.initialAccount&&ctx.accounts.some(a=>a.id===ctx.initialAccount))select.value=ctx.initialAccount;
 const label=make('label','登録先');label.append(select);const accountHint=make('small','最初に登録先のアカウントを選んでください。');accountHint.className='nvRecognitionAccountHint';accountRow.append(label,accountHint);
 function paint(){const idx=stage==='images'?0:stage==='review'?1:2;markers.forEach((x,j)=>{if(j===idx)x.setAttribute('aria-current','step');else x.removeAttribute('aria-current');x.classList.toggle('done',j<idx)});select.disabled=isBusy||checking||committing;accountHint.hidden=true;close.disabled=committing;notice.hidden=!notice.textContent}
 function setStage(next){stage=next;paint()}
 function returnToReview(){reviewPanel?.remove();reviewPanel=null;host.hidden=false;notice.textContent='';setStage('review')}
 select.onchange=async()=>{const payload=reviewPayload,wasConfirm=!!reviewPanel;notice.textContent='';if(wasConfirm)returnToReview();paint();controller?.refresh();if(wasConfirm&&payload&&select.value){try{await submit(payload.report,payload.plan)}catch(e){/* submit displays the reason, review stays intact */}}};
 close.onclick=()=>{if(!committing&&(reviewPanel?.dataset.noChanges==='true'||(!reviewPanel&&!controller?.hasWork())||confirm('画像認識を終了しますか？')))d.close()};
 d.oncancel=e=>{e.preventDefault();close.click()};
 let unlock=null;
 function lockBackground(){const root=document.documentElement,b=document.body,x=window.scrollX,y=window.scrollY;const props=['position','top','left','width','overflow','overscrollBehavior'];const saved=props.map(k=>[k,b.style[k]]),rootOverflow=root.style.overflow,rootOverscroll=root.style.overscrollBehavior,rootScroll=root.style.scrollBehavior;root.style.overflow='hidden';root.style.overscrollBehavior='none';b.style.position='fixed';b.style.top=-y+'px';b.style.left=-x+'px';b.style.width='100%';b.style.overflow='hidden';b.style.overscrollBehavior='none';let released=false;return ()=>{if(released)return;released=true;for(const [k,v] of saved)b.style[k]=v;root.style.overflow=rootOverflow;root.style.overscrollBehavior=rootOverscroll;root.style.scrollBehavior='auto';window.scrollTo(x,y);root.style.scrollBehavior=rootScroll}}
 const vv=window.visualViewport;function fit(){if(!vv)return;d.style.setProperty('--nv-import-height',Math.round(vv.height)+'px')}
 d.onclose=()=>{closed=true;vv?.removeEventListener('resize',fit);controller?.dispose();d.remove();unlock?.();ctx.closed()};
 const search=(query,revision)=>{if(closed||committing||checking||reviewPanel)throw Error('修正できません');return ctx.search(query,revision)};
 const submit=async(report,plan)=>{
  if(closed||committing||checking||reviewPanel||!select.value)throw Error('登録先を選択してください');
  const accountId=select.value;reviewPayload={report,plan};checking=true;notice.textContent='登録内容を確認中…';notice.dataset.kind='pending';paint();
  try{
   const pending=await ctx.review(accountId,report,plan);
   if(closed)return;
   host.hidden=true;reviewPanel=make('section');reviewPanel.className='nvRecognitionSummary';reviewPanel.dataset.noChanges=String(pending.diff.add===0);
   const content=make('div');content.className='nvRecognitionSummaryContent';const title=make('h3','登録内容の確認'),accountLabel=make('p',ctx.accounts.find(a=>a.id===accountId)?.name||'');accountLabel.className='nvRecognitionTarget';
   const stats=make('div');stats.className='nvRecognitionTotals';
   for(const [label,n] of [['読み取り',pending.diff.total],['登録済み',pending.diff.existing],['新規追加',pending.diff.add]]){const box=make('div');box.append(make('small',label),make('strong',String(n)+'体'));stats.append(box)}
   content.append(title,accountLabel,stats);
   const list=make('div');list.className='nvRecognitionDiff';
   const added=pending.diff.rows.filter(r=>r.add),existing=pending.diff.rows.filter(r=>!r.add);
   function appendRows(rows,heading,isAdded){if(!rows.length)return;list.append(make('h4',heading));for(const r of rows){const row=make('div'),img=make('img'),info=make('span'),value=make('span');row.className=isAdded?'nvImportAdded':'nvImportExisting';value.className='nvImportCount';img.alt='';img.loading='lazy';const icon=ctx.icon?.(r.dexNo);if(icon)img.src=icon;else img.hidden=true;info.append(make('span',ctx.name(r.dexNo)),make('small','No. '+r.dexNo));value.append(make('strong',isAdded?'＋'+r.add+'体':'登録済み'),make('small',isAdded?r.existing+' → '+(r.existing+r.add)+'体':'今回検出 '+r.recognized+'体'));row.append(img,info,value);list.append(row)}}
   appendRows(added,'新規登録するキャラ',true);appendRows(existing,'登録済みのキャラ',false);
   content.append(list);
   const actions=make('div'),back=make('button','認識結果へ戻る'),save=make('button',pending.diff.add?pending.diff.add+'体を登録':'追加する個体なし');actions.className='nvRecognitionSummaryActions';save.className='nvPrimary';
   back.onclick=()=>{if(committing)return;returnToReview();controller?.refresh()};
   save.onclick=async()=>{if(committing||checking||closed||select.value!==pending.accountId)return;if(!pending.diff.add){d.close();return}committing=true;save.disabled=back.disabled=true;notice.textContent='保存中…';notice.dataset.kind='pending';paint();try{await ctx.commit(pending);d.close();unlock?.();ctx.success(pending.diff.add,accountId)}catch(e){notice.textContent=e.message||'保存できませんでした';notice.dataset.kind='error';save.disabled=false;back.disabled=false}finally{committing=false;paint()}};
   actions.append(back,save);reviewPanel.append(content,actions);body.append(reviewPanel);notice.textContent='';setStage('confirm');
  }catch(e){if(!closed){if(reviewPanel)returnToReview();notice.textContent=e?.message||'登録内容を確認できませんでした';notice.dataset.kind='error'}throw e}finally{checking=false;paint()}
 };
 document.body.append(d);unlock=lockBackground();try{d.showModal()}catch(e){unlock();d.remove();throw e}fit();vv?.addEventListener('resize',fit);
 try{const frame=make('iframe');frame.title='BOX画像認識';frame.nuvellOptions={search,submit,ownedCount:n=>ctx.ownedCount?.(select.value,n)||0,canStart:()=>!!select.value,stage:setStage,busy:v=>{isBusy=v;paint()}};controller={refresh:()=>frame.contentWindow?.nuvellCaptureController?.refresh(),hasWork:()=>frame.contentWindow?.nuvellCaptureController?.hasWork(),dispose:()=>{frame.contentWindow?.nuvellCaptureController?.dispose();frame.remove()}};frame.addEventListener('load',()=>{if(closed)return;const ready=frame.contentWindow?.nuvellCaptureController;if(ready){notice.textContent='';ready.refresh()}else{notice.textContent='画像認識画面を開けませんでした。閉じてもう一度開いてください。'}paint()});frame.src='./recognition-capture.html?embedded=1&v=51';host.append(frame);paint()}
 catch(e){d.close();throw e}
 return d;
}
root.NuvellRecognitionImportDialog=Object.freeze({open});
})(globalThis);
