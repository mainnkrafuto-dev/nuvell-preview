const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright'),fs=require('node:fs');
const fixture=JSON.parse(fs.readFileSync('recognition-browser/fixture.json'));
(async()=>{
 require('./recognition-layout-limit.test.cjs')();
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
     let oversized=0;for(const data of [{type:'run-mixed',revision:f.revision,count:2001,crops:[]},{type:'run-screenshots',revision:f.revision,count:1,images:Array(61).fill(null)},{type:'run-mixed',revision:f.revision,count:1,crops:[new Uint8Array(5)]}]){try{await send(data)}catch(e){if(/invalid mixed crop|invalid screenshot count/.test(e.message))oversized++}}
     let stale=false;try{await send({type:'load',element:'火',revision:'wrong'})}catch(e){stale=e.message.includes('revision')}
     const loaded=await send({type:'load',element:'火',revision:f.revision});
     const crop=Uint8Array.from(f.rgb);
     const {report}=await send({type:'run',element:'火',revision:f.revision,count:3,crops:[crop,null,crop]});
     return {stale,oversized,loaded,report};
    }finally{w.terminate()}
   },fixture);
   assert.equal(result.stale,true);assert.equal(result.oversized,3);assert.equal(result.loaded.count,5);
   assert.equal(result.report.autoRegister,false);assert.equal(result.report.results.length,3);
   assert.deepEqual(result.report.results.map(x=>x.stage1.candidate?.dexNo??null),[fixture.dexNo,null,fixture.dexNo]);
   assert.ok(result.report.results[1].reasons.includes('occluded_capture'));
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'real RGB worker smoke passed');
   // Verify the actual shipped contiguous runtime against the old FFT
   // using the same public crop and full worker scoring path in both engines.
   const fftParity=await page.evaluate(async f=>{
    async function run(nccBackend,coarseBackend='simd'){
     const w=new Worker('recognition-worker.js');
     try{return await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('FFT parity timeout')),120000);
      w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
      w.onmessage=({data:m})=>{if(m.type==='progress')return;clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};
      const crop=Uint8Array.from(f.rgb);
      for(let y=5;y<=31;y++)for(let x=4;x<=30;x++)if((x-17)**2+(y-18)**2<196)crop.set([245,15,8],(y*106+x)*3);
      w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:2,crops:[crop,crop],nccBackend,coarseBackend,finalPolicy:'selective',initialPolicy:'adaptive',acceptPolicy:'bounded'});
     })}finally{w.terminate()}
    }
    const old=await run('fft'),next=await run('fft-contig'),seeded=await run('fft-contig','simd-seeded');
    const summary=r=>({results:r.results,autoRegister:r.autoRegister,backend:r.performanceMetrics.nccBackend,fft:r.performanceMetrics.precision.fft,coarse:r.performanceMetrics.coarse.screening?.backend,acceptance:r.boundedAcceptance,registration:r.registrationReview});
    return [summary(old),summary(next),summary(seeded)];
   },fixture);
   assert.equal(fftParity[0].backend,'fft');assert.equal(fftParity[1].backend,'fft-contig');
   assert.equal(fftParity[1].fft.backend,'fft-simd-contiguous-experimental');
   assert.ok(fftParity[1].fft.calls>0);assert.equal(fftParity[0].fft.calls,fftParity[1].fft.calls);
   assert.equal(fftParity[0].autoRegister,false);assert.equal(fftParity[1].autoRegister,false);
   assert.deepEqual(fftParity[0].results,fftParity[1].results);
   assert.equal(fftParity[2].coarse,'simd-seeded-bounded-exact');assert.deepEqual(fftParity[2].results,fftParity[1].results);assert.deepEqual(fftParity[2].acceptance,fftParity[1].acceptance);assert.deepEqual(fftParity[2].registration,fftParity[1].registration);
   assert.deepEqual(fftParity[1].results.map(r=>r.stage1.candidate?.dexNo),[fixture.dexNo,fixture.dexNo]);
   console.log(engine.name(),'shipped contiguous FFT worker parity passed');
   const f=JSON.parse(fs.readFileSync('recognition-browser/fixture-screen.json'));
   await page.route('**/catalog/terminal-candidate/manifest.json',r=>r.fulfill({json:{schema:1,contentRevision:f.revision,activeDexNos:f.expected.filter((n,i,a)=>a.indexOf(n)===i),retiredTo:{}}}));
   await page.goto('http://127.0.0.1:8765/recognition-capture.html');
   await page.locator('#files').setInputFiles('recognition-browser/fixture-screen.png');
   await page.waitForFunction(()=>!document.getElementById('count-wrap').hidden||!document.getElementById('run').disabled||document.getElementById('error').textContent);
   assert.equal(await page.locator('#error').textContent(),'');
   if(await page.locator('#count').isVisible())await page.locator('#count').fill(String(f.expected.length));else assert.match(await page.locator('#count-status').textContent(),new RegExp(' / '+f.expected.length+'体
   await page.locator('#run').click();
   await page.waitForFunction(()=>!document.getElementById('review').hidden||document.getElementById('error').textContent,{},{timeout:180000});
   assert.equal(await page.locator('#error').textContent(),'');
   assert.ok(await page.locator('#review').isVisible());
   const actual=await page.locator('#rows [data-slot]').evaluateAll(es=>es.map(e=>[Number(e.dataset.slot),Number(e.dataset.sourceDex)]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]));
   assert.match(await page.locator('#progress').textContent(),/認識完了.*秒/);
   assert.deepEqual(actual,f.expected);
   assert.equal(await page.locator('#rows canvas.source-thumb').count(),f.expected.length);
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'real five-attribute screenshot-to-review smoke passed:',actual.length,'slots');
   // Large real-WASM mixed worker test: five known public images, 400
   // separate physical slots each. This deliberately measures exact-duplicate
   // reuse, not 2000 unique artworks or screenshot row extraction.
   const scale=await page.evaluate(async f=>{
    const im=new Image();im.src='recognition-browser/fixture-screen.png';await im.decode();
    const c=document.createElement('canvas');c.width=c.height=106;const ctx=c.getContext('2d',{willReadFrequently:true});
    const samples=[];
    for(let g=0;g<5;g++){const k=g*6,x=[40,168,296,424,552][k%5],y=465+Math.round(Math.floor(k/5)*125.9);ctx.drawImage(im,x,y,106,106,0,0,106,106);const rgba=ctx.getImageData(0,0,106,106).data,q=new Uint8Array(106*106*3);for(let i=0,j=0;i<rgba.length;i+=4){q[j++]=rgba[i];q[j++]=rgba[i+1];q[j++]=rgba[i+2]}samples.push(q)}
    const crops=samples.flatMap(q=>Array(400).fill(q)),w=new Worker('recognition-worker.js');
    try{const report=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('2000 slot worker timeout')),120000);w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};w.onmessage=({data:m})=>{if(m.type==='progress')return;clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:crops.length,crops})});
     return {ids:report.results.map(r=>r.stage1.candidate?.dexNo),slots:report.results.map(r=>r.slot),mapping:report.registrationReview.slots.length,autoRegister:report.autoRegister,metrics:report.performanceMetrics,stagedStats:report.stagedStats}
    }finally{w.terminate()}
   },f);
   const expectedScale=Array.from({length:5},(_,g)=>Array(400).fill(f.expected[g*6])).flat();
   assert.deepEqual(scale.ids,expectedScale);assert.deepEqual(scale.slots,Array.from({length:2000},(_,i)=>i));assert.equal(scale.mapping,2000);assert.equal(scale.autoRegister,false);
   assert.equal(scale.metrics.exactCropReuse.duplicateSlots,1995);assert.ok(scale.metrics.precision.scoreCacheHits>0);assert.ok(scale.stagedStats.rankShared>0);
   assert.ok(scale.metrics.assets.peakDecodedBytes<=48*1024*1024);
   console.log(engine.name(),'2000-slot public RGB worker duplicate stress passed',JSON.stringify({metrics:scale.metrics,staged:scale.stagedStats}));
   // Real WASM without exact crop reuse: all 30 fixture positions are
   // repeated 50 times with distinct bytes in the unused bottom border.
   // This isolates cache-independent throughput, not 1500 different
   // artworks, independent game accuracy or screenshot extraction.
   const distinct=await page.evaluate(async f=>{
    const im=new Image();im.src='recognition-browser/fixture-screen.png';await im.decode();
    const c=document.createElement('canvas');c.width=c.height=106;const ctx=c.getContext('2d',{willReadFrequently:true});
    const samples=[];
    for(let k=0;k<f.expected.length;k++){
     const x=[40,168,296,424,552][k%5],y=465+Math.round(Math.floor(k/5)*125.9);
     ctx.drawImage(im,x,y,106,106,0,0,106,106);
     const rgba=ctx.getImageData(0,0,106,106).data,q=new Uint8Array(106*106*3);
     for(let i=0,j=0;i<rgba.length;i+=4){q[j++]=rgba[i];q[j++]=rgba[i+1];q[j++]=rgba[i+2]}
     samples.push(q);
    }
    // The final row is outside all current coarse / precision / badge
    // regions. Encode a unique physical slot number, not a character ID.
    const crops=samples.flatMap((q,k)=>Array.from({length:50},(_,j)=>{
     const n=k*50+j,a=q.slice();a[33696]=n&255;a[33697]=n>>8;return a
    }));
    const w=new Worker('recognition-worker.js');
    try{
     const report=await new Promise((resolve,reject)=>{
      let phase='startup';const timer=setTimeout(()=>reject(Error('distinct crop stress timeout at '+phase)),360000);
      w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
      w.onmessage=({data:m})=>{if(m.type==='progress'){phase=m.phase;return}clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};
      w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:crops.length,crops},crops.map(q=>q.buffer))
     });
     return {ids:report.results.map(r=>r.stage1.candidate?.dexNo),slots:report.results.map(r=>r.slot),mapping:report.registrationReview.slots.length,autoRegister:report.autoRegister,metrics:report.performanceMetrics,retained:report.retainedEvidenceStats,staged:report.stagedStats}
    }finally{w.terminate()}
   },f);
   assert.equal(distinct.ids.length,1500);
   assert.deepEqual(distinct.ids,f.expected.flatMap(n=>Array(50).fill(n)));
   assert.deepEqual(distinct.slots,Array.from({length:1500},(_,i)=>i));assert.equal(distinct.mapping,1500);assert.equal(distinct.autoRegister,false);
   assert.equal(distinct.metrics.exactCropReuse.duplicateSlots,0);assert.equal(distinct.metrics.precision.scoreCacheHits,0);assert.equal(distinct.staged.rankShared,0);
   assert.ok(distinct.metrics.precision.alignmentCacheBytes<=8*1024*1024);assert.ok(distinct.metrics.assets.peakDecodedBytes<=48*1024*1024);assert.ok(distinct.metrics.assets.peakGroupVectorBytes<=8*1024*1024);assert.ok(distinct.retained.stored<=32768);
   console.log(engine.name(),'1500-slot distinct RGB stress passed',JSON.stringify({metrics:distinct.metrics,retained:distinct.retained,staged:distinct.staged}));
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
   // A new immutable release URL must reuse identical verified public bytes.
   await page.addScriptTag({url:'https://mainnkrafuto-dev.github.io/nuvell-preview/recognition-assets.js'});
   const previousCommit=pointer.commit,descriptor=desc('manifest.json');pointer.commit='b'.repeat(40);
   let assetRequests=0;const countAsset=req=>{if(req.url()===remote+pointer.commit+'/'+descriptor.path)assetRequests++};page.on('request',countAsset);
   const reuse=await page.evaluate(async ({base,descriptor})=>{const q=await NuvellRecognitionAssets.verified(new URL(base),descriptor);return q.length},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(reuse,descriptor.bytes);assert.equal(assetRequests,0,'unchanged descriptor fetched after release change');
   const repaired=await page.evaluate(async ({base,descriptor})=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('nuvell-preview-recognition-public-v2',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});await new Promise((resolve,reject)=>{const tx=db.transaction('bytes','readwrite');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);tx.objectStore('bytes').put(new Uint8Array(descriptor.bytes),descriptor.sha256)});db.close();return (await NuvellRecognitionAssets.verified(new URL(base),descriptor)).length},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(repaired,descriptor.bytes);assert.equal(assetRequests,1,'corrupt cache was not re-fetched');page.off('request',countAsset);
   // A new descriptor is not authorized by an old cached hash, and quota
   // failure must not prevent use of valid fetched bytes.
   const fallback=await page.evaluate(async ({base,descriptor})=>{const bad={...descriptor,sha256:'0'.repeat(64)};let rejected=false;try{await NuvellRecognitionAssets.verified(new URL(base),bad)}catch(e){rejected=/checksum/.test(e.message)}const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('nuvell-preview-recognition-public-v2',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});await new Promise((resolve,reject)=>{const tx=db.transaction(['bytes','meta'],'readwrite');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);tx.objectStore('bytes').delete(descriptor.sha256);tx.objectStore('meta').delete(descriptor.sha256)});db.close();const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('quota','QuotaExceededError')};try{return {rejected,bytes:(await NuvellRecognitionAssets.verified(new URL(base),descriptor)).length}}finally{IDBObjectStore.prototype.put=put}},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(fallback.rejected,true);assert.equal(fallback.bytes,descriptor.bytes);pointer.commit=previousCommit;
   console.log(engine.name(),'cross-release content cache, corrupt body, changed digest and quota fallback passed');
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
   assert.ok(cacheResult.metrics.assets.blockHits>0&&(cacheResult.metrics.assets.smallHits>0||cacheResult.metrics.assets.groupHits>0));assert.ok(cacheResult.metrics.assets.groupHits>0);assert.ok(cacheResult.metrics.assets.peakGroupVectorBytes<=8*1024*1024);assert.equal(cacheResult.metrics.assets.groupLoads,cacheResult.metrics.assets.groupBuilds+cacheResult.metrics.assets.groupHits);
   assert.ok(cacheResult.metrics.assets.peakDecodedBytes<=48*1024*1024);
   console.log(engine.name(),'recognition cache metrics',JSON.stringify(cacheResult.metrics));
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'pinned remote reference and verified WASM runtime passed');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
));
   await page.locator('#run').click();
   await page.waitForFunction(()=>!document.getElementById('review').hidden||document.getElementById('error').textContent,{},{timeout:180000});
   assert.equal(await page.locator('#error').textContent(),'');
   assert.ok(await page.locator('#review').isVisible());
   const actual=await page.locator('#rows [data-slot]').evaluateAll(es=>es.map(e=>[Number(e.dataset.slot),Number(e.dataset.sourceDex)]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]));
   assert.match(await page.locator('#progress').textContent(),/認識完了.*秒/);
   assert.deepEqual(actual,f.expected);
   assert.equal(await page.locator('#rows canvas.source-thumb').count(),f.expected.length);
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'real five-attribute screenshot-to-review smoke passed:',actual.length,'slots');
   // Large real-WASM mixed worker test: five known public images, 400
   // separate physical slots each. This deliberately measures exact-duplicate
   // reuse, not 2000 unique artworks or screenshot row extraction.
   const scale=await page.evaluate(async f=>{
    const im=new Image();im.src='recognition-browser/fixture-screen.png';await im.decode();
    const c=document.createElement('canvas');c.width=c.height=106;const ctx=c.getContext('2d',{willReadFrequently:true});
    const samples=[];
    for(let g=0;g<5;g++){const k=g*6,x=[40,168,296,424,552][k%5],y=465+Math.round(Math.floor(k/5)*125.9);ctx.drawImage(im,x,y,106,106,0,0,106,106);const rgba=ctx.getImageData(0,0,106,106).data,q=new Uint8Array(106*106*3);for(let i=0,j=0;i<rgba.length;i+=4){q[j++]=rgba[i];q[j++]=rgba[i+1];q[j++]=rgba[i+2]}samples.push(q)}
    const crops=samples.flatMap(q=>Array(400).fill(q)),w=new Worker('recognition-worker.js');
    try{const report=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('2000 slot worker timeout')),120000);w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};w.onmessage=({data:m})=>{if(m.type==='progress')return;clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:crops.length,crops})});
     return {ids:report.results.map(r=>r.stage1.candidate?.dexNo),slots:report.results.map(r=>r.slot),mapping:report.registrationReview.slots.length,autoRegister:report.autoRegister,metrics:report.performanceMetrics,stagedStats:report.stagedStats}
    }finally{w.terminate()}
   },f);
   const expectedScale=Array.from({length:5},(_,g)=>Array(400).fill(f.expected[g*6])).flat();
   assert.deepEqual(scale.ids,expectedScale);assert.deepEqual(scale.slots,Array.from({length:2000},(_,i)=>i));assert.equal(scale.mapping,2000);assert.equal(scale.autoRegister,false);
   assert.equal(scale.metrics.exactCropReuse.duplicateSlots,1995);assert.ok(scale.metrics.precision.scoreCacheHits>0);assert.ok(scale.stagedStats.rankShared>0);
   assert.ok(scale.metrics.assets.peakDecodedBytes<=48*1024*1024);
   console.log(engine.name(),'2000-slot public RGB worker duplicate stress passed',JSON.stringify({metrics:scale.metrics,staged:scale.stagedStats}));
   // Real WASM without exact crop reuse: all 30 fixture positions are
   // repeated 50 times with distinct bytes in the unused bottom border.
   // This isolates cache-independent throughput, not 1500 different
   // artworks, independent game accuracy or screenshot extraction.
   const distinct=await page.evaluate(async f=>{
    const im=new Image();im.src='recognition-browser/fixture-screen.png';await im.decode();
    const c=document.createElement('canvas');c.width=c.height=106;const ctx=c.getContext('2d',{willReadFrequently:true});
    const samples=[];
    for(let k=0;k<f.expected.length;k++){
     const x=[40,168,296,424,552][k%5],y=465+Math.round(Math.floor(k/5)*125.9);
     ctx.drawImage(im,x,y,106,106,0,0,106,106);
     const rgba=ctx.getImageData(0,0,106,106).data,q=new Uint8Array(106*106*3);
     for(let i=0,j=0;i<rgba.length;i+=4){q[j++]=rgba[i];q[j++]=rgba[i+1];q[j++]=rgba[i+2]}
     samples.push(q);
    }
    // The final row is outside all current coarse / precision / badge
    // regions. Encode a unique physical slot number, not a character ID.
    const crops=samples.flatMap((q,k)=>Array.from({length:50},(_,j)=>{
     const n=k*50+j,a=q.slice();a[33696]=n&255;a[33697]=n>>8;return a
    }));
    const w=new Worker('recognition-worker.js');
    try{
     const report=await new Promise((resolve,reject)=>{
      let phase='startup';const timer=setTimeout(()=>reject(Error('distinct crop stress timeout at '+phase)),360000);
      w.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
      w.onmessage=({data:m})=>{if(m.type==='progress'){phase=m.phase;return}clearTimeout(timer);m.type==='error'?reject(Error(m.message)):resolve(m.report)};
      w.postMessage({id:1,type:'run-mixed',revision:f.revision,count:crops.length,crops},crops.map(q=>q.buffer))
     });
     return {ids:report.results.map(r=>r.stage1.candidate?.dexNo),slots:report.results.map(r=>r.slot),mapping:report.registrationReview.slots.length,autoRegister:report.autoRegister,metrics:report.performanceMetrics,retained:report.retainedEvidenceStats,staged:report.stagedStats}
    }finally{w.terminate()}
   },f);
   assert.equal(distinct.ids.length,1500);
   assert.deepEqual(distinct.ids,f.expected.flatMap(n=>Array(50).fill(n)));
   assert.deepEqual(distinct.slots,Array.from({length:1500},(_,i)=>i));assert.equal(distinct.mapping,1500);assert.equal(distinct.autoRegister,false);
   assert.equal(distinct.metrics.exactCropReuse.duplicateSlots,0);assert.equal(distinct.metrics.precision.scoreCacheHits,0);assert.equal(distinct.staged.rankShared,0);
   assert.ok(distinct.metrics.precision.alignmentCacheBytes<=8*1024*1024);assert.ok(distinct.metrics.assets.peakDecodedBytes<=48*1024*1024);assert.ok(distinct.metrics.assets.peakGroupVectorBytes<=8*1024*1024);assert.ok(distinct.retained.stored<=32768);
   console.log(engine.name(),'1500-slot distinct RGB stress passed',JSON.stringify({metrics:distinct.metrics,retained:distinct.retained,staged:distinct.staged}));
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
   // A new immutable release URL must reuse identical verified public bytes.
   await page.addScriptTag({url:'https://mainnkrafuto-dev.github.io/nuvell-preview/recognition-assets.js'});
   const previousCommit=pointer.commit,descriptor=desc('manifest.json');pointer.commit='b'.repeat(40);
   let assetRequests=0;const countAsset=req=>{if(req.url()===remote+pointer.commit+'/'+descriptor.path)assetRequests++};page.on('request',countAsset);
   const reuse=await page.evaluate(async ({base,descriptor})=>{const q=await NuvellRecognitionAssets.verified(new URL(base),descriptor);return q.length},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(reuse,descriptor.bytes);assert.equal(assetRequests,0,'unchanged descriptor fetched after release change');
   const repaired=await page.evaluate(async ({base,descriptor})=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('nuvell-preview-recognition-public-v2',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});await new Promise((resolve,reject)=>{const tx=db.transaction('bytes','readwrite');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);tx.objectStore('bytes').put(new Uint8Array(descriptor.bytes),descriptor.sha256)});db.close();return (await NuvellRecognitionAssets.verified(new URL(base),descriptor)).length},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(repaired,descriptor.bytes);assert.equal(assetRequests,1,'corrupt cache was not re-fetched');page.off('request',countAsset);
   // A new descriptor is not authorized by an old cached hash, and quota
   // failure must not prevent use of valid fetched bytes.
   const fallback=await page.evaluate(async ({base,descriptor})=>{const bad={...descriptor,sha256:'0'.repeat(64)};let rejected=false;try{await NuvellRecognitionAssets.verified(new URL(base),bad)}catch(e){rejected=/checksum/.test(e.message)}const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('nuvell-preview-recognition-public-v2',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});await new Promise((resolve,reject)=>{const tx=db.transaction(['bytes','meta'],'readwrite');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);tx.objectStore('bytes').delete(descriptor.sha256);tx.objectStore('meta').delete(descriptor.sha256)});db.close();const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('quota','QuotaExceededError')};try{return {rejected,bytes:(await NuvellRecognitionAssets.verified(new URL(base),descriptor)).length}}finally{IDBObjectStore.prototype.put=put}},{base:remote+pointer.commit+'/',descriptor});
   assert.equal(fallback.rejected,true);assert.equal(fallback.bytes,descriptor.bytes);pointer.commit=previousCommit;
   console.log(engine.name(),'cross-release content cache, corrupt body, changed digest and quota fallback passed');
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
   assert.ok(cacheResult.metrics.assets.blockHits>0&&(cacheResult.metrics.assets.smallHits>0||cacheResult.metrics.assets.groupHits>0));assert.ok(cacheResult.metrics.assets.groupHits>0);assert.ok(cacheResult.metrics.assets.peakGroupVectorBytes<=8*1024*1024);assert.equal(cacheResult.metrics.assets.groupLoads,cacheResult.metrics.assets.groupBuilds+cacheResult.metrics.assets.groupHits);
   assert.ok(cacheResult.metrics.assets.peakDecodedBytes<=48*1024*1024);
   console.log(engine.name(),'recognition cache metrics',JSON.stringify(cacheResult.metrics));
   assert.deepEqual(writes,[]);
   console.log(engine.name(),'pinned remote reference and verified WASM runtime passed');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
