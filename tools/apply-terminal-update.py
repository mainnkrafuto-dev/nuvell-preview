"""Apply conservative successor plan to a staged catalog; retain all old dex records."""
import json,sys,copy,re
from pathlib import Path
from collections import defaultdict
from terminal_detail import detail
from sudachipy import dictionary,tokenizer
import unicodedata
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def apply(candidate,full,plan,out):
    m=read(candidate/'manifest.json'); master=read(candidate/'master.json')
    rows={c['dexNo']:c for c in master['characters']}
    details={c['dexNo']:c for p in (candidate/'details').glob('*.json') for c in read(p)['characters']}
    active=set(m['activeDexNos']); historical=set(m['historicalDexNos'])
    assert not active&historical and set(rows)==set(details)==active|historical
    oldrows=copy.deepcopy(rows); olddetails=copy.deepcopy(details)
    oldactive=set(active); oldhistorical=set(historical)
    additions={a['dexNo']:a for a in m['additions']}
    retired={int(k):v for k,v in m['retiredTo'].items()}
    assert set(retired)==historical and set(retired.values())<=active
    tok=dictionary.Dictionary().create()
    def reading(s):
        s=''.join(x.reading_form() if x.reading_form() not in ('','*') else x.surface() for x in tok.tokenize(s,tokenizer.Tokenizer.SplitMode.C))
        return ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in unicodedata.normalize('NFKC',s)).replace('α','あるふぁ')
    for c in rows.values():
        label=c.get('displayName') or ''
        clean=re.sub(r'[（(]通常[）)]','',label)
        if clean!=label:c.update(displayName=clean,displayNameReading=reading(clean))
    oldrows=copy.deepcopy(rows)
    for a in additions.values():
        a['displayName']=re.sub(r'[（(]通常[）)]','',a['displayName'])
    for change in plan['replacements']+plan.get('additions',[]):
        old,n=change.get('from'),change['to']
        assert (old is None or old in active) and n not in rows
        c=read(full/'characters'/f'{n//100:04d}'/f'{n}.json')
        a={'dexNo':n,'fullName':c['name'],'formation':c['formation'],'sourcePage':change['sourcePage'],'existingDexNos':[old] if old is not None else [],'kind':'higher_stage' if old is not None else 'new_character','artOf':None,'successorOf':[old] if old is not None else [],'review':None,'acquisition':c.get('pageMetadata',{}).get('入手方法',[]),'correction':None,'displayName':re.sub(r'[（(]通常[）)]','',change['displayName']),'displayNameStatus':'automatic_successor' if old is not None else 'automatic_listing','existingNames':[{'dexNo':old,'name':change['displayName'],'formation':rows[old]['formation']}] if old is not None else []}
        d=detail(a,full,partial=True)
        details[n]=d
        rows[n]={**{k:d[k] for k in ('dexNo','fullName','element','formation','race','shot','battleType','rarity')},'fullNameReading':reading(d['fullName']),'fullNameReadingStatus':'automatic','displayName':a['displayName'],'displayNameReading':reading(a['displayName']),'displayNameStatus':a['displayNameStatus']}
        additions[n]=a
        active.add(n)
        if old is not None:
            active.remove(old);historical.add(old)
            retired={k:n if v==old else v for k,v in retired.items()}
            retired[old]=n
    refreshed=set()
    for n in plan.get('refresh',[]):
        if n not in details or not details[n].get('missingFields'):continue
        old=details[n]
        a=additions[n]
        raw=read(full/'characters'/f'{n//100:04d}'/f'{n}.json')
        if old.get('listingOnly') and raw['name']!=a['fullName']:
            norm=lambda v:re.sub(r'[\s・]','',unicodedata.normalize('NFKC',v))
            assert norm(raw['name']).endswith(norm(a['displayName'])),n
            a['fullName']=raw['name']
        newer=detail(a,full,partial=True)
        assert all(newer[k]==old[k] for k in ('dexNo','formation','element','source_url')),n
        assert old.get('listingOnly') or newer['fullName']==old['fullName'],n
        for key in ('race','shot','battleType','rarity'):
            if old.get(key) not in (None,'','不明'):assert newer.get(key) not in (None,'','不明'),(n,key)
        for key in ('stats','abilityRows','pageMetadata'):
            assert set(old.get(key,{}))<=set(newer.get(key,{})),(n,key)
        # Ignore timestamp-only retries to avoid republishing unchanged detail.
        if {k:v for k,v in newer.items() if k!='provenance'}=={k:v for k,v in old.items() if k!='provenance'}:newer=old
        details[n]=newer
        rows[n].update({k:newer[k] for k in ('race','shot','battleType','rarity')})
        if rows[n]['fullName']!=newer['fullName']:rows[n].update(fullName=newer['fullName'],fullNameReading=reading(newer['fullName']))
        a['acquisition']=newer.get('pageMetadata',{}).get('入手方法',[])
        refreshed.add(n)
    assert len(active)==len(oldactive)+len(plan.get('additions',[]))
    assert len(historical)==len(oldhistorical)+len(plan['replacements'])
    assert set(rows)==set(details)==active|historical
    assert all(rows[n]==v for n,v in oldrows.items() if n not in refreshed) and all(details[n]==v for n,v in olddetails.items() if n not in refreshed)
    assert set(retired)==historical and set(retired.values())<=active
    provisional={n for n,d in details.items() if d.get('missingFields')}
    if provisional:m['provisionalDexNos']=sorted(provisional)
    else:m.pop('provisionalDexNos',None)
    for n,row in rows.items():
        if n in provisional:row['provisional']=True
        else:row.pop('provisional',None)
    if 'localIcons' in m and set(m['localIcons'])!=active|historical:m.pop('localIcons')
    m.pop('missingIcons',None)
    m.update(activeDexNos=sorted(active),historicalDexNos=sorted(historical),retiredTo={str(k):v for k,v in sorted(retired.items())},additions=[additions[n] for n in sorted(additions)])
    shards=defaultdict(list)
    for n,c in sorted(details.items()):shards[n//100].append(c)
    for bucket,items in shards.items():write(out/'details'/f'{bucket:04d}.json',{'schema':1,'characters':items})
    write(out/'master.json',{'schema':1,'characters':[rows[n] for n in sorted(rows)]})
    write(out/'manifest.json',m)
    print(json.dumps({'applied':len(plan['replacements']),'review':len(plan['review']),'active':len(active),'historical':len(historical)}))
if __name__=='__main__':
    candidate,full,plan,out=map(Path,sys.argv[1:])
    apply(candidate,full,read(plan),out)
