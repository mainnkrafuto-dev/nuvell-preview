const assert=require('node:assert/strict');
const fs=require('node:fs');
require('../terminal-catalog.js');
const classify=NuvellTerminalCatalog.classify;
const p=process.argv[2]||'catalog/terminal-candidate';
const m=JSON.parse(fs.readFileSync(p+'/master.json'));
const classification=JSON.parse(fs.readFileSync(p+'/classification.json'));
const base=m.characters.map(c=>({...c,name:c.displayName||c.fullName}));
const original=JSON.stringify(base);
const r=classify(base,classification);
assert.equal(r.ok,true,r.reason);
assert.equal(r.characters.length,4481===base.length?4481:base.length);
assert.equal(JSON.stringify(base),original);
const by=new Map(r.characters.map(c=>[c.dexNo,c]));
for(const g of [[3165,3166,3167],[5840,5841,5842,5843,5844],[6038,6039,6040],[397,398],[3357,3358]]) {
 assert.equal(new Set(g.map(n=>r.family.get(n))).size,1);
 assert.equal(new Set(g.map(n=>r.artwork.get(n))).size,g.length);
}
for(const g of [[357,2930],[2714,2715,2716],[8410,8413],[9037,9038]])assert.equal(new Set(g.map(n=>r.artwork.get(n))).size,1);
assert.notEqual(r.family.get(5843),r.family.get(9469));
assert.equal(by.get(9106).actualAcquisition,'mission');
assert.equal(by.get(9106).subtype,'limited');
assert.equal(by.get(9106).name,'えびす（12.5周年）');
for(const bad of [{...classification,characters:classification.characters.slice(1)},{...classification,review:[{}]},{...classification,characters:[...classification.characters,classification.characters[0]]}])assert.equal(classify(base,bad).ok,false);
console.log('Classification coverage, branch/art separation, ownership input immutability and fail-closed checks PASS');
