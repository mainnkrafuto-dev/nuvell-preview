/* Verify the actual preview deployment, not intercepted fixture traffic.
 * Inputs are public reference artwork, never player screenshots. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto');
const root='https://mainnkrafuto-dev.github.io/nuvell-preview/';
const raw='https://raw.githubusercontent.com/mainnkrafuto-dev/nuvell-preview/';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
async function bytes(url){const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(url+' HTTP '+r.status);return Buffer.from(await r.arrayBuffer())}
(async()=>{
 // Pages updates independently of the repository; verify the deployed scripts
 // actually match this checkout before treating a run as a current test.
 const names=['recognition-capture.html','recognition-capture.js','recognition-worker.js','recognition-assets.js','recognition-count.js','recognition-staged.js','recognition-mixed.js','recognition-ordered.js','recognition-coarse.js','recognition-precision.js','recognition-badge.js','recognition-rows.js','recognition-review.js','recognition-fft-experiment.js','recognition-ncc-experiment.wasm','recognition-ncc-contig.wasm','recognition-coarse-screen.wasm','recognition-bounded.js','recognition-coarse-seeded.wasm'];
 const revision=JSON.parse(fs.readFileSync('catalog/terminal-candidate/manifest.json')).contentRevision;
 let ready=false,last;
 for(let attempt=0;attempt<12;attempt++){
  try{
   const remoteCatalog=JSON.parse(await bytes(root+'catalog/terminal-candidate/manifest.json'));
   assert.equal(remoteCatalog.contentRevision,revision,'deployed catalog changed');
   for(const n of names)assert.equal(digest(await bytes(root+n+'?probe='+process.env.GITHUB_SHA)),digest(fs.readFileSync(n)),'deployed file differs: '+n);
   const p=JSON.parse(await bytes(raw+'recognition-assets/release.json'));assert.equal(p.revision,revision);assert.match(p.commit,/^[0-9a-f]{40}$/);
   const manifest=await bytes(raw+p.commit+'/manifest.json');assert.equal(digest(manifest),p.manifest.sha256);assert.equal(JSON.parse(manifest).terminalRevision,revision);
   ready=true;break;
  }catch(e){last=e;console.log('Deployment check',attempt+1,e.message);if(attempt<11)await new Promise(r=>setTimeout(r,15000))}
 }
 if(!ready)throw last;
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage(),writes=[],unexpected=[];
  page.on('request',r=>{if(r.method()!=='GET'&&r.method()!=='OPTIONS')writes.push(r.url());const u=r.url();if(!u.startsWith(root)&&!u.startsWith(raw)&&!u.startsWith('blob:')&&!u.startsWith('data:'))unexpected.push(u)});
  await page.goto(root+'recognition-capture.html',{waitUntil:'domcontentloaded'});
  await page.addScriptTag({url:root+'recognition-coarse.js'});await page.addScriptTag({url:root+'recognition-assets.js'});
  const result=await page.evaluate(async revision=>{
   const start=performance.now(),release=await NuvellRecognitionAssets.release(revision,new URL('recognition-browser/',location.href));
   // Check full gallery coverage and an actual decoded public reference
   // per attribute without multiplying expensive full-range verification.
   const session=NuvellRecognitionAssets.session(release.base,revision,release.manifest),refs=[];
   for(const e of ['火','水','木','光','闇']){
    const g=await session.load(e),ordered=[...g.gallery.refs].sort((a,b)=>b.dexNo-a.dexNo),row=ordered[Math.floor(ordered.length/2)];
    const rgb=await g.getReference(row.dexNo);
    const canvas=document.createElement('canvas');canvas.width=120;canvas.height=120;
    const ctx=canvas.getContext('2d'),im=ctx.createImageData(120,120);
    for(let i=0,j=0;i<rgb.length;i+=3,j+=4){im.data[j]=rgb[i];im.data[j+1]=rgb[i+1];im.data[j+2]=rgb[i+2];im.data[j+3]=255}ctx.putImageData(im,0,0);
    const target=document.createElement('canvas');target.width=106;target.height=106;
    const c=target.getContext('2d');c.drawImage(canvas,5,5,110,110,0,0,106,106);
    const data=c.getImageData(0,0,106,106).data,crop=new Uint8Array(106*106*3);
    for(let i=0,j=0;i<data.length;i+=4,j+=3){crop[j]=data[i];crop[j+1]=data[i+1];crop[j+2]=data[i+2]}
    const rank=NuvellRecognitionCoarse.rankRGB(g.gallery,crop,106,106,30);
    refs.push({element:e,count:g.gallery.refs.length,dexNo:row.dexNo,coarseIncluded:rank.some(r=>r.dexNo===row.dexNo),crop:e==='火'?crop:null});
   }
   const fire=refs[0],w=new Worker('recognition-worker.js');let seq=0;
   const send=(message)=>new Promise((resolve,reject)=>{const id=++seq,t=setTimeout(()=>reject(Error('live Worker timed out')),360000);w.onerror=e=>{clearTimeout(t);reject(Error(e.message))};w.onmessage=({data:m})=>{if(m.id!==id||m.type==='progress')return;clearTimeout(t);m.type==='error'?reject(Error(m.message)):resolve(m)};w.postMessage({...message,id})});
   try{
    await send({type:'load',element:'火',revision});
    const then=performance.now(),{report}=await send({type:'run',element:'火',revision,count:1,crops:[fire.crop]});
    return {refs:refs.map(({crop,...r})=>r),source:report.results[0].stage1.candidate?.dexNo,verified:report.results[0].passesExperimentalDoubleCheck,workerRunMs:performance.now()-then,totalMs:performance.now()-start,assetStats:session.stats,autoRegister:report.autoRegister};
   }finally{w.terminate()}
  },revision);
  assert.equal(result.refs.length,5);assert.ok(result.refs.reduce((s,r)=>s+r.count,0)>4000);
  assert.ok(result.refs.every(r=>r.coarseIncluded),'known reference not in coarse shortlist');
  assert.equal(result.source,result.refs[0].dexNo);assert.equal(result.autoRegister,false);assert.deepEqual(writes,[]);assert.deepEqual(unexpected,[]);
  console.log('Live recognition deployment:',JSON.stringify(result));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
