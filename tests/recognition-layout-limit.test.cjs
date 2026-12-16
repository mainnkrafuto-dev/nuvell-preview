// Max frame-count row extraction with deterministic synthetic artwork.
// No OpenCV calls needed for already normalized 106px icon crops.
const assert=require('node:assert/strict');require('../recognition-rows.js');
module.exports=function(){
 const g={xs:[40,168,296,424,552],first_y:null,pitch:125.9,icon_size:106,top:442,bottom:1361,patch:[36,20,78,33]};
 function makeFrame(start){
  const width=707,height=1536,rgb=new Uint8Array(width*height*3).fill(18);
  for(let row=0;row<7;row++)for(let col=0;col<5;col++){
   const x=g.xs[col],y=465+Math.round(row*g.pitch),id=(start+row)*5+col;let seed=id+1;const v=new Uint8Array(14*14*3);
   for(let i=0;i<v.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;v[i]=seed>>>24}
   for(let yy=0;yy<106;yy++)for(let xx=0;xx<106;xx++){
    const pos=((y+yy)*width+x+xx)*3,k=(Math.floor(yy/8)*14+Math.floor(xx/8))*3;
    for(let c=0;c<3;c++)rgb[pos+c]=(xx<3||xx>=103||yy<3||yy>=103)?230:v[k+c]
   }
  }
  return {width,height,rgb}
 }
 const frames=Array.from({length:60},(_,i)=>makeFrame(i*6)),occlusions=frames.map(()=>[]),count=(59*6+7)*5;
 const result=globalThis.NuvellRecognitionRows.select({},frames,g,count,occlusions);
 assert.equal(result.crops.length,1805);assert.equal(result.observationCount,2100);assert.deepEqual(result.held,[]);
 assert.equal(result.alignments.length,59);assert.ok(result.alignments.every(a=>a.advance===6&&a.matchedRows>=1));
 assert.equal(result.provenance.length,count);assert.equal(result.frameOrder.length,60);
 for(let i=0;i<count;i++){
  const p=result.provenance[i];assert.equal(p.slot,i);assert.equal(p.row,Math.floor(i/5));assert.equal(p.column,i%5);
  const selected=p.selected;assert.ok(selected);assert.equal(selected.x,g.xs[i%5]);
  const local=Math.round((selected.y-465)/g.pitch);
  assert.equal(selected.image*6+local,p.row);
  assert.equal(result.crops[i].length,106*106*3);
 }
 assert.throws(()=>globalThis.NuvellRecognitionRows.select({},[...frames,frames[0]],g,count,[...occlusions,[]]),/invalid row batch/);
 console.log('60-frame layout limit passed:',count,'physical slots /',result.observationCount,'observations');
};
if(require.main===module)module.exports();
