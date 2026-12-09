"""Shared validated conversion of collected character details."""
import json
from decimal import Decimal

def read(p):return json.loads(p.read_text(encoding='utf-8'))
keys={'アビリティ':'base','ゲージショット':'gauge','コネクトスキル':'connect','ショットスキル':'shot','アシストスキル':'assist'}
def detail(row, full, partial=False):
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
        else:c['statAvailability'].setdefault(level,'required_missing' if 'missing stat: '+level in c.get('issues',[]) else 'not_listed')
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
    if not partial:assert not issues,(n,issues)
    else:assert 'missing identity field' not in issues,(n,issues)
    if 'タス最大値' in stats:
        for level in ('Lv極','Lv120'):
            if level not in stats:continue
            values={k:format(Decimal(str(v))+Decimal(str(stats['タス最大値'][k])),'f') for k,v in stats[level].items()}
            if level in c['statsWithTasu']:
                assert all(Decimal(str(c['statsWithTasu'][level][k]))==Decimal(v) for k,v in values.items()),(n,level)
            else:c['statsWithTasu'][level]=values
    else:
        assert not c['statsWithTasu'],n
    rarity=None if partial and c.get('rarity') in (None,'','不明') else int(str(c['rarity']).replace('★','').replace('☆',''))
    assert (rarity is None and partial) or 1<=rarity<=6
    abilities={v:[a for x in c['abilityRows'].get(k,[]) for a in x.get('abilities',[])] for k,v in keys.items()}
    return {**({'listingOnly':True} if partial and c.get('listingOnly') else {}),**({'missingFields':issues} if partial and issues else {}),'dexNo':n,'fullName':c['name'],**{k:c[k] for k in ('element','formation','race','shot','battleType','stats','statsWithTasu','statAvailability','abilityRows','pageMetadata','source_url','image_source')},'rarity':rarity,'abilities':abilities,'provenance':{'observedAt':c.get('observedAt'),'correction':fix or None}}
