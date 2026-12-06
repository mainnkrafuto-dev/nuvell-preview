"""Derive independent family, artwork and acquisition classifications.
No network, no ownership changes, no name-only merging.
"""
import json,sys,re
from pathlib import Path
from collections import defaultdict,Counter
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def write(p,v):p.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
FAMILIES=[[4745,4746],[7481,7482,8886],[8681,8682,9579],[9304,9305,9306,7055],[9361,7891],[7860,7861,7862,7863,7864],[5815,5816,5817,5818],[5623,5624,5625,5626],[3357,3358],[397,398],[406,407]]
ART=[[9304,9305,9306],[7860,7862,7864],[7861,7863],[5815,5817],[5816,5818],[5623,5625],[5624,5626],[9361,7891],[5331,5332],[5908,7119],[9037,9038]]
LABELS={3740:'蓬莱（セーラームーン）',3744:'黄泉（セーラームーン）',3742:'光ムラサメ（セーラームーン）',8559:'オオクチノマカミ（フラパ）',6901:'織田信長X（バレンタイン）',6903:'織田信長（バレンタイン）',9106:'えびす（12.5周年）'}
class Groups:
    def __init__(self,ids):self.parent={n:n for n in ids}
    def root(self,n):
        while self.parent[n]!=n:
            self.parent[n]=self.parent[self.parent[n]];n=self.parent[n]
        return n
    def join(self,a,b):
        a,b=self.root(a),self.root(b)
        self.parent[max(a,b)]=min(a,b)
def build(candidate,base):
    m=read(candidate/'manifest.json')
    ids=set(m['activeDexNos']+m['historicalDexNos'])
    details={c['dexNo']:c for p in sorted((candidate/'details').glob('*.json')) for c in read(p)['characters']}
    assert set(details)==ids
    family,art=Groups(ids),Groups(ids)
    distinct={tuple(sorted(x)) for x in m['identityConstraints']['distinct']}
    review=[]
    def join(a,b,why,artwork=False):
        if a not in ids or b not in ids:return
        x,y=family.root(a),family.root(b)
        if any({family.root(u),family.root(v)}=={x,y} for u,v in distinct):
            review.append({'dexNos':[a,b],'reason':'explicit independent identity conflict','evidence':why});return
        family.join(a,b)
        if artwork:art.join(a,b)
    for g in FAMILIES+m['identityConstraints']['sameCharacterDifferentPerformance']:
        for n in g[1:]:join(g[0],n,'confirmed family')
    for g in ART:
        for n in g[1:]:join(g[0],n,'confirmed artwork',True)
    for c in read(base/'branch-additions.json')['characters']:
        if c.get('classificationStatus') in ('matched','matched_alias','variant_matched','user_confirmed') and c.get('existingDexNo'):
            join(c['dexNo'],c['existingDexNo'],'reviewed branch')
    for a in m['additions']:
        n=a['dexNo']
        if a.get('artOf'):join(n,a['artOf'],'confirmed artwork',True)
        for old in a.get('successorOf',[]):join(n,old,'confirmed successor')
    groups=defaultdict(list)
    for n,c in details.items():
        url=c['source_url'].split('#')[0]
        if not re.fullmatch(r'https://game\.technophere\.com/monst/char/\d+/',url):raise ValueError('invalid source '+str(n))
        groups[url].append(n)
    # Same source establishes lineage only when progression is explicit
    # (evolution/ascension); do not infer same-stage artwork from a title.
    for url,ns in sorted(groups.items()):
        for i,a in enumerate(sorted(ns)):
            for b in sorted(ns)[i+1:]:
                if family.root(a)==family.root(b):continue
                fa,fb=details[a]['formation'],details[b]['formation']
                if {fa,fb}=={'進化','神化'}:join(a,b,'same source evolution/ascension')
                else:review.append({'dexNos':[a,b],'reason':'unclassified same-source relationship','source':url})
    # Approved existing variant labels establish artwork intent, but match only
    # an unambiguous original name on the same source page and same formation.
    variant_rows=read(base/'variant-provisional.json')['characters']
    def norm_name(s):
        return re.sub(r'[\s・]', '', s.replace('（','(').replace('）',')'))
    master={c['dexNo']:c for c in read(candidate/'master.json')['characters']}
    variant_ids={v['dexNo'] for v in variant_rows}|set(LABELS)
    for v in variant_rows:
        n=v['dexNo']
        if n not in details or n in (9106,2967):continue
        label=LABELS.get(n,v['displayName'])
        if not re.search(r'[（(](?:MV|MCG|SWC|新春|クリスマス|ハロウィン|フラパ|バレンタイン|夏|イースター|ストア|描き下ろし|サッカー|セーラームーン)[）)]        if n not in details:continue
        peers=groups[details[n]['source_url'].split('#')[0]]
        for b in peers:
            if b!=n and details[b]['formation']==details[n]['formation']:join(n,b,'user approved Sailor Moon artwork',True)
    for u,v in distinct:assert family.root(u)!=family.root(v)
    variants=read(base/'variant-provisional.json')['characters']
    labels={c['dexNo']:c['displayName'].replace('(','（').replace(')','）') for c in variants if c['dexNo'] in ids}
    labels.update({n:s for n,s in LABELS.items() if n in ids})
    oldacq={c['dexNo']:c['acquisition'] for c in read(base/'acquisition-provisional.json')['characters']}
    rows=[]
    for n,c in sorted(details.items()):
        raw=c.get('pageMetadata',{}).get('入手方法',[])
        rows.append({'dexNo':n,'familyId':family.root(n),'artworkId':art.root(n),'displayNameOverride':labels.get(n),'rarity':c['rarity'],'sourceAcquisition':raw,'actualAcquisition':'mission' if n==9106 else None,'legacyAcquisition':oldacq.get(n),'series':'limited' if n==9106 else None})
    review=[r for r in review if family.root(r['dexNos'][0])!=family.root(r['dexNos'][1])]
    assert len(rows)==len(ids)
    for n in (3740,3742,3744,9106):assert n in labels
    assert family.root(397)==family.root(398) and family.root(406)==family.root(407)
    assert art.root(397)!=art.root(398)
    assert family.root(3357)==family.root(3358)
    assert family.root(5843)!=family.root(9469)
    return {'schema':1,'characters':rows,'review':review,'counts':{'records':len(rows),'families':len({r['familyId'] for r in rows}),'artworkGroups':sum(v>1 for v in Counter(r['artworkId'] for r in rows).values()),'reviewPairs':len(review)}}
if __name__=='__main__':
    candidate,base,out=map(Path,sys.argv[1:])
    result=build(candidate,base);write(out,result);print(result['counts'])
    for r in result['review']:print('CLASSIFICATION_REVIEW '+json.dumps(r,ensure_ascii=False))
,label):continue
        stem=norm_name(re.sub(r'[（(][^）)]+[）)]        if n not in details:continue
        peers=groups[details[n]['source_url'].split('#')[0]]
        for b in peers:
            if b!=n and details[b]['formation']==details[n]['formation']:join(n,b,'user approved Sailor Moon artwork',True)
    for u,v in distinct:assert family.root(u)!=family.root(v)
    variants=read(base/'variant-provisional.json')['characters']
    labels={c['dexNo']:c['displayName'].replace('(','（').replace(')','）') for c in variants if c['dexNo'] in ids}
    labels.update({n:s for n,s in LABELS.items() if n in ids})
    oldacq={c['dexNo']:c['acquisition'] for c in read(base/'acquisition-provisional.json')['characters']}
    rows=[]
    for n,c in sorted(details.items()):
        raw=c.get('pageMetadata',{}).get('入手方法',[])
        rows.append({'dexNo':n,'familyId':family.root(n),'artworkId':art.root(n),'displayNameOverride':labels.get(n),'rarity':c['rarity'],'sourceAcquisition':raw,'actualAcquisition':'mission' if n==9106 else None,'legacyAcquisition':oldacq.get(n),'series':'limited' if n==9106 else None})
    review=[r for r in review if family.root(r['dexNos'][0])!=family.root(r['dexNos'][1])]
    assert len(rows)==len(ids)
    for n in (3740,3742,3744,9106):assert n in labels
    assert family.root(397)==family.root(398) and family.root(406)==family.root(407)
    assert art.root(397)!=art.root(398)
    assert family.root(3357)==family.root(3358)
    assert family.root(5843)!=family.root(9469)
    return {'schema':1,'characters':rows,'review':review,'counts':{'records':len(rows),'families':len({r['familyId'] for r in rows}),'artworkGroups':sum(v>1 for v in Counter(r['artworkId'] for r in rows).values()),'reviewPairs':len(review)}}
if __name__=='__main__':
    candidate,base,out=map(Path,sys.argv[1:])
    result=build(candidate,base);write(out,result);print(result['counts'])
,'',label))
        if stem.startswith('ドット'):stem=stem[3:]
        if stem.endswith('SP'):stem=stem[:-2]
        c=details[n]
        peers=[]
        for b in groups[c['source_url'].split('#')[0]]:
            if b==n or b in variant_ids or details[b]['formation']!=c['formation']:continue
            name=master[b].get('displayName') or master[b].get('name') or ''
            if norm_name(name).removesuffix('(通常)')==stem:peers.append(b)
        if len(peers)==1:join(n,peers[0],'approved variant label and verified source',True)
    for n in (3740,3742,3744):
        if n not in details:continue
        peers=groups[details[n]['source_url'].split('#')[0]]
        for b in peers:
            if b!=n and details[b]['formation']==details[n]['formation']:join(n,b,'user approved Sailor Moon artwork',True)
    for u,v in distinct:assert family.root(u)!=family.root(v)
    variants=read(base/'variant-provisional.json')['characters']
    labels={c['dexNo']:c['displayName'].replace('(','（').replace(')','）') for c in variants if c['dexNo'] in ids}
    labels.update({n:s for n,s in LABELS.items() if n in ids})
    oldacq={c['dexNo']:c['acquisition'] for c in read(base/'acquisition-provisional.json')['characters']}
    rows=[]
    for n,c in sorted(details.items()):
        raw=c.get('pageMetadata',{}).get('入手方法',[])
        rows.append({'dexNo':n,'familyId':family.root(n),'artworkId':art.root(n),'displayNameOverride':labels.get(n),'rarity':c['rarity'],'sourceAcquisition':raw,'actualAcquisition':'mission' if n==9106 else None,'legacyAcquisition':oldacq.get(n),'series':'limited' if n==9106 else None})
    review=[r for r in review if family.root(r['dexNos'][0])!=family.root(r['dexNos'][1])]
    assert len(rows)==len(ids)
    for n in (3740,3742,3744,9106):assert n in labels
    assert family.root(397)==family.root(398) and family.root(406)==family.root(407)
    assert art.root(397)!=art.root(398)
    assert family.root(3357)==family.root(3358)
    assert family.root(5843)!=family.root(9469)
    return {'schema':1,'characters':rows,'review':review,'counts':{'records':len(rows),'families':len({r['familyId'] for r in rows}),'artworkGroups':sum(v>1 for v in Counter(r['artworkId'] for r in rows).values()),'reviewPairs':len(review)}}
if __name__=='__main__':
    candidate,base,out=map(Path,sys.argv[1:])
    result=build(candidate,base);write(out,result);print(result['counts'])
