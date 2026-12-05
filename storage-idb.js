/* Shared IndexedDB adapter. Environment is explicitly selected before initialization. */
(function(root){
'use strict';
function create(NAME){
const VERSION=1;
function open(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(NAME,VERSION);
  let abandoned=false;
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta');if(!db.objectStoreNames.contains('individuals'))db.createObjectStore('individuals',{keyPath:'id'})};
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>{abandoned=true;reject(Error('Database upgrade blocked'))};
  req.onsuccess=()=>{const db=req.result;if(abandoned){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
 });
}
async function transaction(mode,work){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(['meta','individuals'],mode);
  let result;
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(tx.error||Error('Transaction aborted'));
  try{work(tx,v=>{result=v})}catch(e){try{tx.abort()}catch(_){}reject(e)}
 })}finally{db.close()}
}
function read(){return transaction('readonly',(tx,set)=>{
 const m=tx.objectStore('meta').get('state'), rows=tx.objectStore('individuals').getAll();
 function finish(){if(m.readyState!=='done'||rows.readyState!=='done')return;if(!m.result){set(null);return}set({...m.result,individuals:Object.fromEntries(rows.result.map(x=>[x.id,x]))})}
 m.onsuccess=rows.onsuccess=finish;
})}
function replace(state,expectedRevision=null){return transaction('readwrite',(tx,set)=>{
 const meta=tx.objectStore('meta'), rows=tx.objectStore('individuals'), req=meta.get('state');
 req.onsuccess=()=>{const current=req.result;if((current?.revision??null)!==expectedRevision){tx.abort();return}const {individuals,...rest}=state;const revision=(current?.revision||0)+1;rows.clear();for(const x of Object.values(individuals))rows.put(x);meta.put({...rest,revision},'state');set(revision)};
})}
function patch({expectedRevision,put=[],remove=[],metadata}){return transaction('readwrite',(tx,set)=>{
 const meta=tx.objectStore('meta'),rows=tx.objectStore('individuals'),req=meta.get('state');
 req.onsuccess=()=>{const current=req.result;if(!current||current.revision!==expectedRevision){tx.abort();return}for(const id of remove)rows.delete(id);for(const x of put)rows.put(x);const revision=current.revision+1;meta.put({...current,...metadata,revision},'state');set(revision)};
})}
return Object.freeze({read,replace,patch});
}
root.NuvellStorageAdapter=Object.freeze({create});
})(globalThis);
