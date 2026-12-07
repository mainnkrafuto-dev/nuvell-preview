"""Prepare reviewable display names; never infer artwork labels or identity from name alone."""
import json,sys,re,unicodedata
from pathlib import Path
from collections import Counter
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
base,plan,out=map(Path,sys.argv[1:])
old={c['dexNo']:c for f in ('rebuilt-listing.json','branch-additions.json') for c in read(base/f)['characters']}
p=read(plan)
if p['review'] or any(c['review'] for c in p['candidates']):raise ValueError('Unresolved detail issues')
labels={9037:'桜',9038:'桜（描き下ろし）',7689:'ナイチンゲール',6989:'ワルプルギス',3463:'シュリンガーラ',5265:'ディヴィジョン',5391:'イグノー',5605:'アンフェア',5908:'カウシーディヤ',6744:'ハービセル',5331:'アテナ',9591:'オーディン'}
labels.update({3357:'高杉晋助',5843:'エミリア＆スバル',9407:'音ノ木坂2年',9410:'音ノ木坂1年',9417:'音ノ木坂3年'})
reviewed_labels={int(k):v for k,v in read(Path(__file__).with_name('terminal-name-labels.json')).items()}
labels.update(reviewed_labels)
labels={n:re.sub(r'[（(]通常[）)]','',s) for n,s in labels.items()}
def norm(s):
    return re.sub(r'[\s・]', '', unicodedata.normalize('NFKC',s))
rows=[];review=[]
for c in p['candidates']:
    n=c['dexNo']
    peers=[old[x] for x in c['existingDexNos']]
    label=labels.get(n,c['fullName'])
    status='reviewed_title' if n in reviewed_labels else 'explicit' if n in labels else 'full_title_provisional'
    if n not in labels:
        # Reuse a single existing short name only when both the source-page relation
        # and an exact normalized suffix support the name, and stages differ.
        matching={x['name'] for x in peers if {x.get('formation'),c['formation']}=={'進化','神化'} and not re.search(r'[()（）]',x['name']) and len(norm(x['name']))>=3 and norm(c['fullName']).endswith(norm(x['name']))}
        if len(matching)==1:
            label=matching.pop()
            status='source_page_suffix'
    row={**c,'displayName':label,'displayNameStatus':status,'existingNames':[{'dexNo':x['dexNo'],'name':x['name'],'formation':x.get('formation')} for x in peers]}
    rows.append(row)
    if status=='full_title_provisional':review.append(row)
retire={str(o):c['dexNo'] for c in rows for o in c['successorOf']}
assert len(retire)==sum(len(c['successorOf']) for c in rows)
assert not (set(old)&{c['dexNo'] for c in rows})
result={'schema':1,'activeCount':len(old)+len(rows)-len(retire),'historicalCount':len(retire),'retiredTo':retire,'existingNameOverrides':{'9038':labels[9038]},'additions':rows,'nameReview':review,'identityConstraints':{'distinct':[[5843,9469]],'sameCharacterDifferentPerformance':[[3357,3358],[5331,5332]]}}
out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'activeCount':result['activeCount'],'historicalCount':len(retire),'nameStatus':dict(Counter(c['displayNameStatus'] for c in rows))},ensure_ascii=False))
for c in rows:
    print(c['dexNo'],c['displayName'],c['formation'],c['displayNameStatus'],'existing',[(x['dexNo'],x['name'],x['formation']) for x in c['existingNames']])
