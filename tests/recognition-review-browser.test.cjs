const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const manifest={schema:1,contentRevision:'fixture',activeDexNos:[10,11,12],retiredTo:{}};
const results=[10,10,2,11].map((dexNo,slot)=>({slot,stage1:{candidate:{dexNo}},proposal:{dexNo},passesExperimentalDoubleCheck:slot!==3,headTail:{head:true,tail:true}}));
const slots=results.map((r,i)=>({slot:i,sourceDexNo:r.proposal.dexNo,targetCandidates:i===2?[11,12]:[r.proposal.dexNo],suggestedDexNo:i===2?null:r.proposal.dexNo,mappingDecision:i===2?'choose_target':'exact_active',mappingReasons:[],decision:i===2?'mapping_review':i===3?'recognition_review':'registration_preview',autoRegister:false}));
const report={status:'experimental_review_only',autoRegister:false,terminalRevision:'fixture',results,registrationReview:{autoRegister:false,slots}};
async function test(engine){
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const writes=[],errors=[];
  page.on('request',req=>{if(req.method()!=='GET')writes.push(req.url())});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/catalog/terminal-candidate/manifest.json',r=>r.fulfill({json:manifest}));
  await page.goto('http://127.0.0.1:8765/recognition-review.html');
  const snapshot=()=>page.evaluate(()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage)}));
  const before=await snapshot();
  const load=body=>page.locator('#file').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
  await load(report);await page.locator('#main').waitFor({state:'visible'});
  assert.match(await page.locator('#stats').innerText(),/確認済 2.*未確認 2/);
  assert.equal(await page.locator('#preview').isDisabled(),true);
  await page.getByLabel('個体 3 の進化先',{exact:true}).selectOption('12');
  await page.locator('#rows section').nth(2).getByRole('button',{name:'確認',exact:true}).click();
  await page.locator('#rows section').nth(3).getByRole('checkbox').check();
  assert.equal(await page.locator('#preview').isDisabled(),false);
  await page.locator('#preview').click();assert.match(await page.locator('#output').innerText(),/No\. 10 × 2/);assert.match(await page.locator('#output').innerText(),/No\. 12 × 1/);
  await page.locator('#pending').check();assert.equal(await page.locator('#rows section').count(),0);
  await load({...report,terminalRevision:'wrong'});await page.locator('#error').waitFor({state:'visible'});
  assert.match(await page.locator('#error').innerText(),/一致しません/);
  assert.equal(await page.locator('#main').isHidden(),true);
  assert.deepEqual(await snapshot(),before);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
(async()=>{for(const engine of [chromium,webkit])await test(engine);console.log('recognition review browser regression passed')})().catch(e=>{console.error(e);process.exitCode=1});
