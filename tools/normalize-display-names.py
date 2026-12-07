"""Normalize ordinary artwork labels and search readings in a validated candidate."""
import json,re,sys,unicodedata
from pathlib import Path
from sudachipy import dictionary,tokenizer
root=Path(sys.argv[1])
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def clean(s):return re.sub(r'[（(]通常[）)]','',s)
tok=dictionary.Dictionary().create()
def reading(s):
    x=''.join(t.reading_form() if t.reading_form() not in ('','*') else t.surface() for t in tok.tokenize(s,tokenizer.Tokenizer.SplitMode.C))
    return ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' else c for c in unicodedata.normalize('NFKC',x)).replace('α','あるふぁ')
m=read(root/'master.json');manifest=read(root/'manifest.json');changed=0
for c in m['characters']:
    old=c.get('displayName') or ''
    new=clean(old)
    if new!=old:c.update(displayName=new,displayNameReading=reading(new));changed+=1
for a in manifest['additions']:a['displayName']=clean(a['displayName'])
manifest['existingNameOverrides']={k:clean(v) for k,v in manifest['existingNameOverrides'].items()}
assert not any(re.search(r'[（(]通常[）)]',c.get('displayName') or '') for c in m['characters'])
write(root/'master.json',m);write(root/'manifest.json',manifest)
print('Normalized ordinary display labels:',changed)
