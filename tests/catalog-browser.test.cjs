const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const master=require('../catalog/verified/master.json');
const root=path.resolve('nuvell-base/catalog');
const url='http://127.0.0.1:8765/';
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:{width:440,height:956}});const errors=[],detailRequests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/catalog/verified/details/'))detailRequests.push(r.url())});
 await page.route('https://accounts.google.com/**',r=>r.abort());
 await page.route('https://game.technophere.com/**',r=>r.abort());
 await page.route('https://mainnkrafuto-dev.github.io/nuvell/catalog/**',r=>{const name=new URL(r.request().url()).pathname.split('/').pop();if(r.request().resourceType()==='image')return r.abort();const p=path.join(root,name);if(!name.endsWith('.json')||!fs.existsSync(p))return r.fulfill({status:404,body:'not found'});return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(p)})});
 await page.goto(url);await page.waitForFunction(()=>window.nuvellCatalogAudit?.().total===3987);
 const audit=await page.evaluate(()=>window.nuvellCatalogAudit());assert.deepEqual(audit.coverage,{race:3987,battleType:3987,shot:3987});
 assert.equal(detailRequests.length,0);
 await page.locator('#filters button').filter({hasText:'全キャラ'}).click();
 const q=page.locator('#q');const jecht=page.locator('.tile[data-dex="3157"]');
 for(const query of ['ティーダの父親','ちちおや','3157']){await q.fill(query);await jecht.waitFor({state:'visible'});assert.equal(await jecht.getAttribute('aria-label'),'ジェクト')}
 await jecht.click();await page.locator('.detailtraits').filter({hasText:'亜人'}).waitFor({state:'visible'});assert.match(await page.locator('.detailtraits').textContent(),/亜人/);
 await q.fill('1267');await page.locator('.tile[data-dex="1267"]').waitFor({state:'visible'});await q.fill('1276');await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('0 /'));assert.equal(await page.locator('.tile[data-dex="1276"]').count(),0);await page.locator('#rarityToggle').uncheck();await page.locator('.tile[data-dex="1276"]').waitFor({state:'visible'});
 assert.equal(detailRequests.length,0);
 const detail=await page.evaluate(()=>NuvellDetails.get(3157));assert.equal(detail.statsWithTasu['Lv極'].attack,'24134');assert.equal(detailRequests.length,1);
 const detail2=await page.evaluate(()=>NuvellDetails.get(3157));assert.equal(detail2.dexNo,3157);assert.equal(detailRequests.length,1);
 assert.deepEqual(errors,[]);
 console.log(engine.name()+': full 3987 catalog, formal name search, rarity, traits, on-demand details PASS');
 }finally{await browser.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});
