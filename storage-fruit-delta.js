/* Individual editor delta; pure preparation, no persistence side effects. */
(function(root){
'use strict';
function build({individuals,original,draft}){
 if(!original||individuals[original.id]!==original)throw Error('Stale individual editor');
 if(!draft||['id','accountId','dexNo'].some(k=>draft[k]!==original[k]))throw Error('Individual identity changed');
 const next=JSON.parse(JSON.stringify(draft));
 if(!(next.slotCount===null||[0,1,2,3,4].includes(next.slotCount)))throw Error('Invalid slot count');
 for(const k of ['fruits','goals']){const a=next[k];if(a!==null&&(!Array.isArray(a)||a.length!==next.slotCount||!a.every(f=>f===null||(f&&typeof f.fruitId==='string'&&typeof f.grade==='string'))))throw Error('Invalid '+k)}
 if(!Array.isArray(next.tags)||!next.tags.every(t=>typeof t==='string'))throw Error('Invalid tags');
 return {next,previous:original,patch:{put:[next],remove:[]}};
}
root.NuvellFruitDelta=Object.freeze({build});
})(globalThis);