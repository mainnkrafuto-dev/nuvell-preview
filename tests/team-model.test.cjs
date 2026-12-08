require('../team-model.js');
require('../team-attack.js');
const T=globalThis.NuvellTeams,A=globalThis.NuvellTeamAttack;
const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}));};
const f=(grade='L')=>({fruitId:'same_atk',grade});
const friend=(id)=>({type:'friend',id,dexNo:1,capacity:2,fruits:[f(),null]});
const owned=id=>({type:'owned',individualId:id});
const char={race:'妖精',shot:'反射',battleType:'バランス'};
const master={fruits:[{id:'same_atk',name:'同族加撃',category:'same',effects:{L:{atk:3000},EL:{atk:3300}}}]};
const tests=[
['legacy migration',()=>{const p={name:'old',ids:['a','b','c','d'],mode:'goal',spot:'2000',targets:[1,2,3,4]};const v=T.upgrade(p,'team-1');eq(v.members,p.ids.map(owned));eq(v.calculation.targets,p.targets);eq(v.calculation.spot,'2000');eq(p.version,undefined);}],
['duplicate identities',()=>{eq(T.validMembers([owned('a'),owned('a'),null,null]),false);eq(T.validMembers([friend('a'),friend('b'),null,null]),true);eq(T.validMembers([friend('a'),friend('a'),null,null]),false);}],
['resolve missing and empty',()=>{const v=T.resolve([owned('a'),friend('a'),null,{...friend('b'),dexNo:2}],{owned:()=>null,character:n=>n===1?char:null});eq(v.map(x=>x.status),['missing-individual','ok','empty','missing-character']);eq(v[1].row.fixed,true);}],
['fixed friend benefits and duplicate suppression',()=>{const team=[friend('a'),friend('b'),friend('c'),friend('d')].map((m,i)=>({...char,id:m.id,fixed:true,capacity:2,fruits:m.fruits}));eq(A.calculate(team,master).map(x=>x.total),[3000,3000,3000,3000]);eq(A.optimize(team,master,[3300,3300,3300,3300],[0,0,0,0]).status,'impossible');eq(A.propose(team,master,[3000,3000,3000,3000],[0,0,0,0]).changes,[]);eq(A.propose(team,master,[3300,3300,3300,3300],[0,0,0,0]).status,'impossible');}],
['fixed plus editable EL',()=>{const team=[0,1,2,3].map(i=>({...char,id:i,fixed:i!==0,capacity:1,fruits:[f()]}));const v=A.optimize(team,master,[3300,3300,3300,3300],[0,0,0,0]);eq(v.status,'ok');eq(v.changes.map(c=>c.i),[0]);eq(team.map(x=>x.fruits[0].grade),['L','L','L','L']);}],
['rearrange does not move fixed fruits',()=>{const team=[0,1,2,3].map(i=>({...char,id:i,fixed:i===3,capacity:1,fruits:[i===3?f('EL'):null]}));const v=A.rearrange(team,master,[3300,3300,3300,3300],[0,0,0,0]);eq(v.status,'ok');eq(v.changes,[]);}]
];for(const [name,fn] of tests){fn();}console.log(tests.length+' team tests passed');
eq(T.externalAttack({extras:[100,200,300,400],spot:0,spotConfig:{spotOn:true,hostMain:'王者',commonSub:'なし'}},'火',2),2300);eq(T.externalAttack({extras:[100,200,300,400],spot:0,spotConfig:{spotOn:false,hostMain:'王者'}},'火',2),300);eq(T.externalAttack({extras:[100,200,300,400],spot:2000},'火',2),2300);console.log('Saved memo external attack totals PASS');

const attrSpot={extras:[0,100,200,300],spot:0,spotConfig:{spotOn:true,hostMain:'火＋',commonSub:'水',advancedSpot:false}};eq(['火','水','木','闇'].map((a,i)=>T.externalAttack(attrSpot,a,i)),[2000,600,200,300]);eq(T.spotValue({...attrSpot,spotConfig:{...attrSpot.spotConfig,advancedSpot:true,subSpots:['なし','木＋','水','なし']}},'木'),1500);console.log('Attribute and individual sub spot totals PASS');

const initialSpot=T.normalizeSpotConfig(null);eq(initialSpot.spotOn,true);eq(initialSpot.hostMain,'王者');const previousSpot=T.normalizeSpotConfig({spotOn:false,hostMain:'闇',commonSub:'火',advancedSpot:true,subSpots:['火','水','木','なし']});eq(previousSpot.spotOn,false);eq(previousSpot.hostMain,'闇');eq(T.normalizeSpotConfig({...previousSpot,spotOn:true}).hostMain,'闇');eq(T.normalizeSpotConfig(null,false).spotOn,false);eq(T.normalizeSpotConfig({hostMain:'なし'}).hostMain,'王者');console.log('Spot preference normalization and off/on retention PASS');
