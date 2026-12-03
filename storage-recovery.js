/* Recovery coordinator: read authoritative committed state, never replay stale writes. */
(function(root){
'use strict';
function create({db,queue,onFreeze,onRestore}){
 let active=null;
 function recover(){
 if(active)return active;
 active=(async()=>{
 onFreeze();
 try{await queue.flush()}catch(e){if(!queue.status().failed)throw e}
 const record=await db.read();
 if(!record||!Number.isSafeInteger(record.revision)||record.revision<1)throw Error('Committed state unavailable');
 const {revision,...state}=record;
 root.NuvellIndividuals.assertState(state);
 if(!Array.isArray(state.accounts)||!Array.isArray(state.ids)||!Array.isArray(state.colors)||state.ids[0]!=='all'||state.accounts.length!==state.ids.length||state.colors.length!==state.ids.length||new Set(state.ids).size!==state.ids.length)throw Error('Invalid account metadata');
 const nextQueue=root.NuvellWriteQueue.create(db,revision);
 await onRestore(state,nextQueue);
 return {state,queue:nextQueue,revision};
 })().finally(()=>{active=null});
 return active;
 }
 return Object.freeze({recover});
}
root.NuvellStorageRecovery=Object.freeze({create});
})(globalThis);