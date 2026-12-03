/* nuvell individual inventory foundation. Pure data operations; no storage or network. */
(function(root){
"use strict";
const clone=x=>JSON.parse(JSON.stringify(x));
const idFor=(key,n)=>"legacy:"+key+":"+n;
function defaultSlots(formation,acquisition){const f=String(formation||'').replace(/\s/g,'');if(/獣神化/.test(f))return 2;if(['進化','神化'].includes(f)){if(acquisition==='gacha')return 1;if(acquisition==='other')return 0}return null}
function migrate(state){
 if(!state||state.schema!==2||!state.owned||!Array.isArray(state.ids))throw Error("Expected schema 2");
 const individuals={};
 for(const [key,count] of Object.entries(state.owned)){
  const [accountId,dexNo,...extra]=key.split(":");
  if(extra.length||accountId==="all"||!state.ids.includes(accountId)||!/^\d+$/.test(dexNo)||!Number.isSafeInteger(count)||count<0)throw Error("Invalid inventory");
  for(let n=1;n<=count;n++){const id=idFor(key,n);individuals[id]={id,accountId,dexNo:Number(dexNo),slotCount:null,fruits:null,goals:null,tags:[]};}
 }
 const result={...clone(state),schema:3,individuals};
 assertState(result);return result;
}
function counts(individuals){const out={};for(const x of Object.values(individuals)){const k=x.accountId+":"+x.dexNo;out[k]=(out[k]||0)+1}return out}
function assertState(state){
 if(state.schema!==3||!state.individuals||!state.owned)throw Error("Invalid schema 3");
 for(const [id,x] of Object.entries(state.individuals)){
  if(!x||id!==x.id||!state.ids.includes(x.accountId)||x.accountId==="all"||!Number.isSafeInteger(x.dexNo)||x.dexNo<1||!(x.slotCount===null||[0,1,2,3,4].includes(x.slotCount))||!Array.isArray(x.tags)||!x.tags.every(t=>typeof t==="string"))throw Error("Invalid individual");
  for(const field of ["fruits","goals"]){const a=x[field];if(a!==null&&(!Array.isArray(a)||a.length!==x.slotCount||!a.every(f=>f===null||(f&&typeof f.fruitId==="string"&&typeof f.grade==="string"))))throw Error("Invalid slots")}
 }
 const actual=counts(state.individuals);for(const k of new Set([...Object.keys(actual),...Object.keys(state.owned)]))if((actual[k]||0)!==(state.owned[k]||0))throw Error("Inventory mismatch");
 return true;
}
function add(state,accountId,dexNo,id){assertState(state);if(!id||state.individuals[id])throw Error("Duplicate individual");const next=clone(state);next.individuals[id]={id,accountId,dexNo,slotCount:null,fruits:null,goals:null,tags:[]};next.owned=counts(next.individuals);assertState(next);return next}
function remove(state,id,confirmed=false){assertState(state);const x=state.individuals[id];if(!x)throw Error("Unknown individual");if(!confirmed&&(x.fruits!==null||x.goals!==null||x.tags.length))throw Error("Confirmation required");const next=clone(state);delete next.individuals[id];next.owned=counts(next.individuals);assertState(next);return next}
root.NuvellIndividuals=Object.freeze({migrate,counts,assertState,add,remove,defaultSlots});
})(typeof globalThis!=="undefined"?globalThis:this);
