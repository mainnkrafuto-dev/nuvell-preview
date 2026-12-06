"""Offline terminal-form planner; never edits ownership or source catalog."""
import json
import sys
from pathlib import Path
from collections import defaultdict,Counter
from urllib.parse import urldefrag

RANK={'進化前':0,'未進化':0,'獣神化前':0,'真獣神化前':0,'進化':1,'神化':1,'獣神化':2,'獣神化・改':3,'獣神化改':3,'真獣神化':4}
ART_PAIRS={9037:9038,7689:7690,6989:6990,3463:5596,5265:8556,5391:6382,5605:7850,5908:7119,6744:9285,5331:5332,9407:9408,9410:9411,9417:9418}
SUCCESSORS={5885:9591}
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def plan(base,full):
    corrections=read(Path(__file__).with_name('terminal-corrections.json'))['records']
    current={}
    for f in ('rebuilt-listing.json','branch-additions.json'):
        for c in read(base/f)['characters']:
            n=int(c['dexNo'])
            if n in current:raise ValueError(f'Duplicate current dex {n}')
            current[n]=c
    groups=defaultdict(list);byid={}
    for p in sorted((full/'characters').glob('*/*.json')):
        c=read(p);n=int(c['dexNo'])
        if n in byid:raise ValueError(f'Duplicate collected dex {n}')
        byid[n]=c;groups[urldefrag(c['source_url'])[0]].append(c)
    if not set(current)<=set(byid):raise ValueError('Missing current record')
    candidates=[];review=[];excluded=Counter()
    for url,forms in sorted(groups.items()):
        active=[c for c in forms if c['dexNo'] in current]
        if not active:continue
        highest=max(RANK.get(c['formation'],-1) for c in active)
        for c in forms:
            n=c['dexNo']
            if n in current:continue
            rank=RANK.get(c['formation'],-1)
            if rank<0:review.append({'dexNo':n,'reason':'unknown formation'});continue
            if rank==0 or rank<highest:
                excluded['earlier_stage']+=1;continue
            peers=[x['dexNo'] for x in active]
            reason=None
            issues=list(c.get('issues') or [])
            fix=corrections.get(str(n),{})
            if fix.get('removeIssue') in issues:
                if 'tasu' in fix:
                    from decimal import Decimal
                    actual=c.get('stats',{}).get('Lv極',{})
                    if not all(k in actual and Decimal(actual[k])==Decimal(v) for k,v in fix['expectedLvMax'].items()):
                        raise ValueError(f'Correction base mismatch {n}')
                issues.remove(fix['removeIssue'])
            if issues or not c.get('stats') or not c.get('race') or not c.get('shot') or not c.get('battleType'):reason='incomplete detail'
            kind='higher_stage' if rank>highest else 'same_stage'
            confirmed=ART_PAIRS.get(n)
            if confirmed is not None and confirmed not in peers:raise ValueError(f'Art relationship mismatch {n}')
            predecessors=[old for old,new in SUCCESSORS.items() if new==n]
            if any(old not in peers for old in predecessors):raise ValueError(f'Successor relationship mismatch {n}')
            if kind=='higher_stage' and not predecessors:reason=reason or 'unconfirmed successor'
            candidates.append({'dexNo':n,'fullName':c['name'],'formation':c['formation'],'sourcePage':url,'existingDexNos':peers,'kind':kind,'artOf':confirmed,'successorOf':predecessors,'review':reason,'acquisition':c.get('pageMetadata',{}).get('入手方法',[]),'correction':fix or None})
    return {'schema':1,'currentCount':len(current),'collectedCount':len(byid),'candidates':sorted(candidates,key=lambda c:c['dexNo']),'review':review,'excluded':dict(excluded)}
if __name__=='__main__':
    result=plan(Path(sys.argv[1]),Path(sys.argv[2]))
    Path(sys.argv[3]).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'current':result['currentCount'],'collected':result['collectedCount'],'candidates':len(result['candidates']),'kinds':dict(Counter(c['kind'] for c in result['candidates'])),'blocked':[(c['dexNo'],c['review']) for c in result['candidates'] if c['review']],'unknown':result['review'],'confirmedArt':sum(c['artOf'] is not None for c in result['candidates'])},ensure_ascii=False))
