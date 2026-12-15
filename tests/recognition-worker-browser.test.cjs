const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright'),fs=require('node:fs');
const fixture=JSON.parse(fs.readFileSync('recognition-browser/fixture.json'));
(async()=>{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();await page.goto('http://127.0.0.1:8765/recognition-review.html');
   const writes=[];page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url())});
   const result=await page.evaluate(async f=>{
    const w=new Worker('recognition-worker.js');let seq=0;
    const send=(data)=>new Promise((resolve,reject)=>{const id=++seq;let phase=data.type;const timer=setTimeout(()=>reject(Error('worker timeout at '+phase)),120000);
     w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
     w.onmessage=({data:m})=>{if(m.id!==id)return;if(m.type==='progress'){phase=m.phase;return;}clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m)};
     w.postMessage({...data,id});
    });
    try{
     let stale=false;try{await send({type:'load',element:'火',revision:'wrong'})}catch(e){stale=e.message.includes('revision')}
     const loaded=await send({type:'load',element:'火',revision:f.revision});
     const crop=Uint8Array.from(f.rgb);
     const {report}=await send({type:'run',element:'火',revision:f.revision,count:3,crops:[crop,null,crop]});
     return {stale,loaded,report};
    }finally{w.terminate()}
   },fixture);
   assert.equal(result.stale,true);assert.equal(result.loaded.count,5);
   assert.equal(result.report.autoRegister,false);assert.equal(result.report.results.length,3);
   assert.deepEqual(result.report.results.map(x=>x.stage1.candidate?.dexNo??null),[fixture.dexNo,null,fixture.dexNo]);
   assert.ok(result.report.results[1].reasons.includes('occluded_capture'));
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'real RGB worker smoke passed');
   const f=JSON.parse(fs.readFileSync('recognition-browser/fixture-screen.json'));
   await page.route('**/catalog/terminal-candidate/manifest.json',r=>r.fulfill({json:{schema:1,contentRevision:f.revision,activeDexNos:f.expected.filter((n,i,a)=>a.indexOf(n)===i),retiredTo:{}}}));
   await page.goto('http://127.0.0.1:8765/recognition-capture.html');
   await page.locator('#files').setInputFiles('recognition-browser/fixture-screen.png');
   await page.locator('#count').waitFor({state:'visible'});
   await page.locator('#count').fill(String(f.expected.length));
   await page.locator('#run').click();
   await page.waitForFunction(()=>!document.getElementById('review').hidden||document.getElementById('error').textContent,{},{timeout:180000});
   assert.equal(await page.locator('#error').textContent(),'');
   assert.ok(await page.locator('#review').isVisible());
   await page.locator('#pending').uncheck();
   const actual=await page.locator('#rows strong').allTextContents();
   assert.match(await page.locator('#progress').textContent(),/認識完了.*秒/);
   assert.deepEqual(actual.map(t=>[Number(t.match(/^#(\d+)/)[1]),Number(t.match(/（No\. (\d+)）$/)?.[1])]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]),f.expected);
   assert.equal(await page.locator('#rows canvas.source-thumb').count(),f.expected.length);
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'real five-attribute screenshot-to-review smoke passed:',actual.length,'slots');
   // Exercise remote release resolution and digest validation without publishing
   // test fixtures or contacting an external service.
   const crypto=require('node:crypto'),path=require('node:path'),dir='recognition-browser';
   const desc=name=>{const b=fs.readFileSync(path.join(dir,name));return {path:name,bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')}};
   const pointer={schema:1,revision:f.revision,commit:'a'.repeat(40),manifest:desc('manifest.json'),runtime:{js:desc('opencv.js'),wasm:fs.readdirSync(dir).filter(x=>x.endsWith('.wasm')).map(desc)}};
   const remote='https://raw.githubusercontent.com/mainnkrafuto-dev/nuvell-preview/';
   await page.route('https://mainnkrafuto-dev.github.io/nuvell-preview/**',async r=>{
    const name=new URL(r.request().url()).pathname.split('/').at(-1);
    if(!/^[a-z0-9.-]+$/.test(name)||!fs.existsSync(name)||!fs.statSync(name).isFile())return r.abort();
    await r.fulfill({path:name,contentType:name.endsWith('.js')?'application/javascript':'text/html'});
   });
   await page.route(remote+'**',async r=>{
    const u=r.request().url(),headers={'access-control-allow-origin':'*'};
    if(u===remote+'recognition-assets/release.json')return r.fulfill({json:pointer,headers});
    if(!u.startsWith(remote+pointer.commit+'/'))return r.abort();
    const name=u.split('/').at(-1);if(!/^[a-zA-Z0-9_.-]+$/.test(name)||!fs.existsSync(path.join(dir,name)))return r.abort();
    await r.fulfill({path:path.join(dir,name),headers,contentType:'application/octet-stream'});
   });
   await page.goto('https://mainnkrafuto-dev.github.io/nuvell-preview/recognition-review.html');
   const remoteResult=await page.evaluate(async f=>{
    const w=new Worker('recognition-worker.js');let id=0;
    const send=data=>new Promise((resolve,reject)=>{const token=++id;const timer=setTimeout(()=>reject(Error('remote worker timeout')),120000);w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};w.onmessage=({data:m})=>{if(m.id!==token||m.type==='progress')return;clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m)};w.postMessage({...data,id:token})});
    try{const loaded=await send({type:'load',element:'火',revision:f.revision});const {report}=await send({type:'run',element:'火',revision:f.revision,count:1,crops:[Uint8Array.from(f.rgb)]});return {loaded,id:report.results[0].stage1.candidate?.dexNo}}
    finally{w.terminate()}
   },fixture);
   assert.equal(remoteResult.loaded.count,5);assert.equal(remoteResult.id,fixture.dexNo);
   const cacheResult=await page.evaluate(async f=>{
    const w=new Worker('recognition-worker.js');
    try{
     const report=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('mixed remote timeout')),120000);
      w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
      w.onmessage=({data:m})=>{if(m.type==='progress')return;clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};
      const crop=Uint8Array.from(f.rgb);
      // Supply reliable synthetic fire badge; identical physical slots.
      for(let y=5;y<=31;y++)for(let x=4;x<=30;x++)if((x-17)**2+(y-18)**2<196)crop.set([245,15,8],(y*106+x)*3);
      w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:2,crops:[crop,crop]});
     });return {ids:report.results.map(r=>r.stage1.candidate?.dexNo),metrics:report.performanceMetrics}
    }finally{w.terminate()}
   },fixture);
   assert.deepEqual(cacheResult.ids,[fixture.dexNo,fixture.dexNo]);
   assert.ok(cacheResult.metrics.workerMs>=0&&cacheResult.metrics.recognitionMs>=0);
   assert.ok(cacheResult.metrics.assets.blockHits>0&&cacheResult.metrics.assets.smallHits>0);
   assert.ok(cacheResult.metrics.assets.peakDecodedBytes<=48*1024*1024);
   console.log(engine.name(),'recognition cache metrics',JSON.stringify(cacheResult.metrics));
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'pinned remote reference and verified WASM runtime passed');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
