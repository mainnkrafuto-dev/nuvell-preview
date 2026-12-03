/* Serial write coordinator; integration is deliberately separate. */
(function(root){
'use strict';
function create(db,initialRevision){
 let revision=initialRevision,tail=Promise.resolve(),failure=null,pending=0;
 function enqueue(operation){
  if(failure)return Promise.reject(failure);
  pending++;
  const task=tail.then(async()=>{if(failure)throw failure;try{revision=await operation(revision);return revision}catch(e){failure=e;throw e}});
  tail=task.then(()=>{pending--},()=>{pending--});
  return task;
 }
 function patch(change){const copy=JSON.parse(JSON.stringify(change));return enqueue(rev=>db.patch({...copy,expectedRevision:rev}))}
 function replace(state){const copy=JSON.parse(JSON.stringify(state));return enqueue(rev=>db.replace(copy,rev))}
 async function flush(){await tail;if(failure)throw failure;return revision}
 return Object.freeze({patch,replace,flush,status:()=>({revision,pending,failed:!!failure})});
}
root.NuvellWriteQueue=Object.freeze({create});
})(globalThis);