const assert=require('node:assert/strict');require('../search.js');require('../terminal-catalog.js');
const stage=NuvellTerminalCatalog.stage;
const base=[{dexNo:1,name:'old'}],manifest={schema:1,activeDexNos:[1],historicalDexNos:[],additions:[]};
assert.equal(stage(base,{schema:1,characters:[null]},manifest).ok,false);
assert.equal(stage(base,{schema:1,characters:[{dexNo:1}]},{...manifest,additions:[null]}).ok,false);
assert.deepEqual(base,[{dexNo:1,name:'old'}]);
console.log('Malformed bundle rejection PASS');
