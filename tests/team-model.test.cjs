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

{
 const realMaster=JSON.parse(require('node:fs').readFileSync('catalog/fruits.json','utf8'));
 const fruit=(fruitId,grade='L')=>({fruitId,grade});
 const members=[
  {race:'幻妖',shot:'反射',battleType:'超バランス',fruits:[fruit('ss_add','EL'),fruit('soldier_reduce'),fruit('same_atk')]},
  {race:'亜人',shot:'反射',battleType:'パワー',fruits:[fruit('general_reduce','EL'),fruit('same_atk'),fruit('same_hp_atk'),fruit('same_atk_spd')]},
  {race:'妖精',shot:'貫通',battleType:'超スピード',fruits:[fruit('same_atk'),fruit('same_hp_atk'),fruit('same_atk_spd'),fruit('same_spd')]},
  {race:'亜人',shot:'反射',battleType:'超スピード',fruits:[fruit('ss_add'),fruit('war_atk'),fruit('war_hp_atk'),fruit('war_atk_spd')]}
 ].map((x,i)=>({...x,id:i,formation:'獣神化・改',capacity:x.fruits.length,originalCapacity:x.fruits.length,originalFruits:x.fruits}));
 const before=JSON.stringify(members),extras=[2000,2000,2000,2000],targets=[0,0,14000,0],opts={lonely:true,limit:1500000,timeLimit:10000};
 eq(A.calculate(members,realMaster).map(x=>x.total+2000),[5000,9000,12500,12500]);
 for(const preserveOther of [true,false]){
  const v=A.propose(members,realMaster,targets,extras,{...opts,preserveOther});
  eq(v.status,'ok');eq(v.limited,false);eq(v.values.map(x=>x.total+2000),[5000,9000,preserveOther?14100:14000,12500]);
  eq(v.changes.length,preserveOther?2:1);eq(v.changes.every(x=>x.i===2&&x.to),true);
  for(const i of [0,1,3])eq(v.layout[i].filter(Boolean),members[i].fruits);
  if(!preserveOther){eq(v.changes[0],{i:2,slot:3,from:fruit('same_spd'),to:fruit('shoot_atk')});eq(v.score[0],0);eq(v.score[2],0)}
  else{eq(v.layout[2][3].fruitId,'same_spd');eq(v.score[0],1);eq(v.score[2],2)}
  eq(JSON.stringify(members),before);
 }
 const bounded=members.map((x,i)=>({...x,fixed:i!==0,fruits:i===0?[fruit('same_atk'),fruit('ss_add','EL')]:[],capacity:i===0?2:0}));
 const b=A.propose(bounded,realMaster,[0,0,0,0],[0,0,0,0],{...opts,preserveOther:false,upperBounds:[1000,null,null,null]});
 eq(b.status,'ok');eq(b.values[0].total,0);eq(b.layout[0].some(x=>x?.fruitId==='ss_add'&&x.grade==='EL'),true);eq(b.layout[0].some(x=>x?.fruitId==='same_atk'),false);
 console.log('Existing-fruit preservation ON/OFF and hard upper bound PASS');
}

{
 const realMaster=JSON.parse(require('node:fs').readFileSync('catalog/fruits.json','utf8')),extra=[2000,2000,2000,2000];
 const rows=[0,1,2,3].map(i=>({id:i,race:'妖精',shot:'反射',battleType:'スピード',formation:'獣神化',capacity:3,fruits:[null,null,null]}));
 const before=JSON.stringify(rows),v=A.maximize(rows,realMaster,extra,{player:2});
 eq(v.status,'ok');eq(v.columns.map(c=>c.results[0].maximum),[16000,16000,16000,16000]);eq(v.columns.map(c=>c.results[16].maximum),[17400,17400,17400,17400]);
 eq(v.columns[0].results.slice(0,4).map(r=>r.maximum),[16000,16300,16500,16700]);
 for(const c of v.columns)for(let n=0;n<=16;n++){const r=c.results[n];eq(r.score[2]<=n,true);eq(r.maximum,r.values[2].total+2000);eq(r.limited,false)}
 eq(JSON.stringify(rows),before);
 const single=rows.map((x,i)=>({...x,race:['妖精','亜人','神','幻妖'][i],shot:i===2?'貫通':'反射',battleType:i===2?'パワー':'スピード',fixed:i!==2}));
 const w=A.maximize(single,realMaster,extra,{player:2});eq(w.columns.map(c=>c.results[0].maximum),[9000,10000,10500,12000]);eq(w.columns.map(c=>c.results[16].maximum),[9700,10800,11350,13000]);
 const locked=single.map((x,i)=>({...x,fixed:true,fruits:i===2?[{fruitId:'same_atk',grade:'EL'},null,null]:[null,null,null]}));const a=A.maximize(locked,realMaster,extra,{player:2});eq(a.columns[0].onlyL,null);eq(a.columns[0].results[0].maximum,5300);
 console.log('Maximum attack: target, EL budgets, lonely, fourth, fixed friends, immutable input PASS');
}

{
 const master=JSON.parse(require('node:fs').readFileSync('catalog/fruits.json','utf8'));
 const t=[0,1,2,3].map(i=>({id:i,race:['妖精','亜人','神','幻妖'][i],shot:i===2?'貫通':'反射',battleType:i===2?'パワー':'スピード',formation:i===2?'進化':'獣神化',capacity:0,fruits:[],fixed:true,...(i===2?{member:{type:'friend'}}:{})}));
 for(const include of [false,true]){
  const basis=A.searchMembers(t,include),v=A.maximize(basis,master,[0,0,0,0],{single:true,player:2,greatHero:true,maxEL:0});
  eq(v.maximum,include?7000:0);eq(v.layout[2].length,include?3:0);eq(t[2].capacity,0);eq(t[2].fixed,true);
  eq(A.propose(basis,master,[0,0,3000,0],[0,0,0,0],{greatHero:false,maxEL:0,timeLimit:10000}).status,include?'ok':'impossible');
 }
 const b=A.searchMembers(t.map((x,i)=>i===2?{...x,formation:'獣神化'}:x),true);
 for(const greatHero of [false,true]){const v=A.maximize(b,master,[0,0,0,0],{single:true,player:2,lonely:true,greatHero,maxEL:0});eq(v.maximum,greatHero?10000:8000);eq(v.layout[2].length,greatHero?4:3);eq(v.score[2],0)}
 console.log('Selected settings: friend switch, automatic slots, hero permission, EL limit PASS');
}
