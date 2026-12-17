const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const zlib=require('node:zlib');
function crc(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function chunk(type,data){const t=Buffer.from(type),n=Buffer.alloc(4),c=Buffer.alloc(4);n.writeUInt32BE(data.length);c.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([n,t,data,c])}
function png(value=0){const h=Buffer.alloc(13);h.writeUInt32BE(707);h.writeUInt32BE(1536,4);h[8]=8;h[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(Buffer.concat(Array.from({length:1536},()=>Buffer.concat([Buffer.alloc(1),Buffer.alloc(707*3,value)]))))),chunk('IEND',Buffer.alloc(0))])}
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const writes=[];page.on('request',r=>{if(r.method()!=='GET')writes.push(r.url())});
 await page.route('**/catalog/terminal-candidate/manifest.json',r=>r.fulfill({json:{schema:1,contentRevision:'r',activeDexNos:[101,102,103],retiredTo:{}}}));
 // Test UI/worker contract independently of real WASM (tested in recognition CI).
 await page.addInitScript(()=>{
  window.captureCalls=[];window.terminations=0;
  const originalRead=CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData=function(x,y,w,h,...rest){const result=originalRead.call(this,x,y,w,h,...rest);if(window.nativeReadsToBlank>0&&w===707&&h===64){window.nativeReadsToBlank--;result.data.fill(0)}return result};
  window.Worker=class{constructor(){this.dead=false}terminate(){this.dead=true;window.terminations++}
   postMessage(m,transfer){window.captureCalls.push({type:m.type,reviewImages:m.reviewImages,count:m.count,revision:m.revision,images:m.images.map(x=>[x.width,x.height,x.rgb.length]),occlusions:m.occlusions,strategy:m.strategy,transfer:transfer.length,geometry:m.geometry});
    if(window.emitStaleWorkerError){const emit=window.emitStaleWorkerError;window.emitStaleWorkerError=null;emit()}
    if(window.failRowPhaseOnce){window.failRowPhaseOnce=false;window.nativeReadsToBlank=48;setTimeout(()=>{if(!this.dead)this.onmessage({data:{id:m.id,type:'error',message:'row phase frame 1: no grid evidence',layoutDiagnostics:m.images.map(()=>({candidates:[],scroll:null})),retryImages:m.images.map(x=>new Uint8Array(x.rgb.length))}})},10);return}
    if(window.failNext){window.failNext=false;window.emitStaleWorkerError=()=>{this.onmessage({data:{id:m.id,type:'error',message:'stale worker message'}});this.onerror({message:'stale worker error'})};setTimeout(()=>{if(!this.dead)this.onmessage({data:{id:m.id,type:'error',message:'row overlap frames 1-2: no full-row overlap',retryImages:m.images.map(x=>x.rgb)}})},10);return}
    const results=Array.from({length:m.count},(_,slot)=>({slot,proposal:{dexNo:101},stage1:{candidate:{dexNo:101}},passesExperimentalDoubleCheck:true,headTail:{head:true,tail:true}}));
    const slots=results.map(({slot})=>({slot,sourceDexNo:101,targetCandidates:[101],suggestedDexNo:101,mappingDecision:'exact_active',mappingReasons:[],decision:'registration_preview',autoRegister:false}));
    if(m.count===4){
     results[2].passesExperimentalDoubleCheck=false;results[2].reasons=['second_weak_image'];slots[2].decision='recognition_review';
     results[3].proposal.dexNo=100;results[3].stage1.candidate.dexNo=100;slots[3].sourceDexNo=100;slots[3].targetCandidates=[102,103];slots[3].suggestedDexNo=null;slots[3].mappingDecision='choose_target';slots[3].decision='mapping_review';
    }
    setTimeout(()=>{if(!this.dead)this.onmessage({data:{id:m.id,type:'layout',frameOrder:m.images.map((_,i)=>i).reverse()}})},1);
    const reviewReferences=Object.fromEntries([100,101,102,103].filter(n=>!(window.missingReference&&n===101)).map(n=>[n,new Uint8Array(64*64*3).fill(n)]));
    window.emitFrameProgress=(key,done,total,active,phase='initial',bands=null)=>{if(!this.dead)this.onmessage({data:{id:m.id,type:'progress',phase,overall:.6,done:1,total:2,frameProgress:{key,done,total,active,bands}}})};
    window.finishMock=()=>{if(!this.dead)this.onmessage({data:{id:m.id,type:'result',reviewImages:results.map(()=>new Uint8Array(106*106*3).fill(128)),reviewReferences,report:{status:'experimental_review_only',autoRegister:false,terminalRevision:'r',results,reviewLabels:{100:{name:'旧形態'},101:{name:'武なる炎の天下五剣 鬼丸国網'},102:{name:window.longBranchNames?'誓約の「錬金術師」ファウスト':'進化先A'},103:{name:window.longBranchNames?'愛惜の「覚醒者」ファウスト':'進化先B'}},registrationReview:{slots,autoRegister:false}}}})};
    if(!window.holdMock){setTimeout(()=>window.emitFrameProgress('initial:火',[1,0],[1,1],1),5);setTimeout(()=>window.finishMock(),10)}
   }}
 });
 await page.goto('http://127.0.0.1:8765/recognition-capture.html');
 assert.equal(await page.locator('#run').isDisabled(),true);
 await page.locator('#files').setInputFiles([{name:'a.png',mimeType:'image/png',buffer:png()},{name:'b.png',mimeType:'image/png',buffer:png()}]);
 await page.locator('#count').waitFor({state:'visible'});await page.locator('#count').fill('2');await page.getByRole('button',{name:'2枚目を並び替え'}).press('ArrowLeft');assert.equal(await page.locator('#frames img').count(),2);assert.equal(await page.locator('.frame-remove').count(),2);await page.getByRole('button',{name:'1枚目を拡大'}).click();assert.equal(await page.locator('#zoom-dialog').isVisible(),true);await page.locator('#zoom-image').click();assert.equal(await page.locator('#zoom-dialog').isVisible(),false);assert.equal(await page.locator('#strategy').count(),0);assert.equal(await page.locator('#frames input').count(),0);assert.equal(await page.locator('.frame-ring').count(),2);
 await page.evaluate(()=>window.holdMock=true);await page.locator('#run').click();await page.waitForFunction(()=>typeof window.emitFrameProgress==='function');
 await page.evaluate(()=>window.emitFrameProgress('initial:火',[1,0],[4,4],0));
 const meter=()=>page.locator('.frame').evaluateAll(cards=>cards.map(c=>{const p=c.querySelector('.ring-value'),track=c.querySelector('.ring-track'),l=p.getTotalLength(),a=l?p.getPointAtLength(0):null,b=l?p.getPointAtLength(Math.min(12,l)):null,z=l?p.getPointAtLength(l):null;return {progress:Number(c.dataset.ringProgress),done:c.classList.contains('done'),active:c.classList.contains('active'),waiting:c.classList.contains('waiting'),opacity:getComputedStyle(c.querySelector('.frame-pick')).opacity,imgOpacity:getComputedStyle(c.querySelector('img')).opacity,length:l,trackLength:track.getTotalLength(),start:a?[a.x,a.y]:null,next:b?[b.x,b.y]:null,end:z?[z.x,z.y]:null,visible:getComputedStyle(p).visibility,full:p.getAttribute('d')===track.getAttribute('d'),dash:getComputedStyle(p).strokeDasharray}}));
 let values=await meter();assert.ok(values.every(v=>v.dash==='none'));
 const quarter=values.find(v=>v.progress===.25);assert.ok(quarter);assert.ok(Math.abs(quarter.start[0]-50)<.01&&Math.abs(quarter.start[1]-2)<.01&&quarter.next[0]>50&&Math.abs(quarter.next[1]-2)<.01&&Math.abs(quarter.length/quarter.trackLength-.25)<.001);
 const waitOpacity=()=>page.waitForFunction(()=>{const cards=[...document.querySelectorAll('.frame')];const expected=(c,n)=>Math.abs(Number(getComputedStyle(c.querySelector('img')).opacity)-n)<.001&&Math.abs(Number(getComputedStyle(c.querySelector('.frame-pick')).opacity)-1)<.001;return cards.some(c=>c.classList.contains('active'))&&cards.every(c=>c.classList.contains('active')||c.classList.contains('waiting')?expected(c,.35):!c.classList.contains('done')||expected(c,1))});
 await waitOpacity();values=await meter();assert.ok(values.some(v=>v.active&&Math.abs(Number(v.imgOpacity)-.35)<.001));assert.ok(values.some(v=>v.waiting&&Math.abs(Number(v.imgOpacity)-.35)<.001));
 await page.evaluate(()=>window.emitFrameProgress('initial:火',[4,1],[4,4],1));await waitOpacity();values=await meter();assert.ok(values.some(v=>v.done&&v.progress===1&&v.full&&Math.abs(v.end[0]-50)<.01&&Math.abs(v.end[1]-2)<.01&&Math.abs(Number(v.opacity)-1)<.001&&Math.abs(Number(v.imgOpacity)-1)<.001&&v.visible==='visible'));assert.ok(values.some(v=>v.active&&Math.abs(Number(v.imgOpacity)-.35)<.001));
 await page.evaluate(()=>window.emitFrameProgress('initial:火',[3,2],[4,4],1));await page.waitForTimeout(150);assert.ok((await meter()).some(v=>v.done&&v.full));
 await page.evaluate(()=>window.emitFrameProgress('range:火',[0,0],[4,4],0));values=await meter();assert.ok(values.every(v=>!v.done&&v.progress===0&&v.visible==='hidden'));
 // Cumulative ordered meter: phase/attribute changes share one key.
 await page.evaluate(()=>window.emitFrameProgress('ordered-all',[3,1],[6,6],1,'initial',[[['火',3]],[['水',1]]]));await page.waitForTimeout(150);assert.deepEqual((await meter()).map(v=>v.progress).sort((a,b)=>a-b),[1/6,.5]);
 await page.evaluate(()=>window.emitFrameProgress('ordered-all',[6,1],[6,6],0,'final',[[['火',3],['水',3]],[['水',1]]]));await page.waitForTimeout(150);assert.ok((await meter()).some(v=>v.done&&v.progress===1));
 await page.evaluate(()=>window.emitFrameProgress('ordered-all',[6,2],[6,6],1,'range',[[['火',3],['水',3]],[['水',2]]]));await page.waitForTimeout(150);assert.ok((await meter()).some(v=>v.done&&v.full));assert.ok((await meter()).some(v=>v.progress===1/3));const colored=await page.locator('.frame').evaluateAll(cs=>cs.map(c=>[...c.querySelectorAll('.ring-segment')].map(p=>({element:p.dataset.element,length:p.getTotalLength(),color:getComputedStyle(p).stroke}))));const mixed=colored.find(x=>x.length===2);assert.deepEqual(mixed.map(x=>x.element),['火','水']);assert.notEqual(mixed[0].color,mixed[1].color);assert.ok(Math.abs(mixed[0].length-mixed[1].length)<1);
 await page.evaluate(()=>{window.holdMock=false;window.finishMock()});await page.locator('#review').waitFor({state:'visible'});assert.ok((await meter()).every(v=>v.done&&v.full));
 const calls=await page.evaluate(()=>window.captureCalls);
 assert.equal(calls.length,1);assert.equal(await page.locator('.frame-ring').count(),2);assert.equal(calls[0].type,'run-screenshots');assert.equal(calls[0].reviewImages,true);assert.equal(calls[0].transfer,2);assert.equal(calls[0].geometry.first_y,null);assert.equal(calls[0].strategy,'attribute-first');assert.deepEqual(calls[0].occlusions,[[[332,1290,671,1337]],[[332,1290,671,1337]]]);assert.deepEqual(calls[0].images,[[707,1536,707*1536*3],[707,1536,707*1536*3]]);
 assert.equal(await page.locator('#stats').textContent(),'全 2 体 / 確定 2 / 進化先選択 0 / 要認識確認 0');
 assert.equal(await page.locator('#pending').count(),0);assert.equal(await page.locator('#rows canvas.source-thumb').count(),2);assert.equal(await page.locator('#rows button').count(),0);assert.equal(await page.locator('#progress-percent').textContent(),'100%（目安）');assert.equal(await page.locator('#rows canvas.source-thumb').first().evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[0]),128);
 const title=page.locator('.confirmed-card .character-name').first();
 assert.equal((await title.textContent()).replace(/\s/g,''),'武なる炎の天下五剣鬼丸国網');
 const checkWrap=()=>title.evaluate(node=>{const c=document.createElement('canvas').getContext('2d'),s=getComputedStyle(node);c.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;return {width:node.clientWidth,measured:c.measureText('武なる炎の天下五剣 鬼丸国網').width,breaks:node.querySelectorAll('br').length}});
 const narrow=await checkWrap();assert.ok(narrow.breaks<=1,JSON.stringify(narrow));
 await page.setViewportSize({width:720,height:844});await page.waitForFunction(()=>document.querySelector('.confirmed-card .character-name').querySelectorAll('br').length===0);
 const wide=await checkWrap();assert.ok(wide.measured<=wide.width);
 await page.setViewportSize({width:390,height:844});
 await page.locator('#preview').click();assert.equal(await page.locator('#output').textContent(),'武なる炎の天下五剣 鬼丸国網 × 2');assert.deepEqual(writes,[]);
 await page.locator('#count').fill('4');await page.evaluate(()=>window.failNext=true);await page.locator('#run').click();await page.waitForFunction(()=>window.captureCalls.length>=3);await page.locator('#review').waitFor({state:'visible'});
 assert.equal(await page.locator('#layout-log').isVisible(),true);assert.equal(await page.locator('#error').textContent(),'');
 const downloaded=page.waitForEvent('download');await page.locator('#export').click();const reportFile=await (await downloaded).path();const retryReport=JSON.parse(require('node:fs').readFileSync(reportFile,'utf8'));assert.equal(retryReport.layoutRetryHistory.length,1);assert.equal(retryReport.layoutRetryHistory[0].outcome,'recovered');assert.equal(retryReport.layoutRetryHistory[0].attempts[0].message,'row overlap frames 1-2: no full-row overlap');
 assert.equal(await page.locator('#stats').textContent(),'全 4 体 / 確定 2 / 進化先選択 1 / 要認識確認 1');
 assert.equal(await page.locator('.pending-group .result-card').count(),2);
 assert.equal(await page.locator('.pending-group canvas.reference-thumb').count(),4);
 assert.equal(await page.locator('.pending-group .dex').first().textContent(),'No. 101');
 assert.equal(await page.locator('.pending-group .reference-thumb').first().evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[0]),101);
 assert.equal(await page.locator('#preview').isDisabled(),true);
 await page.evaluate(()=>window.stableConfirmed=document.querySelector('.confirmed-card canvas.source-thumb'));await page.getByRole('button',{name:'候補と一致している'}).click();assert.equal(await page.evaluate(()=>document.querySelector('.confirmed-card canvas.source-thumb')===window.stableConfirmed),true);await page.getByRole('button',{name:'進化先A No. 102',exact:true}).click();assert.equal(await page.evaluate(()=>document.querySelector('.confirmed-card canvas.source-thumb')===window.stableConfirmed),true);await page.evaluate(()=>delete window.stableConfirmed);
 assert.equal(await page.locator('.pending-group').count(),0);assert.equal(await page.locator('#preview').isDisabled(),false);
 await page.evaluate(()=>window.missingReference=true);await page.locator('#run').click();await page.locator('#review').waitFor({state:'visible'});assert.equal(await page.getByRole('button',{name:'候補と一致している'}).isDisabled(),true);assert.equal(await page.locator('#preview').isDisabled(),true);await page.evaluate(()=>window.missingReference=false);
 assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);await page.getByRole('button',{name:'1枚目を削除'}).click();await page.locator('#count').waitFor({state:'visible'});assert.equal(await page.locator('#frames img').count(),1);
 // First button click must recover when the first native readback is blank.
 await page.locator('#files').setInputFiles([{name:'retry-a.png',mimeType:'image/png',buffer:png(100)},{name:'retry-b.png',mimeType:'image/png',buffer:png(100)}]);
 await page.locator('#count').waitFor({state:'visible'});await page.locator('#count').fill('2');
 const beforeRetry=await page.evaluate(()=>{window.failRowPhaseOnce=true;return window.captureCalls.length});
 await page.locator('#run').click();await page.locator('#review').waitFor({state:'visible',timeout:30000});
 assert.equal(await page.evaluate(()=>window.captureCalls.length),beforeRetry+2);assert.equal(await page.locator('#error').textContent(),'');
 const retryDownload=page.waitForEvent('download');await page.locator('#export').click();const freshReport=JSON.parse(require('node:fs').readFileSync(await (await retryDownload).path(),'utf8'));
 const freshSelection=freshReport.layoutRetryHistory.at(-1).attempts[0].retrySelection;assert.deepEqual(freshSelection.passes.map(p=>p.mode),['native-strips','fresh-native-strips']);assert.deepEqual(freshSelection.passes[0].retained,[1,2]);assert.deepEqual(freshSelection.passes[1].replaced,[1,2]);assert.equal(freshReport.layoutRetryHistory.at(-1).outcome,'recovered');
 // Three complete thumbnails; only adjacent images are clipped.
 await page.locator('#files').setInputFiles(Array.from({length:6},(_,i)=>({name:i+'.png',mimeType:'image/png',buffer:png()})));
 await page.locator('#count').waitFor({state:'visible'});await page.waitForFunction(()=>!document.getElementById('files').disabled);
 const coverage=()=>page.locator('#frames').evaluate(list=>{const v=list.getBoundingClientRect();return [...list.children].map(e=>{const b=e.getBoundingClientRect();return Math.max(0,Math.min(v.right,b.right)-Math.max(v.left,b.left))/b.width})});
 const original=await page.locator('#frames img').evaluateAll(xs=>xs.map(x=>x.src));
 const a=await page.locator('.drag-handle').nth(0).boundingBox(),b=await page.locator('.drag-handle').nth(2).boundingBox();await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+8,b.y+b.height/2,{steps:12});await page.waitForFunction(src=>document.querySelectorAll('#frames img')[2].src===src,original[0]);await page.mouse.up();await page.locator('#frames').evaluate(async list=>{await Promise.allSettled([...list.children].flatMap(c=>c.getAnimations()).map(a=>a.finished))});assert.deepEqual(await page.locator('#frames img').evaluateAll(xs=>xs.map(x=>x.src)),[original[1],original[2],original[0],...original.slice(3)]);
 await page.locator('#frames').evaluate(e=>e.scrollTo({left:0,behavior:'instant'}));
 await page.waitForFunction(()=>{const l=document.getElementById('frames'),v=l.getBoundingClientRect(),a=[...l.children].map(e=>{const b=e.getBoundingClientRect();return Math.max(0,Math.min(v.right,b.right)-Math.max(v.left,b.left))/b.width});return Math.abs(l.scrollLeft)<1&&a.slice(0,3).every(x=>x>.99)&&a[3]>.05&&a[3]<.4&&a[4]===0});
 await page.locator('#frames').evaluate(list=>{const c=list.children[2],v=list.getBoundingClientRect(),b=c.getBoundingClientRect();list.scrollTo({left:list.scrollLeft+b.left+b.width/2-v.left-v.width/2,behavior:'instant'})});
 await page.waitForFunction(()=>{const l=document.getElementById('frames'),r=l.getBoundingClientRect(),b=l.children[2].getBoundingClientRect(),a=[...l.children].map(e=>{const q=e.getBoundingClientRect();return Math.max(0,Math.min(r.right,q.right)-Math.max(r.left,q.left))/q.width});return Math.abs(b.left+b.width/2-r.left-r.width/2)<2&&a[0]>.03&&a[0]<.4&&a.slice(1,4).every(x=>x>.99)&&a[4]>.03&&a[4]<.4});
 // Native product view: same recognition controller, no iframe.
 await page.goto('http://127.0.0.1:8765/recognition-capture.html');
 await page.addScriptTag({url:'/recognition-capture-view.js'});
 await page.evaluate(()=>{const host=document.createElement('div');host.id='import-fixture';host.style.cssText='height:700px;width:100%';document.body.replaceChildren(host);window.productController=NuvellRecognitionCaptureView.create(host,{canStart:()=>true,ownedCount:n=>window.otherDestination?9:n===102?2:1,search:(q,rev)=>q==='102'&&rev==='r'?[{dexNo:102,name:'手動修正キャラ',element:'火',formation:'獣神化'}]:[],submit:async(report,plan)=>{if(window.rejectSubmit)throw Error('登録先の確認テスト');window.importedPlan=plan}})});
 const embedded=page.locator('#import-fixture');await embedded.locator('#files').setInputFiles([{name:'a.png',mimeType:'image/png',buffer:png(100)}]);await embedded.locator('#count').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#import-fixture').shadowRoot.getElementById('files').disabled);await embedded.locator('#files').setInputFiles([{name:'b.png',mimeType:'image/png',buffer:png(100)}]);await page.waitForFunction(()=>{const r=document.querySelector('#import-fixture').shadowRoot;return !r.getElementById('files').disabled&&r.querySelectorAll('.frame').length===2});await embedded.locator('#count').fill('2');await embedded.locator('#run').click();await embedded.locator('#review').waitFor({state:'visible'});
 await embedded.locator('.confirmed-card').first().waitFor();assert.equal(await embedded.locator('.confirmed-card').count(),2,'confirmed list is immediately visible');
 await embedded.locator('.confirmed-card').first().click();await embedded.getByRole('searchbox',{name:'修正キャラ検索'}).fill('102');await embedded.locator('.manual-choice').click();await embedded.getByRole('button',{name:'このキャラに変更'}).click();assert.equal((await embedded.locator('#rows [data-slot="0"] .character-name').textContent()).replace(/\s/g,''),'手動修正キャラ');assert.equal(await embedded.locator('#rows [data-slot="0"] .dex').textContent(),'No. 102');assert.equal(await embedded.locator('#rows [data-slot="0"] .manual-mark').count(),1);
 await page.evaluate(()=>window.rejectSubmit=true);await embedded.locator('#preview').click();await embedded.locator('#review-message').filter({hasText:'登録先の確認テスト'}).waitFor();assert.equal(await embedded.locator('#review').isVisible(),true);assert.equal(await embedded.locator('#preview').isEnabled(),true);await page.evaluate(()=>window.rejectSubmit=false);await embedded.locator('#preview').click();await page.waitForFunction(()=>window.importedPlan?.slots[0].manualTarget===102);
 await embedded.locator('#rows [data-slot="0"]').click();await embedded.getByRole('button',{name:'認識時の結果に戻す'}).click();assert.equal((await embedded.locator('#rows [data-slot="0"] .character-name').textContent()).replace(/\s/g,''),'武なる炎の天下五剣鬼丸国網');assert.equal(await embedded.locator('#rows [data-slot="0"] .dex').textContent(),'No. 101');assert.equal(await embedded.locator('#rows [data-slot="0"] .manual-mark').count(),0);
 assert.equal(await embedded.getByRole('button',{name:'画像選択へ',exact:true}).count(),0);assert.equal(await embedded.locator('#frames img').count(),2);assert.equal(await embedded.locator('#review').isVisible(),true);await embedded.locator('.drag-handle').first().click();assert.equal(await embedded.locator('#review').isVisible(),true);assert.equal(await embedded.locator('.confirmed-card').count(),2);assert.equal(await embedded.locator('#preview').isEnabled(),true);
 assert.equal(await embedded.locator('.capture-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await page.evaluate(()=>window.longBranchNames=true);await embedded.locator('#count').fill('4');await embedded.locator('#run').click();await embedded.locator('#review').waitFor({state:'visible'});
 await embedded.locator('.choice .branch-count').first().waitFor();await page.evaluate(()=>{window.otherDestination=true;window.productController.refresh()});assert.match(await embedded.locator('.choice .branch-count').first().innerText(),/登録済 9体/);assert.equal(await embedded.locator('#review').isVisible(),true);
 for(const width of [320,350,390,430,600]){
  await page.setViewportSize({width,height:844});
  await embedded.locator('.choice .branch-count').first().waitFor();
  await page.waitForFunction(()=>{const r=document.querySelector('#import-fixture').shadowRoot;return [...r.querySelectorAll('.choice')].every(b=>{const n=b.querySelector('.character-name'),c=b.querySelector('.branch-count'),i=b.querySelector('canvas'),nr=n.getBoundingClientRect(),cr=c.getBoundingClientRect(),ir=i.getBoundingClientRect(),br=b.getBoundingClientRect();return nr.width>=60&&nr.height<100&&cr.top>=Math.max(nr.bottom,ir.bottom)-1&&cr.right<=br.right&&b.scrollWidth<=b.clientWidth+1})},{},{timeout:5000});
 }
 await page.evaluate(()=>window.productController.dispose());
 console.log(engine.name(),'capture file decode, worker contract, native product review, correction and preserved input passed');
 }finally{await browser.close()}
}})().catch(e=>{console.error(e);process.exitCode=1});
