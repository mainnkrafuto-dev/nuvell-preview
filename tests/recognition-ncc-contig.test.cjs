// Offline candidate; never replaces the deployed matcher automatically.
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nuvell-fft-contig-'));
 try{
 const args=['--target=wasm32','-O3','-ffp-contract=off','-msimd128','-nostdlib','-Wl,--no-entry','-Wl,--export-memory','-Wl,--initial-memory=8388608','-Wl,--max-memory=8388608','-ffreestanding','-fno-builtin'];
 const source='tools/recognition-ncc-shadow.c',candidate=path.join(dir,'candidate.wasm'),legacy=path.join(dir,'legacy.wasm');
 for(const [file,flag] of [[legacy,[]],[candidate,['-DNUVELL_CONTIG_FFT']]])cp.execFileSync('clang',[...args,...flag,'-o',file,source],{stdio:'inherit'});
 const files=['recognition-ncc-experiment.wasm',legacy,candidate,'recognition-ncc-contig.wasm'];
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(files[3])).digest('hex'),'b47bfb7c9c8a7c7a9755f513d20049c7aab8047ff6727a6386856a332bd08472');
 const es=await Promise.all(files.map(async f=>(await WebAssembly.instantiate(fs.readFileSync(f))).instance.exports));
 for(const e of es){assert.equal(e.memory.buffer.byteLength,8388608);e.init()}
 const src=JSON.parse(fs.readFileSync('recognition-browser/fixture.json')).rgb;
 assert.equal(src.length,106*106*3);
 let seed=17;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24};
 const publicRef=new Uint8Array(104*104*3);for(let y=0;y<104;y++)publicRef.set(src.slice((y*106)*3,(y*106+104)*3),y*104*3);
 const refs=[publicRef,Uint8Array.from({length:104*104*3},rand),new Uint8Array(104*104*3).fill(127),Uint8Array.from({length:104*104*3},(_,i)=>((i/3|0)%7)*30)];
 const copy=(e,ptr,b)=>new Uint8Array(e.memory.buffer,ptr,b.length).set(b);
 let positions=0,maps=0;
 for(const ref of refs){
 for(const e of es){copy(e,e.ref_ptr(),ref);e.prepare_ref()}
 for(let k=0;k<16;k++){
 const w=35+k*2,h=29+k*2,q=new Uint8Array(w*h*3);
 for(let y=0;y<h;y++)q.set(ref.subarray(((y+5)*104+7)*3,((y+5)*104+7+w)*3),y*w*3);
 if(k%3===1)for(let i=0;i<q.length;i++)q[i]=Math.max(0,Math.min(255,q[i]+(rand()%7)-3));
 if(k%3===2)for(let i=0;i<q.length;i++)q[i]=rand();
 const out=es.map(e=>{copy(e,e.tpl_ptr(),q);assert.equal(e.prepare_tpl(k,w,h),1);const n=e.match(k);assert.equal(n,(105-w)*(105-h));const a=new Float32Array(e.memory.buffer,e.out_ptr(),n);assert.ok(a.every(Number.isFinite));return Buffer.from(new Uint8Array(e.memory.buffer,e.out_ptr(),n*4).slice())});
 assert.ok(out[0].equals(out[2]),'deployed/candidate map mismatch '+maps);
 assert.ok(out[1].equals(out[2]),'legacy source/candidate map mismatch '+maps);
 assert.ok(out[0].equals(out[3]),'deployed contiguous map mismatch '+maps);
 maps++;positions+=out[0].length/4;
 }}
 const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
 const timings=es.map(()=>[]);
 for(let round=0;round<5;round++)for(let j=0;j<es.length;j++){const i=(j+round)%es.length,e=es[i],t=performance.now();for(let k=0;k<500;k++)e.match(k%16);timings[i].push(performance.now()-t)}
 const b=fs.readFileSync(candidate),digest=crypto.createHash('sha256').update(b).digest('hex');
 fs.copyFileSync(candidate,'recognition-output/ncc-contig-candidate.wasm');
 console.log('FFT contiguous exact maps',JSON.stringify({maps,positions,medianMs:timings.map(median),sha256:digest,bytes:b.length}));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
