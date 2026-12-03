/* BOX delta builder; no UI or storage side effects. */
(function(root){
'use strict';
function build({owned,individuals,accountId,dexNo,delta,removeId=null,newId=null}){
 if(!accountId||accountId==='all'||!Number.isSafeInteger(dexNo)||dexNo<1||![1,-1].includes(delta))throw Error('Invalid BOX operation');
 const key=accountId+':'+dexNo,old=owned[key]||0;
 const copies=Object.values(individuals).filter(x=>x.accountId===accountId&&x.dexNo===dexNo);
 if(copies.length!==old)throw Error('Inventory mismatch');
 if(delta===-1&&!old)return null;
 let added=null,removed=null;
 if(delta===1){if(removeId||!newId||individuals[newId])throw Error('Invalid new individual ID');added={id:newId,accountId,dexNo,slotCount:null,fruits:null,goals:null,tags:[]}}
 else{removed=removeId?copies.find(x=>x.id===removeId):copies.at(-1);if(!removed)throw Error('Unknown individual');if(!removeId&&copies.some(x=>x.slotCount!==null||x.fruits!==null||x.goals!==null||x.tags.length))throw Error('Explicit removal required')}
 const next=old+delta,counts={...owned};if(next)counts[key]=next;else delete counts[key];
 return {key,old,next,added,removed,patch:{put:added?[added]:[],remove:removed?[removed.id]:[],metadata:{owned:counts}},undo:{key,old,addedId:added?.id||null,removed}};
}
root.NuvellBoxDelta=Object.freeze({build});
})(globalThis);