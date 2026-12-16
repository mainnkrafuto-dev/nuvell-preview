/* Conservative BOX count-label reader. Hand-drawn generic glyph patterns,
 * not player screenshots or a general-purpose OCR dependency. */
(function(root){'use strict';
const sketches={
 '0':'..#####.. .#######. ###...### ##.....## ##.....## ##.....## ##.....## ##.....## ###...### .#######. ..#####..',
 '1':'...###... ..####... .#####... ...###... ...###... ...###... ...###... ...###... ...###... ...###... ...###...',
 '2':'..#####.. .#######. ###...### ##.....## ......### ...###### .######.. ###...... ##....... ######### #########',
 '3':'..#####.. .#######. ###...### .......## ...#####. ...#####. ......### ##.....## ###...### .#######. ..#####..',
 '4':'.....###. ....####. ....####. ...##.##. ..###.##. .###..##. ###...##. ######### ######### .....###. .....###.',
 '5':'########. ######### ##....... ##....... ########. ######### ##.....## .......## ###...### .#######. ..#####..',
 '6':'..#####.. .#######. ##.....## ##....... ########. ######### ###...### ##.....## ##.....## .#######. ..#####..',
 '7':'######### ######### ......### .....###. .....###. ....###.. ....##... ...###... ..###.... .###..... .###.....',
 '8':'..#####.. .#######. ##.....## ##.....## .#######. ..#####.. .#######. ##.....## ##.....## .#######. ..#####..',
 '9':'..#####.. .#######. ##.....## ##.....## ##.....## ######### .######## .......## ##.....## .#######. ..#####..',
 '/':'.......## ......### ......### .....###. ....###.. ...###... ..####... ..###.... .###..... ###...... ###......'
};
// Generic narrow game-font 1: a wide top flag and right-side stem.
// Keep the wide hand-drawn shape for comparison, but never auto-accept
// a wide 1. The ambiguous 8 remains unverified until separate evidence.
const patterns=[...Object.entries(sketches),['1','######### ######### .######## ....##### ....##### ....##### ....##### ....##### ....##### ....##### ....#####']].map(([c,s])=>[c,Array.from(s.replaceAll(' ',''),x=>x==='#'?1:0)]);
function read(im,threshold){
 if(im?.width!==707||im.height!==1536||!(im.rgb instanceof Uint8Array)||im.rgb.length!==707*1536*3)throw Error('invalid count frame');
 const X=350,Y=1293,W=317,H=37,mask=new Uint8Array(W*H),columns=new Uint8Array(W);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const source=im.labelRgb??im.rgb,i=im.labelRgb?(y*W+x)*3:((Y+y)*707+X+x)*3;if(Math.min(source[i],source[i+1],source[i+2])>threshold){mask[y*W+x]=1;columns[x]++}}
 const runs=[];for(let x=0;x<W;x++){if(columns[x]<3)continue;const start=x;while(x+1<W&&columns[x+1]>=3)x++;runs.push([start,x])}
 if(!runs.length||runs.at(-1)[1]+X<650||runs.at(-1)[1]+X>657)return null;
 const glyphs=[];
 for(let k=runs.length-1;k>=0;k--){
  const [a,b]=runs[k],width=b-a+1;
  if(glyphs.length&&glyphs.at(-1).start-b>16)break;
  let top=H,bottom=-1;for(let y=0;y<H;y++)for(let x=a;x<=b;x++)if(mask[y*W+x]){top=Math.min(top,y);bottom=Math.max(bottom,y)}
  const height=bottom-top+1;
  if(height<20||height>27||width<6||width>23||top+Y<1298||top+Y>1303)break;
  // Pillow BOX-style integer partition: nearest integer boundaries.
  const pixels=[];for(let y=0;y<11;y++)for(let x=0;x<9;x++){
   const y0=top+Math.round(y*height/11),y1=top+Math.round((y+1)*height/11),x0=a+Math.round(x*width/9),x1=a+Math.round((x+1)*width/9);
   let n=0,s=0;for(let j=y0;j<Math.max(y0+1,y1);j++)for(let i=x0;i<Math.max(x0+1,x1);i++){n++;s+=mask[j*W+i]}
   pixels.push(s/n>=.5?1:0);
  }
  const errors=new Map();for(const [c,p] of patterns){if(width<=12?c!=='/'&&c!=='1':c==='/')continue;const error=p.reduce((s,v,i)=>s+(v!==pixels[i]),0)/99;errors.set(c,Math.min(errors.get(c)??1,error))}
  const ranks=[...errors].map(([c,error])=>({c,error})).sort((a,b)=>a.error-b.error);
  const best=ranks[0],gap=ranks.length>1?ranks[1].error-best.error:1;
  glyphs.push({start:a,c:best.c,error:best.error,gap,width});
 }
 const value=glyphs.reverse().map(x=>x.c).join('');
 if(!/^[0-9]{1,4}\/[0-9]{1,5}$/.test(value))return null;
 const [count,total]=value.split('/').map(Number);
 if(!Number.isInteger(count)||count<1||count>2000)return null;
 const slash=glyphs.findIndex(g=>g.c==='/'),leftGlyphs=glyphs.slice(0,slash+1),rightGlyphs=glyphs.slice(slash+1);
 return {count,total,error:Math.max(...leftGlyphs.map(g=>g.error)),margin:Math.min(...leftGlyphs.map(g=>g.gap)),unverified:leftGlyphs.some(g=>g.c==='8'||g.c==='1'&&(g.width>12||g.error>.15||g.gap<.15)),narrowOne:leftGlyphs.some(g=>g.c==='1'),totalError:Math.max(...rightGlyphs.map(g=>g.error)),totalMargin:Math.min(...rightGlyphs.map(g=>g.gap)),totalUnverified:rightGlyphs.some(g=>g.c==='8'||g.c==='1'&&(g.width>12||g.error>.15||g.gap<.15)),left:glyphs[0].start+X,right:runs.at(-1)[1]+X};
}
function detectOne(im){
 const a=read(im,180),b=read(im,200);
 if(!a||!b||a.count!==b.count||a.unverified||b.unverified||a.error>.15||a.margin<.045||b.error>.23||(a.narrowOne||b.narrowOne)&&(b.error>.15||b.margin<.045))return null;
 const total=a.total===b.total&&a.total>=a.count&&!a.totalUnverified&&!b.totalUnverified&&a.totalError<=.15&&a.totalMargin>=.045&&b.totalError<=.23?a.total:null;
 return {count:a.count,total,error:a.error,margin:a.margin,occlusion:[Math.max(0,Math.min(a.left,b.left)-18),1290,Math.min(707,Math.max(a.right,b.right)+14),1337]};
}
function inspect(im){
 const a=detectOne({...im,labelRgb:null});
 if(!(im.labelRgb instanceof Uint8Array)||im.labelRgb.length!==317*37*3)return {reading:a,conflict:false};
 const b=detectOne(im);
 if(a&&b&&(a.count!==b.count||a.total!==null&&b.total!==null&&a.total!==b.total))return {reading:null,conflict:true};
 return {reading:a&&b?{...a,total:a.total??b.total,occlusion:[Math.min(a.occlusion[0],b.occlusion[0]),1290,Math.max(a.occlusion[2],b.occlusion[2]),1337]}:a??b,conflict:false};
}
function detect(im){return inspect(im).reading}
function batch(images){
 if(!Array.isArray(images)||!images.length)throw Error('empty count batch');
 const checks=images.map(inspect),readings=checks.map(x=>x.reading),known=readings.filter(Boolean);
 if(checks.some(x=>x.conflict))return {status:'conflict',count:null,readings};
 if(known.some(r=>r.count!==known[0].count))return {status:'conflict',count:null,readings};
 if(!known.length)return {status:'uncertain',count:null,readings};
 const totals=[...new Set(known.map(r=>r.total).filter(n=>n!==null))];
 if(totals.length>1)return {status:'conflict',count:null,readings};
 return {status:known.length!==images.length?'partial':'agrees',count:known[0].count,total:totals[0]??null,readings};
}
// Unreadable text does not prove the counter is absent. Preserve all
// potentially obstructed slots until an unobstructed observation is available.
function occlusion(reading){return reading?.occlusion?.slice()??[332,1290,671,1337]}
root.NuvellRecognitionCount=Object.freeze({detect,batch,occlusion});
})(globalThis);
