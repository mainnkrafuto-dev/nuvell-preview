/* BOX image import dialog. The app owns all inventory writes. */
(function(root){'use strict';
function open(ctx){
 const make=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
 const d=make('dialog');d.className='nvRecognitionImport';const header=make('header'),heading=make('strong','BOX画像から登録'),close=make('button','閉じる'),body=make('div'),notice=make('p');notice.setAttribute('role','status');
 header.append(heading,close);d.append(header,notice,body);let frame=null,committing=false,checking=false,closed=false,reviewPanel=null;
 const select=make('select');select.setAttribute('aria-label','登録先アカウント');const placeholder=make('option','登録先を選択');placeholder.value='';select.append(placeholder);
 for(const a of ctx.accounts){const o=make('option',a.name);o.value=a.id;select.append(o)}
 const start=make('button','スクショを選択する');start.disabled=true;select.onchange=()=>{start.disabled=!select.value};
 body.append(make('p','登録先アカウント'),select,make('p','画像から読み取った所持数に足りない個体だけ追加します。登録済みの個体・実・編成は変更しません。'),start);
 close.onclick=()=>{if(!committing&&(!frame||reviewPanel?.dataset.noChanges==='true'||confirm('画像認識を終了しますか？')))d.close()};
 d.oncancel=e=>{e.preventDefault();close.click()};
 d.onclose=()=>{closed=true;frame?.remove();d.remove();ctx.closed()};
 start.onclick=()=>{
  if(!select.value||frame)return;const accountId=select.value;
  heading.textContent='BOX画像登録 · '+ctx.accounts.find(a=>a.id===accountId).name;
  body.replaceChildren();frame=make('iframe');frame.title='BOX画像認識';frame.setAttribute('allow','');body.append(frame);
  frame.nuvellSearchImport=(query,revision)=>{if(closed||committing||checking||reviewPanel)throw Error('修正できません');return ctx.search(query,revision)};
  frame.nuvellImport=async(report,plan)=>{
   if(closed||committing||checking||reviewPanel)throw Error('登録処理中です');
   checking=true;notice.textContent='登録先を確認中…';
   try{
    const pending=await ctx.review(accountId,report,plan);
    if(closed)return;
    frame.hidden=true;reviewPanel=make('section');reviewPanel.className='nvRecognitionSummary';reviewPanel.dataset.noChanges=String(pending.diff.add===0);
    reviewPanel.append(make('h2','登録内容の確認'),make('p','画像から認識 '+pending.diff.total+'体 / 登録済み '+pending.diff.existing+'体 / 新規追加 '+pending.diff.add+'体'),make('p','既存の所持数が多い場合も削除しません。'));
    const list=make('div');list.className='nvRecognitionDiff';
    for(const r of pending.diff.rows.filter(x=>x.add)){const row=make('div');row.append(make('span',ctx.name(r.dexNo)),make('strong',r.existing+' → '+(r.existing+r.add)+'体'));list.append(row)}
    reviewPanel.append(list);
    const back=make('button','認識結果へ戻る'),save=make('button',pending.diff.add?pending.diff.add+'体を登録':'追加する個体なし');save.disabled=!pending.diff.add;
    back.onclick=()=>{if(committing)return;reviewPanel.remove();reviewPanel=null;frame.hidden=false;notice.textContent=''};
    save.onclick=async()=>{if(committing||closed||!pending.diff.add)return;committing=true;save.disabled=back.disabled=close.disabled=true;notice.textContent='保存中…';try{await ctx.commit(pending);d.close();ctx.success(pending.diff.add)}catch(e){notice.textContent=e.message||'保存できませんでした';save.disabled=false;back.disabled=false;close.disabled=false}finally{committing=false}};
    reviewPanel.append(back,save);body.append(reviewPanel);notice.textContent='';
   }finally{checking=false;if(!reviewPanel&&!closed)notice.textContent=''}
  };
  frame.src='./recognition-capture.html?ncc=fft-contig&final=selective&initial=adaptive&coarse=simd-seeded&accept=bounded-boundary';
 };
 document.body.append(d);d.showModal();return d;
}
root.NuvellRecognitionImportDialog=Object.freeze({open});
})(globalThis);
