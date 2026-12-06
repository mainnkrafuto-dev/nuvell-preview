"""Generate isolated expanded detail shards, preserving historical dex records."""
import json,sys,copy
from pathlib import Path
from decimal import Decimal
from collections import Counter
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
base,full,names,verified,out=map(Path,sys.argv[1:])
manifest=read(names)
old={c['dexNo']:c for f in ('rebuilt-listing.json','branch-additions.json') for c in read(base/f)['characters']}
details={}
for p in (verified/'details').glob('*.json'):
    for c in read(p)['characters']:
        n=c['dexNo']
        if n in details:raise ValueError(f'duplicate {n}')
        details[n]=c
assert set(details)==set(old)
original=copy.deepcopy(details)
rows=manifest['additions']
from terminal_detail import detail

for row in rows:
    n=row['dexNo']
    assert n not in details
    details[n]=detail(row,full)
retired={int(n):v for n,v in manifest['retiredTo'].items()}
active=set(details)-set(retired)
assert len(active)==manifest['activeCount'] and len(details)==len(active)+manifest['historicalCount']
assert all(details[n]==c for n,c in original.items())
assert not set(retired)&active and set(retired.values())<=active
assert details[3357]['abilities']['base']==[] and details[3357]['abilities']['gauge']==['アンチ重力バリア','SSターン短縮']
assert details[5843]['abilityRows']['ストライクショット'][0]['subtexts']==['12ターン']
assert details[3357]['dexNo']!=3358 and 9469 in details
for n in (2079,3095,4611,8804):
    assert details[n]['stats']['タス最大値']=={'hp':'0','attack':'0','speed':'0'}
    assert details[n]['statsWithTasu']['Lv極']==details[n]['stats']['Lv極']
shards={}
for n,c in sorted(details.items()):shards.setdefault(n//100,[]).append(c)
for bucket,items in shards.items():write(out/'details'/f'{bucket:04d}.json',{'schema':1,'characters':items})
write(out/'manifest.json',{'schema':1,'activeDexNos':sorted(active),'historicalDexNos':sorted(retired),'retiredTo':manifest['retiredTo'],'additions':rows,'existingNameOverrides':manifest['existingNameOverrides'],'identityConstraints':manifest['identityConstraints']})
print(json.dumps({'active':len(active),'retainedHistorical':len(retired),'detailRecords':len(details),'shards':len(shards),'unchangedExisting':len(original),'appliedCorrections':6},ensure_ascii=False))
