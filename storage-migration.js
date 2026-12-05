/* Explicit migration helper. Not loaded by the application until integration. */
(function(root){
'use strict';
function create(KEY,defaultDb){
function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value}
function equal(a,b){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b))}
function payload(state){const {revision,...data}=state;return data}
function validate(s){if(!s||!Array.isArray(s.accounts)||!Array.isArray(s.ids)||!Array.isArray(s.colors)||s.accounts.length!==s.ids.length||s.colors.length!==s.ids.length||s.ids[0]!=='all'||new Set(s.ids).size!==s.ids.length||!s.accounts.every(x=>typeof x==='string')||!s.ids.every(x=>typeof x==='string')||!s.colors.every(x=>typeof x==='string')||!s.owned||!Object.values(s.owned).every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('Invalid account metadata');root.NuvellIndividuals.assertState(s);return s}
async function migrate({storage=root.localStorage,db=defaultDb}={}){
 const raw=storage.getItem(KEY);if(raw===null)throw Error('Migration source missing');
 let source=JSON.parse(raw);if(source.schema===2)source=root.NuvellIndividuals.migrate(source);validate(source);
 const existing=await db.read();
 if(storage.getItem(KEY)!==raw)throw Error('Source changed during migration');
 if(existing){validate(payload(existing));if(!equal(payload(existing),source))throw Error('Existing IndexedDB differs; no overwrite');return {status:'already-migrated',revision:existing.revision,count:Object.keys(source.individuals).length}}
 const revision=await db.replace(source,null);
 const saved=await db.read();if(!saved||saved.revision!==revision||!equal(payload(saved),source))throw Error('Migration verification failed');
 if(storage.getItem(KEY)!==raw)throw Error('Source changed during migration; both copies retained');
 return {status:'verified',revision,count:Object.keys(source.individuals).length};
}
return Object.freeze({migrate,equal});
}
root.NuvellMigrationFactory=Object.freeze({create});
if(root.NuvellProductionStorage)root.NuvellProductionMigration=create('nuvell-state-v2',root.NuvellProductionStorage);
if(root.NuvellPreviewStorage)root.NuvellPreviewMigration=create('nuvell-preview-state-v2',root.NuvellPreviewStorage);
})(globalThis);
