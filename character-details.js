/* Read-only, on-demand character detail access. No storage or UI side effects. */
(function(root){'use strict';
function create(fetcher,base='./catalog/verified/details/',limit=8){
 const cache=new Map(),pending=new Map();
 function valid(n){return Number.isSafeInteger(n)&&n>0}
 async function bucket(id){
  if(cache.has(id)){const data=cache.get(id);cache.delete(id);cache.set(id,data);return data}
  if(pending.has(id))return pending.get(id);
  const task=(async()=>{const response=await fetcher(base+String(id).padStart(4,'0')+'.json');if(!response.ok)throw Error('Character detail HTTP '+response.status);const body=await response.json();if(body?.schema!==1||!Array.isArray(body.characters))throw Error('Invalid character detail schema');const rows=new Map();for(const row of body.characters){if(!valid(row?.dexNo)||Math.floor(row.dexNo/100)!==id||rows.has(row.dexNo)||!row.stats||!row.abilityRows)throw Error('Invalid character detail record');rows.set(row.dexNo,row)}cache.set(id,rows);while(cache.size>limit)cache.delete(cache.keys().next().value);return rows})();
  pending.set(id,task);try{return await task}finally{pending.delete(id)}
 }
 return Object.freeze({async get(n){if(!valid(n))throw Error('Invalid dex number');const rows=await bucket(Math.floor(n/100));if(!rows.has(n))throw Error('Character details unavailable: '+n);return structuredClone(rows.get(n))}});
}
const fetcher=(...args)=>root.fetch(...args);let current=create(fetcher);root.NuvellDetails=Object.freeze({create,get:n=>current.get(n),useBase(base){if(!['./catalog/verified/details/','./catalog/terminal-candidate/details/'].includes(base))throw Error('Invalid detail base');current=create(fetcher,base)}});
})(globalThis);
