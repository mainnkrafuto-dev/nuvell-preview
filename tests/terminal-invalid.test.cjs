const assert=require('node:assert/strict');require('../search.js');require('../terminal-catalog.js');
const stage=NuvellTerminalCatalog.stage;
const base=[{dexNo:1,name:'old'}],manifest={schema:1,activeDexNos:[1],historicalDexNos:[],additions:[]};
assert.equal(stage(base,{schema:1,characters:[null]},manifest).ok,false);
assert.equal(stage(base,{schema:1,characters:[{dexNo:1}]},{...manifest,additions:[null]}).ok,false);
assert.deepEqual(base,[{dexNo:1,name:'old'}]);
console.log('Malformed bundle rejection PASS');

const trait={rarity:6,element:'水',shot:'反射',battleType:'バランス',race:'神',formation:'獣神化',fullNameReading:'しんき'};
const rows=[{...trait,dexNo:1,fullName:'旧キャラ'},{...trait,dexNo:2,fullName:'新キャラ',displayName:'新キャラ',displayNameReading:'しんきゃら'}];
const addition={dexNo:2,fullName:'新キャラ',displayName:'新キャラ',displayNameStatus:'automatic_listing',kind:'new_character',existingDexNos:[],successorOf:[],sourcePage:'https://game.technophere.com/monst/char/200/',acquisition:['ガチャ（恒常）']};
const freshManifest={...manifest,activeDexNos:[1,2],additions:[addition]};
assert.equal(stage(base,{schema:1,characters:rows},freshManifest).activeCount,2);
for(const changes of [{sourcePage:'https://invalid.example/'},{kind:'higher_stage'},{displayNameStatus:'provisional'},{successorOf:[1]}]){
 assert.equal(stage(base,{schema:1,characters:rows},{...freshManifest,additions:[{...addition,...changes}]}).ok,false);
}
assert.deepEqual(base,[{dexNo:1,name:'old'}]);
console.log('Independent new character addition and invalid identity rejection PASS');

const localResult=stage(base,{schema:1,characters:rows},{...freshManifest,localIcons:[1,2]});
assert.equal(localResult.ok,true,localResult.reason);assert(localResult.characters[1].icon.endsWith('/catalog/terminal-candidate/icons/0000/2.webp'));
for(const localIcons of [null,{},[1],[1,2,2],[1,3]])assert.equal(stage(base,{schema:1,characters:rows},{...freshManifest,localIcons}).ok,false);
console.log('Complete local icon coverage and malformed manifest rejection PASS');

const manual={...addition,kind:'manual_character',sourcePage:null,displayNameStatus:'user_confirmed',provenance:'user_confirmed_game_screenshot'};
const manualManifest={...freshManifest,additions:[manual],localIcons:[1,2]};
const manualResult=stage(base,{schema:1,characters:rows},manualManifest);assert.equal(manualResult.ok,true,manualResult.reason);assert(manualResult.characters[1].image_source.endsWith('/icons/0000/2.webp'));
for(const change of [{provenance:'unverified'},{sourcePage:'https://example.com/'},{displayNameStatus:'provisional'},{existingDexNos:[3]}])assert.equal(stage(base,{schema:1,characters:rows},{...manualManifest,additions:[{...manual,...change}]}).ok,false);
assert.equal(stage(base,{schema:1,characters:rows},{...manualManifest,localIcons:undefined}).ok,false);
console.log('Manual screenshot identity and local icon requirement PASS');

const provisionalRows=[rows[0],{...rows[1],provisional:true,race:'不明',shot:'不明',battleType:'不明',rarity:null}];
const provisionalManifest={...freshManifest,provisionalDexNos:[2],localIcons:[1],missingIcons:[2],additions:[{...addition,acquisition:[]}]};
const partial=stage(base,{schema:1,characters:provisionalRows},provisionalManifest);assert.equal(partial.ok,true,partial.reason);assert.equal(partial.characters[1].acquisition,'unknown');assert.equal(partial.characters[1].image_source,'');assert.equal(partial.characters[1].rarity,null);assert.equal(NuvellTerminalCatalog.classify(partial.characters,{schema:1,review:[],characters:[{dexNo:1,familyId:1,artworkId:1,rarity:6,sourceAcquisition:[],displayNameOverride:null},{dexNo:2,familyId:2,artworkId:2,rarity:null,sourceAcquisition:[],displayNameOverride:null}]}).ok,true);assert.equal(stage(base,{schema:1,characters:provisionalRows},freshManifest).ok,false);assert.equal(stage(base,{schema:1,characters:provisionalRows},{...provisionalManifest,missingIcons:[1]}).ok,false);console.log('Explicit provisional identity, unknown traits and missing icon coverage PASS');
