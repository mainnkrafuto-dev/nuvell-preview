require('../team-model.js');
require('../storage-queue.js');
const assert=require('node:assert/strict');
(async()=>{
const T=globalThis.NuvellTeams,Q=globalThis.NuvellWriteQueue;
const old={name:'old',ids:['a','b','c','d'],mode:'goal',extras:['1','2','3','4'],targets:[100,200,300,400],upper:[200,300,400,500],spot:'2000',lonely:true,preserveOther:false};
const v=T.upgrade(old,'v2');v.members[3]={type:'friend',id:'virtual',dexNo:42,capacity:1,fruits:[{fruitId:'same_atk',grade:'L'}]};
let state={revision:1,teamPresets:[old],individuals:{a:{id:'a',dexNo:42,fruits:[]}}};
const db={async patch(p){assert.equal(p.expectedRevision,state.revision);state={...state,...p.metadata,revision:state.revision+1};return state.revision}};
const queue=Q.create(db,1),expected=JSON.parse(JSON.stringify(v));const pending=queue.patch({metadata:{teamPresets:[old,v]}});v.members[3].fruits[0].grade='EL';await pending;await queue.flush();
assert.deepEqual(state.teamPresets[1],expected);assert.deepEqual(Object.keys(state.individuals),['a']);assert.deepEqual(T.readMembers(JSON.parse(JSON.stringify(state.teamPresets[1]))),expected.members);assert.deepEqual(state.teamPresets[1].calculation.upper,old.upper);assert.equal(state.teamPresets[1].calculation.lonely,true);assert.equal(state.teamPresets[1].calculation.preserveOther,false);
const fruit={fruitId:'same_atk',grade:'L'},members=[{type:'owned',individualId:'a'},null,null,null];
for(const complete of [true,false]){const rows=T.resolve(members,{owned:()=>({dexNo:42,slotCount:2,fruits:[fruit,null],goals:[null,null],goalCompleteLayout:complete}),character:()=>({}),mode:'goal'});assert.deepEqual(rows[0].row.fruits,complete?[null,null]:[fruit,null]);}
console.log('Team persistence and goal resolution assertions passed');
})().catch(e=>{console.error(e);process.exitCode=1});
