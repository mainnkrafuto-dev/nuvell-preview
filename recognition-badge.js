/* Conservative color evidence from a normalized 106px BOX icon. */
(function(root){'use strict';
const ORDER=['火','水','木','光','闇'];
function hueIndex(r,g,b){
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 if(max<50||!d||Math.round(d*255/max)<100)return -1;
 let h=max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d;
 h=Math.round((h<0?h+6:h)*30)%180;
 return h<=9||h>=170?0:h>=88&&h<=121?1:h>=42&&h<=80?2:h>=14&&h<=34?3:h>=125&&h<=165?4:-1;
}
function detect(rgb){
 if(!(rgb instanceof Uint8Array)||rgb.length!==106*106*3)throw Error('invalid badge crop');
 const a=new Array(5).fill(0),b=new Array(5).fill(0);let na=0,nb=0;
 for(let y=5;y<=31;y++)for(let x=4;x<=30;x++){
  const d=(x-17)**2+(y-18)**2;if(d>=196)continue;
  const inner=d<100,arr=inner?a:b;if(inner)na++;else nb++;
  const i=(y*106+x)*3,k=hueIndex(rgb[i],rgb[i+1],rgb[i+2]);if(k>=0)arr[k]++;
 }
 const scores=ORDER.map((element,i)=>({element,score:Math.min(a[i]/na,b[i]/nb)})).sort((x,y)=>y.score-x.score);
 const top=scores[0],margin=top.score-scores[1].score;
 return {element:top.score>=.32&&margin>=.16?top.element:null,scores,margin};
}
function combine(observations){
 if(!Array.isArray(observations))throw Error('invalid badge observations');
 const evidence=observations.map(detect),ids=[...new Set(evidence.map(x=>x.element).filter(Boolean))];
 return {element:ids.length===1?ids[0]:null,conflict:ids.length>1,evidence};
}
root.NuvellRecognitionBadge=Object.freeze({detect,combine});
})(globalThis);
