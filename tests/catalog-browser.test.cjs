const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const manifest=require('../catalog/terminal-candidate/manifest.json');
const total=manifest.activeDexNos.length+manifest.historicalDexNos.length;
const root=path.resolve('nuvell-base/catalog');
const url='http://127.0.0.1:8765/';
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:{width:440,height:956}});const errors=[],detailRequests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/catalog/terminal-candidate/details/'))detailRequests.push(r.url())});
 await page.route('https://accounts.google.com/**',r=>r.abort());
 await page.route('https://game.technophere.com/**',r=>r.abort());
 await page.route('https://mainnkrafuto-dev.github.io/nuvell/catalog/**',r=>{const name=new URL(r.request().url()).pathname.split('/').pop();if(r.request().resourceType()==='image')return r.abort();const p=path.join(root,name);if(!name.endsWith('.json')||!fs.existsSync(p))return r.fulfill({status:404,body:'not found'});return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(p)})});
 await page.goto(url);await page.waitForFunction(n=>window.nuvellCatalogAudit?.().total===n,total);
 const audit=await page.evaluate(()=>window.nuvellCatalogAudit());assert.deepEqual(audit.coverage,{race:total,battleType:total,shot:total});
 assert.equal(detailRequests.length,0);
 await page.locator('#filters button').filter({hasText:'全キャラ'}).click();
 const q=page.locator('#q');const jecht=page.locator('.tile[data-dex="3157"]');
 for(const query of ['ティーダの父親','ちちおや','3157']){await q.fill(query);await jecht.waitFor({state:'visible'});assert.equal(await jecht.getAttribute('aria-label'),'ジェクト')}
 await jecht.click();await page.locator('.detailtraits').filter({hasText:'亜人'}).waitFor({state:'visible'});assert.match(await page.locator('.detailtraits').textContent(),/亜人/);
 await q.fill('1267');await page.locator('.tile[data-dex="1267"]').waitFor({state:'visible'});await q.fill('1276');await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('0 /'));assert.equal(await page.locator('.tile[data-dex="1276"]').count(),0);await page.locator('#rarityToggle').uncheck();await page.locator('.tile[data-dex="1276"]').waitFor({state:'visible'});
 assert.equal(detailRequests.length,0);
 await q.fill('9037');await page.locator('.tile[data-dex="9037"]').waitFor({state:'visible'});assert.equal(await page.locator('.tile[data-dex="9037"]').getAttribute('aria-label'),'桜');await q.fill(String(manifest.retiredTo['5885']));await page.locator('.tile[data-dex="'+manifest.retiredTo['5885']+'"]').waitFor({state:'visible'});await q.fill('5885');await page.waitForFunction(n=>document.querySelector('#status').textContent.startsWith('0 / '+n),manifest.activeDexNos.length);assert.equal(await page.locator('.tile[data-dex="5885"]').count(),0);
 // The published candidate's reviewed labels must reach the actual catalog UI.
 for(const [dex,label] of [[204,'オリガ'],[687,'クシナダ'],[758,'ヤマトタケル'],[973,'ツクヨミ'],[3357,'高杉晋助'],[5843,'エミリア＆スバル'],[5331,'アテナ'],[5908,'カウシーディヤ'],[9038,'桜（描き下ろし）'],[4143,'那由他']]){
  await q.fill(String(dex));const tile=page.locator('.tile[data-dex="'+dex+'"]');await tile.waitFor({state:'visible'});assert.equal(await tile.getAttribute('aria-label'),label);
 }
 // Names and art relationships must never collapse independent dex identities.
 for(const [a,b] of [[3357,3358],[5843,9469],[5331,5332],[5908,7119],[9037,9038]]){
  for(const dex of [a,b]){await q.fill(String(dex));await page.locator('.tile[data-dex="'+dex+'"]').waitFor({state:'visible'});}
 }
 // Keep the preceding no-eager-detail guarantee valid for the newly added forms too.
 assert.equal(detailRequests.length,0);
 const detail=await page.evaluate(()=>NuvellDetails.get(3157));assert.equal(detail.statsWithTasu['Lv極'].attack,'24134');assert.equal(detailRequests.length,1);
 const detail2=await page.evaluate(()=>NuvellDetails.get(3157));assert.equal(detail2.dexNo,3157);assert.equal(detailRequests.length,1);
 const nayuta=await page.evaluate(()=>NuvellDetails.get(4143));assert.equal(nayuta.fullName,'禁忌ノ狂鬼 那由他');assert.equal(nayuta.statsWithTasu['Lv極'].speed,'429.43');
 await page.locator('#nav [data-page=team]').click();await page.getByRole('button',{name:'＋ 新規作成',exact:true}).click();await page.getByRole('button',{name:'クエストを選択',exact:true}).click();await page.getByRole('button',{name:'禁忌の獄・深淵',exact:true}).click();const abyss=page.locator('.nvQuestChoice');assert.equal(await abyss.count(),5);for(const [name,id] of [['火獄の無量大数',6177],['水獄の阿頼耶',5462],['木獄の涅槃寂静',6280],['光獄の刹那',3412],['闇獄の那由他',4143]]){const row=abyss.filter({hasText:name});assert.equal(await row.count(),1);const image=row.locator('img');assert((await image.getAttribute('src')).endsWith('/'+id+'.webp'));await image.evaluate(el=>el.decode());}await abyss.filter({hasText:'闇獄の那由他'}).click();await page.getByRole('button',{name:'クエスト：闇獄の那由他',exact:true}).waitFor();await page.getByRole('button',{name:'守護獣を選択',exact:true}).click();const guardian=page.locator('.nvGuardianChoice').first();await guardian.waitFor();const guardianName=await guardian.locator('span').innerText();const guardianSheet=page.locator('.nvGuardianSheet');assert.equal(await guardianSheet.locator('.nvSheetHandle').count(),1);assert.equal(await guardianSheet.evaluate(el=>getComputedStyle(el,'::before').display),'none');assert.equal(await guardianSheet.getByRole('button',{name:'適用',exact:true}).count(),0);await guardian.click();await guardianSheet.waitFor({state:'detached'});await page.getByRole('button',{name:'守護獣：'+guardianName,exact:true}).waitFor();await page.getByRole('button',{name:'守護獣：'+guardianName,exact:true}).click();await page.locator('.nvGuardianChoice[aria-pressed=true]').waitFor();await guardianSheet.getByRole('button',{name:'解除',exact:true}).click();await guardianSheet.waitFor({state:'detached'});await page.getByRole('button',{name:'守護獣を選択',exact:true}).click();await page.locator('.nvGuardianChoice').filter({hasText:guardianName}).first().click();await guardianSheet.waitFor({state:'detached'});await page.getByPlaceholder('編成名',{exact:true}).fill('深淵アイコン検証');await page.getByRole('button',{name:'保存',exact:true}).click();const overview=page.locator('.nvTeamListCard').filter({hasText:'深淵アイコン検証'});await overview.waitFor();assert((await overview.locator('.nvTeamSummaryBoss img').getAttribute('src')).endsWith('/4143.webp'));assert.equal(await overview.locator('.nvTeamSummaryGuardian span').innerText(),guardianName);assert.equal(await overview.locator('.nvTeamSummaryGuardian img').evaluate(el=>el.getBoundingClientRect().width),40);const geometry=await overview.evaluate(card=>{const summary=card.querySelector('summary'),head=summary.querySelector('.nvTeamSummaryHead'),boss=head.querySelector('.nvTeamSummaryBoss img').getBoundingClientRect(),guardian=head.querySelector('.nvTeamSummaryGuardian img').getBoundingClientRect(),title=head.querySelector('.nvTeamSummaryTitle').getBoundingClientRect(),quest=head.querySelector('.nvTeamSummaryQuest').getBoundingClientRect();const baseline=card.cloneNode(true),s=baseline.querySelector('summary');s.querySelector('.nvTeamSummaryHead').remove();s.prepend(document.createTextNode('深淵アイコン検証'));const small=document.createElement('small');small.textContent='闇獄の那由他';s.insertBefore(small,s.querySelector('.fruitTeamPanel'));baseline.style.visibility='hidden';card.after(baseline);const original=baseline.getBoundingClientRect();baseline.remove();return {width:card.getBoundingClientRect().width,height:card.getBoundingClientRect().height,oldWidth:original.width,oldHeight:original.height,bossWidth:boss.width,guardianWidth:guardian.width,bossX:boss.left,guardianX:guardian.left,titleX:title.left,titleY:title.top,questY:quest.top,bossY:boss.top,bossBottom:boss.bottom,questBottom:quest.bottom,marker:getComputedStyle(summary).listStyleType,arrow:getComputedStyle(head.querySelector('.nvTeamSummaryTitle'),'::before').borderLeftWidth}});assert.equal(geometry.bossWidth,geometry.guardianWidth);assert(geometry.bossX<geometry.titleX&&geometry.titleX<geometry.guardianX,JSON.stringify(geometry));assert(geometry.bossY<=geometry.titleY+3&&geometry.bossBottom>=geometry.questBottom-3,JSON.stringify(geometry));assert.equal(geometry.marker,'none');assert.equal(geometry.arrow,'6px');assert(Math.abs(geometry.width-geometry.oldWidth)<=1&&geometry.height<=geometry.oldHeight+1,JSON.stringify(geometry));
 const old=await page.evaluate(()=>NuvellDetails.get(5885));assert.equal(old.dexNo,5885);assert.deepEqual(errors,[]);
 // Exercise real app dialog, account choice, guarded commit and IndexedDB
 // reload. Only the public reference service is mocked; worker/capture
 // contracts are covered separately by the recognition browser tests.
 const dex=9037;assert(manifest.activeDexNos.includes(dex));
 const rows=[{dexNo:dex,element:'火',acquisition:'gacha',mappingStatus:'active',terminalCandidates:[dex]}];
 await page.route('**/recognition-assets.js?*',r=>r.fulfill({contentType:'application/javascript',body:'globalThis.NuvellRecognitionAssets={release:async()=>({base:null,manifest:{metadata:{}}}),verified:async()=>new TextEncoder().encode('+JSON.stringify(JSON.stringify(rows))+')};'}));
 const before=await page.evaluate(()=>NuvellPreviewStorage.read()),account=before.ids[1],initial=before.owned[account+':'+dex]||0;
 await page.reload();await page.waitForFunction(n=>window.nuvellCatalogAudit?.().total===n,total);
 
 await page.locator('#nav [data-page=account]').click();
 async function submitImport(){
  assert.equal(await page.locator('#panel .guestPanel').evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#panel > h2'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'cloud/guest panels remain above account heading');
  await page.getByRole('button',{name:'スクリーンショットから自動登録',exact:true}).click();
  const dialog=page.locator('.nvRecognitionImport'),frame=dialog.frameLocator('iframe'),add=frame.getByRole('button',{name:'＋ スクショを追加'});await add.waitFor();await page.waitForFunction(()=>Boolean(document.querySelector('.nvRecognitionImport iframe')?.contentWindow?.nuvellCaptureController));const destination=dialog.getByRole('combobox',{name:'登録先アカウント'});assert.equal(await destination.inputValue(),'');assert.equal(await add.isDisabled(),true);await destination.selectOption(account);await page.waitForFunction(()=>document.querySelector('.nvRecognitionImport iframe')?.contentDocument?.querySelector('body > div')?.shadowRoot?.getElementById('add-files')?.disabled===false);assert.equal(await add.isEnabled(),true);assert.equal(await dialog.locator('iframe').count(),1);
  await page.evaluate(async ({rows,manifest,count})=>{
   const candidate=rows[0],results=Array.from({length:count},(_,slot)=>({slot,proposal:candidate,stage1:{candidate},passesExperimentalDoubleCheck:true,headTail:{head:true,tail:true}}));
   const registrationReview=NuvellRecognitionOrdered.registration(results,new Map(rows.map(r=>[r.dexNo,r]))),report={status:'experimental_review_only',autoRegister:false,expectedElement:'mixed',expectedAcquisition:'gacha',terminalRevision:manifest.contentRevision,capture:{provenance:results.map(()=>({}))},results,registrationReview};
   await document.querySelector('.nvRecognitionImport iframe').nuvellOptions.submit(report,NuvellRecognitionReview.prepare(report,manifest));
  },{rows,manifest,count:initial+2});
  await dialog.getByRole('heading',{name:'登録内容の確認'}).waitFor();return dialog;
 }
 let dialog=await submitImport();assert.match(await dialog.innerText(),/新規追加\s+2体/);assert.equal((await page.evaluate(()=>NuvellPreviewStorage.read())).owned[account+':'+dex]||0,initial);
 // Uncommitted additions still require confirmation before abandoning them.
 let exitPrompts=0;const decline=async prompt=>{exitPrompts++;await prompt.dismiss()};page.once('dialog',decline);await dialog.getByRole('button',{name:'閉じる',exact:true}).click();assert.equal(exitPrompts,1);assert.equal(await dialog.isVisible(),true);assert.equal((await page.evaluate(()=>NuvellPreviewStorage.read())).owned[account+':'+dex]||0,initial);
 await dialog.getByRole('button',{name:'2体を登録',exact:true}).click();await dialog.waitFor({state:'detached'});
 let after=await page.evaluate(()=>NuvellPreviewStorage.read());assert.equal(after.owned[account+':'+dex],initial+2);for(const [id,x] of Object.entries(before.individuals))assert.deepEqual(after.individuals[id],x);assert.deepEqual(after.teamPresets,before.teamPresets);
 await page.locator('#nav [data-page=account]').click();const undo=page.getByRole('button',{name:'直前のBOX登録を取り消す',exact:true});await undo.waitFor();page.once('dialog',d=>d.accept());await undo.click();await undo.waitFor({state:'detached'});
 const reverted=await page.evaluate(()=>NuvellPreviewStorage.read());const withoutRevision=({revision,...v})=>v;assert.deepEqual(withoutRevision(reverted),withoutRevision(before));
 dialog=await submitImport();assert.match(await dialog.innerText(),/新規追加\s+2体/);await dialog.getByRole('button',{name:'2体を登録',exact:true}).click();await dialog.waitFor({state:'detached'});after=await page.evaluate(()=>NuvellPreviewStorage.read());assert.equal(after.owned[account+':'+dex],initial+2);console.log(engine.name()+': BOX import undo and re-registration PASS');
 await page.reload();await page.waitForFunction(n=>window.nuvellCatalogAudit?.().total===n,total);await page.locator('#nav [data-page=account]').click();dialog=await submitImport();assert.match(await dialog.innerText(),/新規追加\s+0体/);assert.equal(await dialog.getByRole('button',{name:'追加する個体なし'}).isEnabled(),true);page.on('dialog',decline);await dialog.getByRole('button',{name:'追加する個体なし',exact:true}).click();await dialog.waitFor({state:'detached'});page.off('dialog',decline);assert.equal(exitPrompts,1,'no-change result should close without confirmation');assert.deepEqual(await page.evaluate(()=>NuvellPreviewStorage.read()),after);assert.deepEqual(errors,[]);
 console.log(engine.name()+': BOX image import dialog, committed difference, reload and repeat protection PASS');
 console.log(engine.name()+': expanded active catalog, formal name search, rarity, traits, on-demand details PASS');
 }finally{await browser.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});
