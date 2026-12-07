"""Build expanded search master without modifying the live preview catalog."""
import json,sys,re,unicodedata
from pathlib import Path
from collections import Counter
from sudachipy import dictionary,tokenizer
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
verified,out=map(Path,sys.argv[1:])
manifest=read(out/'manifest.json')
old={c['dexNo']:c for c in read(verified/'master.json')['characters']}
details={c['dexNo']:c for p in (out/'details').glob('*.json') for c in read(p)['characters']}
tok=dictionary.Dictionary().create()
def kana(s):
    return ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in unicodedata.normalize('NFKC',s)).replace('α','あるふぁ')
def reading(s):
    return kana(''.join(m.reading_form() if m.reading_form() and m.reading_form()!='*' else m.surface() for m in tok.tokenize(s,tokenizer.Tokenizer.SplitMode.C)))
rows=dict(old)
for c in manifest['additions']:
    n=c['dexNo']; d=details[n]; full=d['fullName']
    assert n not in rows and full==c['fullName']
    rows[n]={**{k:d[k] for k in ('dexNo','fullName','element','formation','race','shot','battleType','rarity')},'fullNameReading':reading(full),'fullNameReadingStatus':'automatic','displayName':c['displayName'],'displayNameReading':reading(c['displayName']),'displayNameStatus':c['displayNameStatus']}
for n,label in manifest['existingNameOverrides'].items():
    rows[int(n)]={**rows[int(n)],'displayName':label,'displayNameReading':reading(label)}
assert set(rows)==set(details)==set(manifest['activeDexNos'])|set(manifest['historicalDexNos'])
assert all(all(row.get(k) for k in ('fullName','fullNameReading','race','shot','battleType')) for row in rows.values())
assert all(all(rows[n][k]==v for k,v in c.items()) for n,c in old.items())
for n,c in rows.items():
    label=c.get('displayName') or ''
    clean=re.sub(r'[（(]通常[）)]','',label)
    if clean!=label:c.update(displayName=clean,displayNameReading=reading(clean))
write(out/'master.json',{'schema':1,'characters':[rows[n] for n in sorted(rows)]})
print(json.dumps({'searchRecords':len(rows),'active':len(manifest['activeDexNos']),'historical':len(manifest['historicalDexNos']),'nameStatus':dict(Counter(c['displayNameStatus'] for c in manifest['additions']))},ensure_ascii=False))
