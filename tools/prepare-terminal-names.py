"""Prepare reviewable display names; never infer artwork labels or identity from name alone."""
import json,sys
from pathlib import Path
from collections import Counter
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
base,plan,out=map(Path,sys.argv[1:])
old={c['dexNo']:c for f in ('rebuilt-listing.json','branch-additions.json') for c in read(base/f)['characters']}
p=read(plan)
if p['review'] or any(c['review'] for c in p['candidates']):raise ValueError('Unresolved detail issues')
labels={9037:'桜（通常）',9038:'桜（描き下ろし）',7689:'ナイチンゲール（通常）',6989:'ワルプルギス（通常）',3463:'シュリンガーラ（通常）',5265:'ディヴィジョン（通常）',5391:'イグノー（通常）',5605:'アンフェア（通常）',5908:'カウシーディヤ（通常）',6744:'ハービセル（通常）',5331:'アテナ（通常）',9591:'オーディン'}
rows=[];review=[]
for c in p['candidates']:
    n=c['dexNo']
    peers=[old[x] for x in c['existingDexNos']]
    # Only explicit overrides are considered verified. Full title is a safe provisional name.
    label=labels.get(n,c['fullName'])
    row={**c,'displayName':label,'displayNameStatus':'explicit' if n in labels else 'full_title_provisional','existingNames':[{'dexNo':x['dexNo'],'name':x['name'],'formation':x.get('formation')} for x in peers]}
    rows.append(row)
    if n not in labels:review.append(row)
retire={str(o):c['dexNo'] for c in rows for o in c['successorOf']}
assert len(retire)==sum(len(c['successorOf']) for c in rows)
assert not (set(old)&{c['dexNo'] for c in rows})
result={'schema':1,'activeCount':len(old)+len(rows)-len(retire),'historicalCount':len(retire),'retiredTo':retire,'existingNameOverrides':{'9038':labels[9038]},'additions':rows,'nameReview':review,'identityConstraints':{'distinct':[[5843,9469]],'sameCharacterDifferentPerformance':[[3357,3358],[5331,5332]]}}
out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'activeCount':result['activeCount'],'historicalCount':len(retire),'nameStatus':dict(Counter(c['displayNameStatus'] for c in rows))},ensure_ascii=False))
for c in rows:
    print(c['dexNo'],c['displayName'],c['formation'],c['displayNameStatus'],'existing',[(x['dexNo'],x['name'],x['formation']) for x in c['existingNames']])
