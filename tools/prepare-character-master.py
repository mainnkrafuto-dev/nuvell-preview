"""Prepare a compact searchable master plus lazy detail shards from audited collector data."""
import json
import sys
import re
import unicodedata
from pathlib import Path
from collections import Counter
from sudachipy import dictionary, tokenizer

def read(p):
    return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def kana(s):
    return ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in unicodedata.normalize('NFKC',s)).replace('α','あるふぁ')
def main():
    src,base,out=map(Path,sys.argv[1:])
    data=read(src/'character-details.json')
    report=read(src/'integration-report.json')
    assert report['target']==report['matched']==len(data['characters'])==3987
    assert all(d['field']=='rarity' for d in report['differences'])
    readings=read(base/'readings.json')
    overrides=read(base/'reading-overrides.json')
    old={c['dexNo']:c for f in ('rebuilt-listing.json','branch-additions.json') for c in read(base/f)['characters']}
    tok=dictionary.Dictionary().create()
    def auto(text):
        return kana(''.join(m.reading_form() if m.reading_form() and m.reading_form()!='*' else m.surface() for m in tok.tokenize(text,tokenizer.Tokenizer.SplitMode.C)))
    master=[]
    shards={}
    review=[]
    for c in data['characters']:
        n=c['dexNo']; full=c['fullName']; short=old[n]['name']
        if full in overrides:
            reading=kana(overrides[full]); status='existing_override'
        elif full==short and readings.get(str(n)):
            reading=kana(readings[str(n)]);status='existing_reading'
        elif not re.search(r'[一-龯々㐀-䶿]',full):
            reading=kana(full);status='literal'
        else:
            suffix=readings.get(str(n)) if full.endswith(short) else None
            reading=auto(full[:-len(short)])+kana(suffix) if suffix and short else auto(full)
            status='automatic'
            review.append({'dexNo':n,'fullName':full,'reading':reading})
        assert full and reading and 1<=c['rarity']<=6,n
        master.append({**{k:c[k] for k in ('dexNo','fullName','element','formation','race','shot','battleType','rarity')},'fullNameReading':reading,'fullNameReadingStatus':status})
        shards.setdefault(n//100,[]).append(c)
    assert {c['dexNo'] for c in master}==set(old)
    assert len(master)==len(set(c['dexNo'] for c in master))
    write(out/'master.json',{'schema':1,'characters':master})
    for b,items in shards.items():write(out/'details'/f'{b:04d}.json',{'schema':1,'characters':items})
    write(out/'reading-review.json',review)
    write(out/'integration-report.json',report)
    print('Master count',len(master),'shards',len(shards),'reading statuses',dict(Counter(c['fullNameReadingStatus'] for c in master)))
    print('Master bytes',(out/'master.json').stat().st_size)
if __name__=='__main__':main()
