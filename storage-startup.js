/* Startup coordinator. Explicit opt-in only until application integration. */
(function(root){
'use strict';
function create(SOURCE,MARK,defaultDb,migration){
function unpack(record){if(!record||!Number.isSafeInteger(record.revision)||record.revision<1)throw Error('Invalid IndexedDB revision');const {revision,...state}=record;root.NuvellIndividuals.assertState(state);if(!Array.isArray(state.accounts)||!Array.isArray(state.ids)||!Array.isArray(state.colors)||state.ids[0]!=='all'||state.accounts.length!==state.ids.length||state.colors.length!==state.ids.length||new Set(state.ids).size!==state.ids.length)throw Error('Invalid account metadata');return {state,revision}}
async function start({storage=root.localStorage,db=defaultDb}={}){
 const marker=storage.getItem(MARK),raw=storage.getItem(SOURCE);
 if(marker!==null&&marker!=='1')throw Error('Unknown activation marker');
 let record=await db.read();
 if(marker==='1'){
  if(!record)throw Error('Active IndexedDB missing; recovery required');
 }else{
  await migration.migrate({storage,db});
  record=await db.read();
  const verified=unpack(record);
  if(storage.getItem(SOURCE)!==raw)throw Error('Migration source changed');
  let source=JSON.parse(raw);if(source.schema===2)source=root.NuvellIndividuals.migrate(source);
  if(!migration.equal(source,verified.state))throw Error('Activation verification failed');
  storage.setItem(MARK,'1');
 }
 const {state,revision}=unpack(record);
 return {state,queue:root.NuvellWriteQueue.create(db,revision)};
}
return Object.freeze({start});
}
root.NuvellStartupFactory=Object.freeze({create});
if(root.NuvellProductionStorage&&root.NuvellProductionMigration)root.NuvellProductionStartup=create('nuvell-state-v2','nuvell-idb-active-v1',root.NuvellProductionStorage,root.NuvellProductionMigration);
if(root.NuvellPreviewStorage&&root.NuvellPreviewMigration)root.NuvellPreviewStartup=create('nuvell-preview-state-v2','nuvell-preview-idb-active-v1',root.NuvellPreviewStorage,root.NuvellPreviewMigration);
})(globalThis);