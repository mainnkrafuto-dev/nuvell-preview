/* Pure reset and undo delta builders. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
function finish(owned,individuals,put,remove,counts){
 const next={...individuals};for(const id of remove)delete next[id];for(const x of put){if(next[x.id])throw Error('Individual ID collision');next[x.id]=x}
 const actual=root.NuvellIndividuals.counts(next);
 for(const k of new Set([...Object.keys(actual),...Object.keys(counts)]))if((actual[k]||0)!==(counts[k]||0))throw Error('Inventory mismatch');
 return {patch:{put:clone(put),remove:[...remove],metadata:{owned:counts}}};
}
function reset({owned,individuals,accountId}){
 if(!accountId||accountId==='all')throw Error('Invalid account');
 const entries=Object.entries(owned).filter(([k])=>k.startsWith(accountId+':'));
 const removed=Object.values(individuals).filter(x=>x.accountId===accountId);
 const counts={...owned};for(const [k] of entries)delete counts[k];
 return {...finish(owned,individuals,[],removed.map(x=>x.id),counts),undo:{reset:clone(entries),individuals:clone(removed)}};
}
function undo({owned,individuals,entry,confirmed=false}){
 if(!entry)throw Error('Missing history');
 const counts={...owned};let put=[],remove=[];
 if(entry.reset){for(const [k,v] of entry.reset){if(counts[k])throw Error('Reset history conflict');if(v)counts[k]=v}put=entry.individuals||[]}
 else{
 const {key,old,addedId,removed}=entry;
 if(!key||!Number.isSafeInteger(old)||old<0||Boolean(addedId)===Boolean(removed))throw Error('Invalid history');
 if((counts[key]||0)!==old+(addedId?1:-1))throw Error('History conflict');
 if(addedId){const x=individuals[addedId];if(!x||x.accountId+':'+x.dexNo!==key)throw Error('Missing added individual');if(!confirmed&&(x.slotCount!==null||x.fruits!==null||x.goals!==null||x.tags.length))throw Error('Confirmation required');remove=[addedId]}
 else{if(removed.accountId+':'+removed.dexNo!==key)throw Error('History identity mismatch');put=[removed]}
 if(old)counts[key]=old;else delete counts[key];
 }
 return finish(owned,individuals,put,remove,counts);
}
root.NuvellUndoDelta=Object.freeze({reset,undo});
})(globalThis);