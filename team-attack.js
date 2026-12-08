(function(root){'use strict';const norm=(v,k)=>{let t=String(v||'').trim();if(k==='battleType')t=t.replace(/^超/,'').replace(/型$/,'');return t&&t!=='不明'&&t!=='-'?t:null};function calculate(team,master){if(team.length!==4||new Set(team.map(x=>x.id)).size!==4)throw Error('4体の異なる個体が必要です');const map=new Map(master.fruits.map(f=>[f.id,f]));const keys={same:'race',war:'battleType',shoot:'shot'};return team.map((target,i)=>{const best=new Map(),warnings=new Set();for(const [j,source] of team.entries())for(const f of source.fruits||[]){if(!f)continue;const meta=map.get(f.fruitId);if(!meta){warnings.add('不明な実: '+f.fruitId);continue}const key=keys[meta.category];const attack=/_atk(?:_|$)/.test(f.fruitId)||f.fruitId==='lonely_atk';if(!attack)continue;let applies=false;if(f.fruitId==='lonely_atk'){if(i!==j)continue;const race=norm(target.race,'race');if(!race||team.some(x=>!norm(x.race,'race'))){warnings.add('孤高の種族条件未確認');continue}applies=!team.some((x,k)=>k!==i&&norm(x.race,'race')===race)}else if(key){const a=norm(target[key],key),b=norm(source[key],key);if(i===j)applies=true;else if(!a||!b){warnings.add(meta.name+'の適用条件未確認');continue}else applies=a===b}if(!applies)continue;const value=meta.effects?.[f.grade]?.atk;if(!Number.isFinite(value)){warnings.add(meta.name+' '+f.grade+' の効果量未確認');continue}if(!best.has(f.fruitId)||best.get(f.fruitId).value<value)best.set(f.fruitId,{name:meta.name,grade:f.grade,value,source:j+1})}return {total:[...best.values()].reduce((n,x)=>n+x.value,0),details:[...best.values()],warnings:[...warnings]}})}function formMax(x){return /^(進化|神化)$/.test(x.formation||'')?3:4}
function searchCapacity(x,greatHero){return Math.min(formMax(x),greatHero||(x.originalCapacity??x.capacity??x.fruits?.length??0)>=4?4:3)}
function searchMembers(team,includeFriends=false){return team.map(x=>x&&x.fixed&&x.member?.type==='friend'&&includeFriends?{...x,fixed:false}:x)}
function scoreLayout(team,draft){let lonely=0,fourth=0,el=0,elOwners=0,lower=0,changes=0,removed=0;for(let i=0;i<team.length;i++){const x=team[i],y=draft[i];if(x.fixed)continue;const a=x.fruits||[],b=y.fruits||[];removed+=a.filter(Boolean).filter(f=>!b.some(g=>g?.fruitId===f.fruitId)).length;const oldEL=new Set((x.originalFruits||a).filter(f=>f?.grade==='EL').map(f=>f.fruitId));const upgrades=b.filter(f=>f?.grade==='EL'&&!oldEL.has(f.fruitId)).length;el+=upgrades;elOwners+=Number(upgrades>0);lonely+=Number(b.some(f=>f?.fruitId==='lonely_atk')&&!a.some(f=>f?.fruitId==='lonely_atk'));fourth+=Number(b.filter(Boolean).length>3&&(x.originalCapacity??Math.max(x.capacity??0,a.length))<4);lower+=b.filter(f=>f&&/^(same|shoot|war)_.*atk|^lonely_atk$/.test(f.fruitId)&&!['L','EL'].includes(f.grade)).length;changes+=Math.max(a.length,b.length)?Array.from({length:Math.max(a.length,b.length)},(_,j)=>a[j]?.fruitId!==b[j]?.fruitId||a[j]?.grade!==b[j]?.grade).filter(Boolean).length:0}const style=appearance(draft.filter((x,i)=>!team[i].fixed));return [lonely,fourth,el,elOwners,removed,lower,style[1],style[2],style[3],style[4],changes]}
function diffLayout(team,draft){return draft.flatMap((x,i)=>{const a=team[i].fruits||[],b=x.fruits||[];return Array.from({length:Math.max(a.length,b.length)},(_,slot)=>({i,slot,from:a[slot]||null,to:b[slot]||null})).filter(c=>c.from?.fruitId!==c.to?.fruitId||c.from?.grade!==c.to?.grade)})}
function optimize(team,master,targets,extras,{upperBounds=[null,null,null,null]}={}){const upper=upperBounds.map(v=>v==null||v===''?Infinity:Number(v));if(upper.some((v,i)=>!(v>targets[i])))throw Error('上限は最低加撃量より大きくしてください');const base=calculate(team,master);if(base.some(v=>v.warnings.length))return {status:'unknown'};const map=new Map(master.fruits.map(f=>[f.id,f])),candidates=[];for(const [i,x] of team.entries())for(const [slot,f] of (x.fixed?[]:x.fruits||[]).entries()){if(!f||f.grade!=='L')continue;const m=map.get(f.fruitId);if(Number.isFinite(m?.effects?.L?.atk)&&m.effects.EL?.atk>m.effects.L.atk)candidates.push({i,slot})}if(candidates.length>16)throw Error('探索対象が多すぎます');const draft=team.map(x=>({...x,fruits:(x.fruits||[]).map(f=>f?{...f}:null)}));let best=null,checked=0;function search(start,left){if(!left){checked++;const values=calculate(draft,master);if(values.every((x,i)=>x.total+extras[i]>=targets[i]&&x.total+extras[i]<upper[i])){const score=scoreLayout(team,draft);if(!best||compareAppearance(score,best.score)<0)best={status:'ok',values,changes:diffLayout(team,draft).map(c=>({...c,from:{...c.from},to:{...c.to}})),score,layout:draft.map(x=>x.fruits.map(f=>f?{...f}:null))}}return}for(let j=start;j<=candidates.length-left;j++){const c=candidates[j];draft[c.i].fruits[c.slot].grade='EL';search(j+1,left-1);draft[c.i].fruits[c.slot].grade='L'}}for(let k=0;k<=candidates.length;k++){search(0,k);if(best)return {...best,checked,limited:false}}return {status:'impossible',checked}}
function rearrange(team,master,targets,extras,limit=20000,{upperBounds=[null,null,null,null]}={}){const upper=upperBounds.map(v=>v==null||v===''?Infinity:Number(v));if(upper.some((v,i)=>!(v>targets[i])))throw Error('上限は最低加撃量より大きくしてください');const base=calculate(team,master);if(base.some(v=>v.warnings.length))return {status:'unknown'};const slots=[],pool=[],map=new Map(master.fruits.map(f=>[f.id,f]));const draft=team.map(x=>({...x,fruits:(x.fruits||[]).map(f=>f?{...f}:null)}));for(const [i,x] of team.entries())for(const [j,f] of (x.fixed?[]:x.fruits||[]).entries()){if(f&&Number.isFinite(map.get(f.fruitId)?.effects?.[f.grade]?.atk)){slots.push([i,j]);pool.push(f)}}if(slots.length>16)throw Error('探索対象が多すぎます');const meets=v=>v.every((x,i)=>x.total+extras[i]>=targets[i]&&x.total+extras[i]<upper[i]);let checked=0,steps=0,stopped=false,found=meets(base)?{status:'ok',changes:[],values:base,checked:1,score:scoreLayout(team,team),layout:team.map(x=>x.fruits.map(f=>f?{...f}:null))}:null;const used=new Set();function visit(k){if(++steps>limit){stopped=true;return}if(k===slots.length){checked++;const values=calculate(draft,master);if(meets(values)){const changes=slots.flatMap(([i,j])=>{const a=team[i].fruits[j],b=draft[i].fruits[j];return a.fruitId===b.fruitId&&a.grade===b.grade?[]:[{i,slot:j,from:map.get(a.fruitId).name+' '+a.grade,to:map.get(b.fruitId).name+' '+b.grade}]});const score=scoreLayout(team,draft);if(!found||compareAppearance(score,found.score)<0||(compareAppearance(score,found.score)===0&&changes.length<found.changes.length))found={status:'ok',changes,values,checked,score,layout:draft.map(x=>x.fruits.map(f=>f?{...f}:null))}}return}const seen=new Set(),[i,j]=slots[k];for(let n=0;n<pool.length;n++){if(used.has(n))continue;const f=pool[n],key=f.fruitId+':'+f.grade;if(seen.has(key))continue;seen.add(key);used.add(n);draft[i].fruits[j]=f;visit(k+1);used.delete(n);if(stopped)return}}visit(0);return found?{...found,checked,limited:stopped}:{status:stopped?'limit':'impossible',checked}}function appearance(team){let fourth=0,mixed=0,spread=0,preferred=0,fourthStyle=0;for(const x of team){const fs=(x.fruits||[]).filter(Boolean),attack=fs.filter(f=>/^(same|war|shoot)_(atk|hp_atk|atk_spd)$/.test(f.fruitId)),groups=new Map();for(const f of attack){const k=f.fruitId.split('_')[0];groups.set(k,(groups.get(k)||0)+1)}if(fs.length>=4){fourth++;const ids=new Set(attack.map(f=>f.fruitId));if(ids.has('same_atk')&&ids.has('same_hp_atk')&&ids.has('same_atk_spd')&&(ids.has('war_atk')||ids.has('shoot_atk')||fs.some(f=>f.fruitId==='lonely_atk')))fourthStyle++}if(groups.size>1)mixed+=groups.size-1;if(attack.length)spread++;for(const [k,n] of groups)if(n===3&&new Set(attack.filter(f=>f.fruitId.startsWith(k+'_')).map(f=>f.fruitId)).size===3)preferred+=k==='same'?3:2}return [fourth,mixed,spread,-preferred,-fourthStyle]}function compareAppearance(a,b){for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0}function propose(team,master,targets,extras,{lonely=false,greatHero=true,maxEL=16,limit=30000,timeLimit=750,preserveOther=true,upperBounds=[null,null,null,null]}={}){
const upper=upperBounds.map(v=>v==null||v===''?Infinity:Number(v));if(upper.length!==4||upper.some((v,i)=>!(v>targets[i])))throw Error('上限は最低加撃量より大きくしてください');const special=upper.some(Number.isFinite);const base=calculate(team,master);if(base.some(v=>v.warnings.length))return {status:'unknown'};if(team.some(x=>!norm(x.race,'race')||!norm(x.shot,'shot')||!norm(x.battleType,'battleType')))return {status:'unknown'};
const attack=f=>f&&(/^(same|war|shoot)_(atk|hp_atk|atk_spd)$/.test(f.fruitId)||f.fruitId==='lonely_atk');
const metas=new Map(master.fruits.map(m=>[m.id,m])),keys={same:'race',war:'battleType',shoot:'shot'};
const existingLonely=team.flatMap(x=>x.fruits||[]).filter(f=>f?.fruitId==='lonely_atk').length;
const ids=master.fruits.filter(m=>attack({fruitId:m.id})).map(m=>m.id),index=new Map(ids.map((id,i)=>[id,i])),width=ids.length*4;
function contribution(i,f){const a=new Float64Array(width);if(!attack(f))return a;const m=metas.get(f.fruitId),v=m?.effects?.[f.grade]?.atk;if(!Number.isFinite(v))return a;for(let j=0;j<4;j++){let yes=false;if(f.fruitId==='lonely_atk'){const race=norm(team[i].race,'race');yes=j===i&&!!race&&team.every((x,k)=>norm(x.race,'race')&&(k===i||norm(x.race,'race')!==race));}else{const k=keys[m.category];yes=!!k&&(i===j||!!norm(team[i][k],k)&&norm(team[i][k],k)===norm(team[j][k],k));}if(yes)a[j*ids.length+index.get(f.fruitId)]=v;}return a}
const merge=(a,b)=>a.map((v,i)=>Math.max(v,b[i])),totals=a=>targets.map((_,i)=>a.slice(i*ids.length,(i+1)*ids.length).reduce((x,y)=>x+y,0)+extras[i]),reaches=a=>totals(a).every((v,i)=>v>=targets[i]),below=a=>totals(a).every((v,i)=>v<upper[i]),meets=a=>reaches(a)&&below(a);
let steps=0,pruned=0,best=null,limited=false;const seed=optimize(team,master,targets,extras,{upperBounds});if(seed.status==='ok'&&seed.score[2]<=maxEL&&team.every(x=>x.fixed||x.fruits.filter(Boolean).length<=searchCapacity(x,greatHero))){best=seed;if(seed.changes.length===0&&seed.score.slice(0,3).every(v=>v===0))return {...seed,steps:0,pruned:0}}const deadline=Date.now()+Math.max(50,timeLimit),caps=[4];
for(const cap of caps){
const groups=team.map((x,i)=>{const original=Array.from({length:x.fixed?(x.fruits?.length||0):searchCapacity(x,greatHero)},(_,j)=>x.fruits?.[j]||null),fixed=original.map(f=>x.fixed?f:f&&((preserveOther&&!attack(f))||f.fruitId==='lonely_atk')?f:null),slots=x.fixed?[]:original.map((_,j)=>j).filter(j=>!fixed[j]),room=Math.max(0,Math.min(slots.length,cap-fixed.filter(Boolean).length)),opts=[];
for(const id of (x.fixed?[]:ids)){if(id==='lonely_atk'&&(!lonely||existingLonely))continue;for(const grade of [...new Set(['L','EL',...(special?['特級','M']:[]),...original.filter(f=>f?.fruitId===id).map(f=>f.grade)])]){const f={fruitId:id,grade},vec=contribution(i,f);/* Keep existing attack fruits even outside the requested target. */if(original.some(old=>old?.fruitId===id&&old.grade===grade)||vec.some((v,k)=>v>0&&targets[Math.floor(k/ids.length)]>extras[Math.floor(k/ids.length)]))opts.push({f,vec});}}
const fixedVec=fixed.reduce((a,f)=>merge(a,contribution(i,f)),new Float64Array(width)),rows=[];
function add(chosen,vec){const fs=fixed.slice(),remaining=chosen.map(o=>o.f);for(const j of slots){const k=remaining.findIndex(f=>f.fruitId===original[j]?.fruitId);if(k>=0)fs[j]=remaining.splice(k,1)[0];}/* OFF permits replacement, not unnecessary deletion. */for(const j of slots.slice().sort((a,b)=>Number(!!original[a])-Number(!!original[b])||Number(!!original[a]&&!attack(original[a]))-Number(!!original[b]&&!attack(original[b]))))if(!fs[j]&&remaining.length)fs[j]=remaining.shift();for(const j of slots)if(!fs[j]&&original[j]&&!attack(original[j]))fs[j]=original[j];const all=fs.filter(attack),changes=slots.filter(j=>original[j]?.fruitId!==fs[j]?.fruitId||original[j]?.grade!==fs[j]?.grade).map(j=>({i,slot:j,from:original[j],to:fs[j]}));const n=all.filter(f=>f.fruitId==='lonely_atk').length-fixed.filter(f=>f?.fruitId==='lonely_atk').length;const score=x.fixed?Array(11).fill(0):scoreLayout([x],[{...x,fruits:fs}]);if(score[2]>maxEL)return;rows.push({fs,vec,score,changes,n});}
function build(start,chosen,vec){if(Date.now()>=deadline){limited=true;return;}add(chosen,vec);if(chosen.length>=room)return;for(let j=start;j<opts.length;j++){const o=opts[j];if(chosen.some(c=>c.f.fruitId===o.f.fruitId))continue;build(j+1,[...chosen,o],merge(vec,o.vec));if(limited)return;}}
build(0,[],fixedVec);const unique=new Map();for(const row of rows){const key=row.vec.join(',')+'|'+row.n;const old=unique.get(key);if(!old||compareAppearance(row.score,old.score)<0)unique.set(key,row)}return [...unique.values()];});if(limited)break;
const ceilings=groups.map(rows=>rows.reduce((a,b)=>merge(a,b.vec),new Float64Array(width))),suffix=Array(5);suffix[4]=new Float64Array(width);for(let i=3;i>=0;i--)suffix[i]=merge(ceilings[i],suffix[i+1]);
const zero=new Float64Array(width),zeroScore=Array(11).fill(0);if(!reaches(suffix[0])){pruned++;continue;}
function visit(k,vec,score,chosen,used){if(++steps>limit||Date.now()>=deadline){limited=true;return;}if(!below(vec)||!reaches(merge(vec,suffix[k]))){pruned++;return;}if(best&&compareAppearance(score.slice(0,5),best.score.slice(0,5))>0){pruned++;return;}if(k===4){if(!meets(vec))return;const draft=team.map((x,i)=>({...x,fruits:chosen[i].fs}));const values=calculate(draft,master);if(values.some((v,i)=>v.warnings.length||(v.total+extras[i]<targets[i]||v.total+extras[i]>=upper[i])))return;const changes=chosen.flatMap(x=>x.changes);if(!best||compareAppearance(score,best.score)<0)best={status:'ok',values,changes,score,cap,layout:draft.map(x=>x.fruits.map(f=>f?{...f}:null))};return;}
const before=totals(vec);const candidates=groups[k];const rows=candidates.filter(row=>!best||compareAppearance(score.slice(0,5).map((v,i)=>v+row.score[i]),best.score.slice(0,5))<=0).map(row=>{const next=merge(vec,row.vec),after=totals(next),gain=after.reduce((n,v,i)=>n+Math.min(Math.max(0,targets[i]-before[i]),Math.max(0,v-before[i])),0);return {row,next,gain};}).filter(x=>below(x.next)&&reaches(merge(x.next,suffix[k+1]))).sort((a,b)=>{const ag=a.gain/Math.max(1,a.row.score[3]),bg=b.gain/Math.max(1,b.row.score[3]);if(special){const am=meets(a.next),bm=meets(b.next);if(am!==bm)return bm-am;}return (a.row.score[2]===0?0:1)-(b.row.score[2]===0?0:1)||compareAppearance(a.row.score.slice(0,3),b.row.score.slice(0,3))||bg-ag||b.gain-a.gain||compareAppearance(a.row.score,b.row.score)});
for(const {row,next} of rows){if(Date.now()>=deadline){limited=true;return;}if(used+row.n+existingLonely>1&&row.n)continue;const sum=score.map((v,i)=>v+row.score[i]);if(sum[2]>maxEL)continue;if(best&&compareAppearance(sum.slice(0,5),best.score.slice(0,5))>0){pruned++;continue;}if(!below(next)||!reaches(merge(next,suffix[k+1]))){pruned++;continue;}visit(k+1,next,sum,[...chosen,row],used+row.n);if(limited)return;}}
visit(0,zero,zeroScore,[],0);if(best||limited)break;}
return best?{...best,limited,steps,pruned}:{status:limited?'limit':'impossible',steps,pruned};}

/* Exact single-target maximum: one contributing copy per fruit type, finite
   capacity/cost DP. Existing noncontributing fruits are restored if compatible.
   Primary maximum is exact; ties are ranked among retained DP representatives. */
function maximize(team,master,extras,{player=0,preserveOther=true,single=false,lonely=false,greatHero=false,maxEL=16,onlyL=false}={}){
 if(!Number.isInteger(player)||player<0||player>3||extras.length!==4||extras.some(v=>!Number.isFinite(v)||v<0))throw Error('最大加撃の条件が不正です');
 const base=calculate(team,master);
 if(base.some(x=>x.warnings.length)||team.some(x=>!norm(x.race,'race')||!norm(x.shot,'shot')||!norm(x.battleType,'battleType')))return {status:'unknown'};
 const metas=new Map(master.fruits.map(m=>[m.id,m])),ids=master.fruits.filter(m=>/^(same|war|shoot)_(atk|hp_atk|atk_spd)$/.test(m.id)||m.id==='lonely_atk').map(m=>m.id),attack=f=>!!f&&ids.includes(f.fruitId),keys={same:'race',war:'battleType',shoot:'shot'};
 const applies=(i,id)=>id==='lonely_atk'?i===player&&!team.some((x,k)=>k!==player&&norm(x.race,'race')===norm(team[player].race,'race')):norm(team[i][keys[metas.get(id).category]],keys[metas.get(id).category])===norm(team[player][keys[metas.get(id).category]],keys[metas.get(id).category]);
 const value=f=>metas.get(f.fruitId)?.effects?.[f.grade]?.atk||0;
 const newEL=(i,f)=>Number(!team[i].fixed&&f?.grade==='EL'&&!(team[i].originalFruits||team[i].fruits||[]).some(x=>x?.fruitId===f.fruitId&&x.grade==='EL'));
 const old=team.map(x=>Array.from({length:Math.max(x.capacity||0,x.fruits?.length||0)},(_,j)=>x.fruits?.[j]||null)),budgetMax=16,radix=17,powers=[1,5,25,125];
 const scenarios=[{lonely:false,fourth:false},{lonely:true,fourth:false},{lonely:false,fourth:true},{lonely:true,fourth:true}];
 function solve(s,onlyL=false){
  const cap=team.map((x,i)=>x.fixed?old[i].length:searchCapacity(x,s.fourth));
  if(team.some((x,i)=>old[i].filter(Boolean).length>formMax(x)&&!x.fixed))throw Error('実の枠数が不正です');
  const locked=old.map((fs,i)=>Array.from({length:cap[i]},(_,j)=>team[i].fixed?fs[j]||null:preserveOther&&fs[j]&&!attack(fs[j])?fs[j]:null));
  if(old.some((fs,i)=>!team[i].fixed&&preserveOther&&fs.slice(cap[i]).some(f=>f&&!attack(f))))return Array(budgetMax+1).fill(null);
  const room=cap.map((n,i)=>n-locked[i].filter(Boolean).length);
  const requiredCost=locked.reduce((n,fs,i)=>n+fs.reduce((sum,f)=>sum+newEL(i,f),0),0);
  const fixedValues=ids.map(id=>Math.max(0,...locked.flatMap((fs,i)=>applies(i,id)?fs.filter(f=>f?.fruitId===id).map(value):[])));
  if(onlyL&&locked.some((fs,i)=>fs.some(f=>attack(f)&&applies(i,f.fruitId)&&f.grade==='EL')))return Array(budgetMax+1).fill(null);
  const baseValue=fixedValues.reduce((a,b)=>a+b,0);
  let dp=new Map([[requiredCost,{gain:0,kept:0,lonely:0,owners:0,prev:null}]]);
  for(let k=0;k<ids.length;k++){
   const id=ids[k],m=metas.get(id),options=[];
   for(let i=0;i<4;i++){
    if(team[i].fixed||!room[i]||!applies(i,id))continue;
    const existing=old[i].some(f=>f?.fruitId===id);
    if(id==='lonely_atk'&&!s.lonely&&!existing)continue;
    for(const grade of ['L',...(onlyL?[]:['EL'])]){
     const fruit={fruitId:id,grade},v=value(fruit),gain=v-fixedValues[k];
     if(gain<=0)continue;
     options.push({i,fruit,gain,cost:newEL(i,fruit),keep:old[i].some(f=>f?.fruitId===id&&f.grade===grade)?2:existing?1:0,lonely:Number(id==='lonely_atk'&&!existing)});
    }
   }
   const next=new Map(dp);
   for(const [key,prev] of dp)for(const op of options){
    const count=Math.floor(key/radix/powers[op.i])%5,cost=key%radix;
    if(count>=room[op.i]||cost+op.cost>budgetMax)continue;
    const nk=key+powers[op.i]*radix+op.cost,gain=prev.gain+op.gain,kept=prev.kept+op.keep,lonely=prev.lonely+op.lonely,owners=prev.owners|(op.cost?1<<op.i:0),prior=next.get(nk);
    const better=!prior||gain>prior.gain||gain===prior.gain&&(lonely<prior.lonely||lonely===prior.lonely&&kept>prior.kept);
    if(better)next.set(nk,{gain,kept,lonely,owners,prev,op});
   }
   dp=next;
  }
  const exact=Array(budgetMax+1).fill(null);
  // Materialize only best-value states per exact budget, with a small stable
  // tie preference from the existing scoring policy.
  const peaks=Array(budgetMax+1).fill(-1);
  for(const [key,node] of dp){const cost=key%radix;peaks[cost]=Math.max(peaks[cost],node.gain)}
  for(const [key,node] of dp){
   const cost=key%radix;if(node.gain!==peaks[cost])continue;
   const selected=Array.from({length:4},()=>[]),targetValues=fixedValues.slice();
   for(let n=node;n?.op;n=n.prev){selected[n.op.i].push(n.op.fruit);targetValues[ids.indexOf(n.op.fruit.fruitId)]=value(n.op.fruit)}
   let spent=cost;
   const layout=locked.map((fs,i)=>{
    if(team[i].fixed)return fs.slice();
    const out=fs.slice(),pending=selected[i].slice();
    for(let j=0;j<out.length;j++)if(!out[j]){const n=pending.findIndex(f=>f.fruitId===old[i][j]?.fruitId);if(n>=0)out[j]=pending.splice(n,1)[0]}
    const free=out.map((f,j)=>j).filter(j=>!out[j]).sort((a,b)=>Number(!!old[i][a])-Number(!!old[i][b])||Number(!!old[i][a]&&!attack(old[i][a]))-Number(!!old[i][b]&&!attack(old[i][b])));
    for(const j of free)if(pending.length)out[j]=pending.shift();
    for(let j=0;j<out.length;j++){
     const f=old[i][j];if(out[j]||!f||out.some(g=>g?.fruitId===f.fruitId)||newEL(i,f))continue;
     if(attack(f)&&applies(i,f.fruitId)&&(onlyL&&f.grade==='EL'||value(f)>targetValues[ids.indexOf(f.fruitId)]))continue;
     out[j]=f;
    }
    // Keep unlocked capacity, but do not treat unused new slots as unlocks.
    while(out.length>old[i].length&&!out.at(-1))out.pop();
    return out;
   });
   const draft=team.map((x,i)=>({...x,fruits:layout[i]})),values=calculate(draft,master),score=scoreLayout(team,draft);
   if(values.some(x=>x.warnings.length)||values[player].total!==baseValue+node.gain||score[2]!==spent)continue;
   const result={status:'ok',maximum:values[player].total+extras[player],values,score,layout,changes:diffLayout(team,draft),limited:false};
   const prev=exact[cost];if(!prev||result.maximum>prev.maximum||result.maximum===prev.maximum&&compareAppearance(result.score,prev.score)<0)exact[cost]=result;
  }
  let best=null;return exact.map(r=>{if(r&&(!best||r.maximum>best.maximum||r.maximum===best.maximum&&compareAppearance(r.score,best.score)<0))best=r;return best});
 }
 if(single){const budget=Math.max(0,Math.min(budgetMax,Number.isInteger(maxEL)?maxEL:budgetMax));const result=solve({lonely:!!lonely,fourth:!!greatHero},!!onlyL)[budget];return result?{...result,player}:{status:'impossible',player};}
 const columns=scenarios.map(s=>({...s,results:solve(s),onlyL:solve(s,true)[budgetMax]}));
 return {status:'ok',player,columns,budgetMax};
}

root.NuvellTeamAttack=Object.freeze({searchMembers,searchCapacity,maximize,calculate,optimize,rearrange,appearance,compareAppearance,propose,scoreLayout,formMax,diffLayout});})(globalThis);