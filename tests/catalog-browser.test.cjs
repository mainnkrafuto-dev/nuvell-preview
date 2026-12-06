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
 await q.fill('9037');await page.locator('.tile[data-dex="9037"]').waitFor({state:'visible'});assert.equal(await page.locator('.tile[data-dex="9037"]').getAttribute('aria-label'),'桜（通常）');await q.fill(String(manifest.retiredTo['5885']));await page.locator('.tile[data-dex="'+manifest.retiredTo['5885']+'"]').waitFor({state:'visible'});await q.fill('5885');await page.waitForFunction(n=>document.querySelector('#status').textContent.startsWith('0 / '+n),manifest.activeDexNos.length);assert.equal(await page.locator('.tile[data-dex="5885"]').count(),0);
 // The published candidate's reviewed labels must reach the actual catalog UI.
 for(const [dex,label] of [[204,'オリガ（通常）'],[687,'クシナダ'],[758,'ヤマトタケル'],[973,'ツクヨミ'],[3357,'高杉晋助'],[5843,'エミリア＆スバル'],[5331,'アテナ（通常）'],[5908,'カウシーディヤ（通常）'],[9038,'桜（描き下ろし）']]){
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
 const old=await page.evaluate(()=>NuvellDetails.get(5885));assert.equal(old.dexNo,5885);assert.deepEqual(errors,[]);
 console.log(engine.name()+': expanded active catalog, formal name search, rarity, traits, on-demand details PASS');
 }finally{await browser.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});
