const assert=require('node:assert/strict');require('../recognition-count.js');
const reader=NuvellRecognitionCount;
const glyphs={
 '1':['#########','#########','.########','....#####','....#####','....#####','....#####','....#####','....#####','....#####','....#####'],
 '9':['..#####..','.#######.','##.....##','##.....##','##.....##','#########','.########','.......##','##.....##','.#######.','..#####..'],
 '2':['..#####..','.#######.','###...###','##.....##','......###','...######','.######..','###......','##.......','#########','#########'],
 '3':['..#####..','.#######.','###...###','.......##','...#####.','...#####.','......###','##.....##','###...###','.#######.','..#####..'],
 '4':['.....###.','....####.','....####.','...##.##.','..###.##.','.###..##.','###...##.','#########','#########','.....###.','.....###.'],
 '5':['########.','#########','##.......','##.......','########.','#########','##.....##','.......##','###...###','.#######.','..#####..'],
 '8':['..#####..','.#######.','##.....##','##.....##','.#######.','..#####..','.#######.','##.....##','##.....##','.#######.','..#####..'],
 '7':['#########','#########','......###','.....###.','.....###.','....###..','....##...','...###...','..###....','.###.....','.###.....'],
 '/':['.......##','......###','......###','.....###.','....###..','...###...','..####...','..###....','.###.....','###......','###......']
};
function fixture(value,ambiguous=false){const rgb=new Uint8Array(707*1536*3);let right=654;
 for(const c of [...value].reverse()){
  const w=c==='/'?11:c==='1'?10:20,h=24,left=right-w+1,pattern=glyphs[c];
  if(ambiguous){for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pattern[Math.floor(y*11/h)][Math.floor(x*9/w)]==='#'){const i=((1300+y)*707+left+x)*3;rgb[i]=rgb[i+1]=rgb[i+2]=255}}else{for(let gy=0;gy<11;gy++)for(let gx=0;gx<9;gx++)if(pattern[gy][gx]==='#')for(let y=Math.round(gy*h/11);y<Math.round((gy+1)*h/11);y++)for(let x=Math.round(gx*w/9);x<Math.round((gx+1)*w/9);x++){const i=((1300+y)*707+left+x)*3;rgb[i]=rgb[i+1]=rgb[i+2]=255}}
  right=left-6;
 }
 return {width:707,height:1536,rgb};
}
const a=fixture('24/3757'),b=fixture('25/3757');
assert.equal(reader.detect(a)?.count,24);assert.equal(reader.detect(b)?.count,25);
const short=reader.detect(a),long=reader.detect(fixture('224/3757'));
assert.ok(long&&long.occlusion[0]<short.occlusion[0]);
assert.ok(long.occlusion[2]>=654);
assert.deepEqual(reader.occlusion(null),[332,1290,671,1337]);
assert.equal(reader.batch([a,a]).status,'agrees');assert.equal(reader.batch([a,b]).status,'conflict');
const blank={...a,rgb:new Uint8Array(a.rgb.length)};
assert.equal(reader.batch([a,blank]).status,'partial');assert.equal(reader.batch([a,blank]).count,24);assert.equal(reader.batch([blank,blank]).status,'uncertain');
const native=new Uint8Array(317*37*3);for(let y=0;y<37;y++)native.set(a.rgb.subarray(((1293+y)*707+350)*3,((1293+y)*707+667)*3),y*317*3);assert.equal(reader.detect({...blank,labelRgb:native})?.count,24);assert.equal(reader.detect({...b,labelRgb:native}),null);assert.equal(reader.batch([a,{...b,labelRgb:native}]).status,'conflict');
assert.equal(reader.detect(fixture('24/3757',true))?.count,24);assert.equal(reader.detect(fixture('24/3757',true))?.total,null);assert.equal(reader.detect(blank),null);assert.throws(()=>reader.detect({width:1,height:1}));
const narrowOne=fixture('1391/3758'),otherOne=fixture('1392/3758');
assert.equal(reader.detect(narrowOne)?.count,1391);assert.equal(reader.detect(narrowOne)?.total,null);
assert.equal(reader.batch([narrowOne,narrowOne]).count,1391);
assert.equal(reader.batch([narrowOne,otherOne]).status,'conflict');
assert.ok(reader.occlusion(reader.detect(narrowOne))[0]>332);
const uncertainTotal=fixture('227/3758');
assert.equal(reader.detect(uncertainTotal)?.count,227);assert.equal(reader.detect(uncertainTotal)?.total,null);
assert.equal(reader.batch([uncertainTotal,fixture('227/3757')]).count,227);
assert.equal(reader.detect(fixture('228/3757')),null);
assert.equal(reader.batch([uncertainTotal,fixture('224/3757')]).status,'conflict');
console.log('Count label reader: agreeing, conflicting and unreadable frames passed');
