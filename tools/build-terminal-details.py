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
keys={'アビリティ':'base','ゲージショット':'gauge','コネクトスキル':'connect','ショットスキル':'shot','アシストスキル':'assist'}
def detail(row):
    n=row['dexNo']
    c=read(full/'characters'/f'{n//100:04d}'/f'{n}.json')
    assert c['dexNo']==n and c['name']==row['fullName']
    # Older collected records may lack derived metadata. Derive only from explicit source rows.
    stats=c['stats']
    for level,values in stats.items():
        assert set(values)=={'hp','attack','speed'},(n,level)
        assert all(Decimal(str(v)).is_finite() and Decimal(str(v))>=0 for v in values.values()),(n,level)
    c.setdefault('statAvailability',{})
    for level in ('Lv極','Lv120','タス最大値'):
        if level in stats:c['statAvailability'].setdefault(level,'present')
        elif level=='タス最大値':c['statAvailability'].setdefault(level,'required_missing' if 'missing stat: タス最大値' in c.get('issues',[]) else 'not_listed')
        else:c['statAvailability'].setdefault(level,'not_listed')
    c.setdefault('statsWithTasu',{})
    c.setdefault('pageMetadata',{})
    fix=row.get('correction') or {}
    issues=list(c.get('issues') or [])
    if fix.get('removeIssue'):
        assert fix['removeIssue'] in issues
        if 'tasu' in fix:
            assert all(Decimal(c['stats']['Lv極'][k])==Decimal(v) for k,v in fix['expectedLvMax'].items())
            c['stats']['タス最大値']=fix['tasu']
            c['statAvailability']['タス最大値']='confirmed_zero'
            c['statsWithTasu']={level:{k:format(Decimal(v)+Decimal(fix['tasu'][k]),'f') for k,v in values.items()} for level,values in c['stats'].items() if level in ('Lv極','Lv120')}
        if 'baseAbilities' in fix:
            assert fix['baseAbilities']==[] and not c['abilityRows'].get('アビリティ')
            c['abilityRows']['アビリティ']=[]
        if 'ssDescription' in fix:
            assert not c['abilityRows'].get('ストライクショット')
            turns=str(fix['ssTurns'])+'ターン'
            c['abilityRows']['ストライクショット']=[{'label':'ストライクショット','text':fix['ssDescription']+' '+turns,'abilities':[],'subtexts':[turns],'lines':[]}]
        issues.remove(fix['removeIssue'])
    assert not issues,(n,issues)
    if 'タス最大値' in stats:
        for level in ('Lv極','Lv120'):
            if level not in stats:continue
            values={k:format(Decimal(str(v))+Decimal(str(stats['タス最大値'][k])),'f') for k,v in stats[level].items()}
            if level in c['statsWithTasu']:
                assert all(Decimal(str(c['statsWithTasu'][level][k]))==Decimal(v) for k,v in values.items()),(n,level)
            else:c['statsWithTasu'][level]=values
    else:
        assert not c['statsWithTasu'],n
    rarity=int(str(c['rarity']).replace('★','').replace('☆',''))
    assert 1<=rarity<=6
    abilities={v:[a for x in c['abilityRows'].get(k,[]) for a in x.get('abilities',[])] for k,v in keys.items()}
    return {'dexNo':n,'fullName':c['name'],**{k:c[k] for k in ('element','formation','race','shot','battleType','stats','statsWithTasu','statAvailability','abilityRows','pageMetadata','source_url','image_source')},'rarity':rarity,'abilities':abilities,'provenance':{'observedAt':c.get('observedAt'),'correction':fix or None}}
for row in rows:
    n=row['dexNo']
    assert n not in details
    details[n]=detail(row)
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
