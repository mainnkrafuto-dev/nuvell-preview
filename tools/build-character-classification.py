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
# Explicitly approved common-base branches and performance variants.
FAMILIES += [[3165,3166,3167],[5840,5841,5842,5843,5844],[6038,6039,6040],[2388,4481],[2627,2628,2629],[3168,3169,3170,3171,3172]]
ART += [[357,2930],[1065,2931],[2714,2715,2716]]
# Reviewed cursed/ released weapon and magic-card forms: distinct performance, same family.
REVIEWED_BRANCHES = [[6116,6117],[6220,6221],[6353,6354],[6499,6500],[6631,6632],[6721,6722],[6849,6850],[6956,6957],[7088,7089],[7224,7225]]
FAMILIES += REVIEWED_BRANCHES
# Explicit costume title on the same source and acquisition event.
ART += [[4119,4120]]
# Same-source alternate forms with matching named identity and documented event.
# Keep separate gameplay identities, never mark these as artwork.
COLLAB_FORM_PAIRS = [[2785,6833],[2829,8706],[2902,2903],[3553,3554],[4054,4055],[4061,5777],[4065,5782],[4280,4281],[4611,4612],[4991,4992],[5322,6107],[5405,5406],[5491,7534],[5640,5665],[6898,6907],[7360,7365],[7990,7998],[8519,8522],[8804,8805],[9120,9124]]
FAMILIES += COLLAB_FORM_PAIRS
# Remaining ten relationships explicitly approved by the user.
APPROVED_FINAL_BRANCHES = [[2079,2080],[2905,5199],[2963,4921],[3239,3240],[5722,5723],[6162,6174],[6522,6529],[6584,6600],[8906,8923]]
FAMILIES += APPROVED_FINAL_BRANCHES
ART += [[8410,8413]]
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
        if c.get('provenance',{}).get('type')=='user_confirmed_game_screenshot' and c.get('source_url') is None:continue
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
    # Match approved artwork labels only to unambiguous same-source originals.
    variant_rows=read(base/'variant-provisional.json')['characters']
    def norm_name(s):
        return re.sub(r'[\s・]', '', s.replace('（','(').replace('）',')'))
    master={c['dexNo']:c for c in read(candidate/'master.json')['characters']}
    variant_ids={v['dexNo'] for v in variant_rows}|set(LABELS)
    for v in variant_rows:
        n=v['dexNo']
        if n not in details or n in (9106,2967):continue
        label=LABELS.get(n,v['displayName'])
        if not re.search(r'[（(](?:MV|MCG|SWC|新春|クリスマス|ハロウィン|フラパ|バレンタイン|夏|イースター|ストア|描き下ろし|サッカー|セーラームーン)[）)]$',label):continue
        stem=norm_name(re.sub(r'[（(][^）)]+[）)]$','',label))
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
    for n,c in master.items():
        label=labels.get(n,c.get('displayName') or '')
        if re.search(r'[（(]通常[）)]',label):labels[n]=re.sub(r'[（(]通常[）)]','',label)
    assert not any(re.search(r'[（(]通常[）)]',v) for v in labels.values())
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
    for a,b in REVIEWED_BRANCHES+COLLAB_FORM_PAIRS+APPROVED_FINAL_BRANCHES:
        assert family.root(a)==family.root(b) and art.root(a)!=art.root(b)
    assert art.root(4119)==art.root(4120)
    assert art.root(8410)==art.root(8413)
    for g in [[3165,3166,3167],[5840,5841,5842,5843,5844],[6038,6039,6040],[2388,4481],[2627,2628,2629],[3168,3169,3170,3171,3172]]:
        assert len({family.root(n) for n in g})==1
        assert len({art.root(n) for n in g})==len(g)
    for g in [[357,2930],[1065,2931],[2714,2715,2716]]:
        assert len({family.root(n) for n in g})==len({art.root(n) for n in g})==1
    return {'schema':1,'characters':rows,'review':review,'counts':{'records':len(rows),'families':len({r['familyId'] for r in rows}),'artworkGroups':sum(v>1 for v in Counter(r['artworkId'] for r in rows).values()),'reviewPairs':len(review)}}
if __name__=='__main__':
    candidate,base,out=map(Path,sys.argv[1:])
    result=build(candidate,base);write(out,result);print(result['counts'])
    details={c['dexNo']:c for p in sorted((candidate/'details').glob('*.json')) for c in read(p)['characters']}
    for r in result['review']:
        r['members']=[{k:details[n].get(k) for k in ('dexNo','fullName','formation','rarity','element','race','shot','battleType','pageMetadata','source_url')} for n in r['dexNos']]
        print('CLASSIFICATION_REVIEW '+json.dumps(r,ensure_ascii=False))
    write(out,result)