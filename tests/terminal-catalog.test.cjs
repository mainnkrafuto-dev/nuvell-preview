const assert=require('node:assert/strict');const fs=require('node:fs');require('../search.js');require('../terminal-catalog.js');
const out=process.argv[2]||'terminal-output';const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));const master=read(out+'/master.json'),manifest=read(out+'/manifest.json');const base=read('catalog/verified/master.json').characters.map(c=>({...c,name:'original-'+c.dexNo}));
const before=JSON.stringify(base);const result=NuvellTerminalCatalog.stage(base,master,manifest);assert.equal(result.ok,true,result.reason);assert.equal(result.activeCount,manifest.activeDexNos.length);assert.equal(result.characters.length,manifest.activeDexNos.length+manifest.historicalDexNos.length);assert.equal(JSON.stringify(base),before);
const by=new Map(result.characters.map(c=>[c.dexNo,c]));assert.equal(by.get(5885).historical,true);assert.equal(by.get(9591).historical,manifest.historicalDexNos.includes(9591));for(const n of manifest.historicalDexNos){assert.equal(by.get(n).historical,true);assert.equal(by.get(manifest.retiredTo[n]).historical,false);}assert.equal(by.get(9037).name,'桜');assert(!result.characters.some(c=>/[（(]通常[）)]/.test(c.name)));assert.equal(by.get(9038).name,'桜（描き下ろし）');assert.equal(by.get(5843).name,'エミリア＆スバル');assert.equal(by.get(9469).name,'original-9469');assert(NuvellSearch.matches(by.get(9037),NuvellSearch.normalize('さくら')));assert.equal(NuvellTerminalCatalog.stage(base,{...master,characters:master.characters.slice(1)},manifest).ok,false);assert.equal(JSON.stringify(base),before);console.log('Expanded catalog staging, history preservation, search and fail-closed validation PASS');

require('../individuals.js');require('../team-model.js');
const I=globalThis.NuvellIndividuals,T=globalThis.NuvellTeams;
let saved=I.migrate({schema:2,ids:['a','b'],owned:{'a:5885':2,'b:5885':1,'a:9591':1}});
const ids=Object.keys(saved.individuals);const x=saved.individuals[ids[0]];
x.slotCount=3;x.fruits=[{fruitId:'same_atk',grade:'L'},null,null];x.goals=[{fruitId:'same_atk',grade:'EL'},null,null];x.tags=['厳選予定'];
const members=[{type:'owned',individualId:x.id},{type:'friend',id:'old-friend',dexNo:5885,capacity:2,fruits:[null,null]},null,null];
saved.teamPresets=[{members}];I.assertState(saved);
const savedBefore=JSON.stringify(saved);
const updated=NuvellTerminalCatalog.stage(base,master,manifest);
assert.equal(updated.ok,true,updated.reason);
const catalog=new Map(updated.characters.map(c=>[c.dexNo,c]));
for(const item of Object.values(saved.individuals))assert(catalog.has(item.dexNo),'owned dex must remain resolvable');
assert.equal(catalog.get(5885).historical,true);assert.equal(saved.owned['a:5885'],2);assert.equal(saved.owned['b:5885'],1);assert.equal(saved.owned['a:9591'],1);
const resolved=T.resolve(members,{owned:id=>saved.individuals[id],character:n=>catalog.get(n),mode:'current'});
assert.equal(resolved[0].row.dexNo,5885);assert.equal(resolved[1].row.dexNo,5885);
assert.equal(JSON.stringify(saved),savedBefore);I.assertState(saved);
console.log('Owned historical dex, multiple accounts, fruits, goals, tags and team references preserved PASS');

if(manifest.activeDexNos.includes(4143)){const nayuta=by.get(4143);assert.equal(nayuta.name,'那由他');assert.equal(nayuta.race,'魔王');assert.equal(nayuta.shot,'反射');assert.equal(nayuta.battleType,'スピード');assert.equal(nayuta.rarity,6);assert(NuvellSearch.matches(nayuta,NuvellSearch.normalize('なゆた')));assert(nayuta.icon.endsWith('/0041/4143.webp'));const detail=read(out+'/details/0041.json').characters.find(c=>c.dexNo===4143);assert.equal(detail.statsWithTasu['Lv極'].attack,'31303');assert.equal(detail.abilities.gauge[0],'超アンチ重力バリア');assert.match(detail.abilityRows['友情コンボ'][0].text,/友情アップ/);assert.equal(detail.provenance.type,'user_confirmed_game_screenshot');}
