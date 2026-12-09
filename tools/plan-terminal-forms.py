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

def incremental_plan(active, historical, collected, listing=None):
    """Plan safe higher-stage replacements from the *expanded* published catalog.

    Inputs are collected detail rows keyed by dex and display labels for active
    dex. This is a read-only plan, not a mutation of owned individuals.
    Missing, ambiguous or changed source identities fail closed.
    """
    from urllib.parse import urlsplit
    import re, unicodedata
    known=set(active)|set(historical)
    if set(active)&set(historical) or not known<=set(collected):
        raise ValueError('Incomplete or inconsistent source snapshot')
    def source(c):
        n=c['dexNo']; u=urlsplit(c['source_url'])
        if u.scheme!='https' or u.hostname!='game.technophere.com' or not re.fullmatch(r'/monst/char/\d+/',u.path) or u.query or u.fragment!=f'f{n}':
            raise ValueError(f'Invalid source identity {n}')
        return urldefrag(c['source_url'])[0]
    def norm(s):
        return re.sub(r'[\s・]', '', unicodedata.normalize('NFKC',s))
    groups=defaultdict(list)
    for n,c in collected.items():
        if n!=c['dexNo']:raise ValueError(f'Mismatched source dex {n}')
        groups[source(c)].append(c)
    replacements=[];review=[];additions=[]
    listing=listing or {}
    for url,forms in sorted(groups.items()):
        peers=[c for c in forms if c['dexNo'] in active]
        if not peers:
            # Only positively observed new listing identities, never bulk-promote
            # older unselected source forms or revive a historical source group.
            fresh=[c for c in forms if c['dexNo'] in listing and c['dexNo'] not in known]
            if not fresh:continue
            highest=max(RANK.get(c['formation'],-1) for c in forms)
            for c in fresh:
                n=c['dexNo']; l=listing[n]; label=l.get('name')
                required=('stats','race','shot','battleType','rarity','element','abilityRows','image_source')
                reason=None
                if any(x['dexNo'] in known for x in forms):reason='historical source requires review'
                elif RANK.get(c['formation'],-1)!=highest or highest<0:reason='not a terminal form'
                elif not c.get('name') or not c.get('element') or 'missing identity field' in c.get('issues',[]):reason='incomplete identity'
                elif l.get('source_url')!=c['source_url'] or l.get('element')!=c['element'] or l.get('formation')!=c['formation']:reason='listing identity mismatch'
                elif not isinstance(label,str) or not norm(label) or not norm(c['name']).endswith(norm(label)):reason='unverified display label'
                elif len([x for x in forms if RANK.get(x['formation'],-1)==highest])!=1:reason='new branch or artwork requires review'
                if reason:review.append({'dexNo':n,'sourcePage':url,'activeDexNos':[],'reason':reason})
                else:additions.append({'to':n,'sourcePage':url,'displayName':label,'formation':c['formation']})
            continue
        ranks=[RANK.get(c['formation'],-1) for c in peers]
        if min(ranks)<0:raise ValueError(f'Unknown active formation {url}')
        highest=max(ranks)
        fresh=[c for c in forms if c['dexNo'] not in known and (RANK.get(c['formation'],-1)>=highest or c['formation'] not in RANK)]
        if not fresh:continue
        for c in fresh:
            n=c['dexNo'];reason=None;rank=RANK.get(c['formation'],-1)
            if len(peers)!=1 or len(fresh)!=1:reason='branch or artwork ambiguity'
            elif rank<=highest:reason='not an unambiguous higher stage'
            else:
                old=peers[0]; old_n=old['dexNo'];label=active[old_n]
                acquisition=lambda row:row.get('pageMetadata',{}).get('入手方法',[])
                required=('stats','race','shot','battleType','rarity','element','abilityRows','image_source')
                if not c.get('race') or c.get('race')=='不明' or not c.get('element') or not c.get('name'):reason='incomplete identity'
                elif c['element']!=old.get('element') or c['race']!=old.get('race') or not acquisition(c) or acquisition(c)!=acquisition(old):reason='identity metadata differs'
                elif not isinstance(label,str) or re.search(r'[()（）]',label) or len(norm(label))<2 or not norm(c['name']).endswith(norm(label)) or not norm(old['name']).endswith(norm(label)):reason='display name or artwork requires review'
                else:
                    replacements.append({'from':old_n,'to':n,'sourcePage':url,'displayName':label,'previousFormation':old['formation'],'formation':c['formation']})
            if reason:review.append({'dexNo':n,'sourcePage':url,'activeDexNos':[x['dexNo'] for x in peers],'reason':reason})
    return {'schema':1,'replacements':replacements,'additions':additions,'review':review}

def incremental_selftest():
    # Synthetic data, no network or storage access. Exercise one safe upgrade
    # and every ambiguity gate before the existing baseline builder runs.
    def row(n,rank,name='試験オーディン',**changes):
        return {'dexNo':n,'source_url':f'https://game.technophere.com/monst/char/383/#f{n}','formation':rank,'name':name,'element':'水','race':'神','shot':'反射','battleType':'バランス','rarity':6,'stats':{'Lv極':{'hp':'1'}},'abilityRows':{'アビリティ':[]},'image_source':'icon.webp','pageMetadata':{'入手方法':['ガチャ（恒常）']},'issues':[],**changes}
    old=row(1,'獣神化・改');new=row(2,'真獣神化');active={1:'オーディン'}
    snapshot={1:old,2:new}
    before=json.dumps(snapshot,sort_keys=True,ensure_ascii=False)
    assert incremental_plan(active,[],snapshot)['replacements'][0]['to']==2
    assert json.dumps(snapshot,sort_keys=True,ensure_ascii=False)==before
    assert incremental_plan(active,[],{1:old,2:row(2,'真獣神化',issues=['missing stat: Lv120'])})['replacements'][0]['to']==2
    for altered in (row(2,'獣神化・改'),row(2,'真獣神化',name='別キャラ'),row(2,'真獣神化',race='魔王')):
        result=incremental_plan(active,[],{1:old,2:altered})
        assert not result['replacements'] and result['review']
    result=incremental_plan(active,[],{**snapshot,3:row(3,'真獣神化')})
    assert not result['replacements'] and len(result['review'])==2
    result=incremental_plan({1:'オーディン',3:'別イラスト'},[],{**snapshot,3:row(3,'獣神化・改')})
    assert not result['replacements'] and result['review']
    assert not incremental_plan({1:'オーディン（通常）'},[],snapshot)['replacements']
    assert not incremental_plan({2:'オーディン'},[1],snapshot)['replacements']
    try:incremental_plan(active,[],{2:new})
    except ValueError:pass
    else:raise AssertionError('Missing historical or active source accepted')
    independent={**row(4,'獣神化',name='試験新キャラ'),'source_url':'https://game.technophere.com/monst/char/400/#f4'}
    listed={4:{'dexNo':4,'name':'新キャラ','formation':'獣神化','element':'水','source_url':independent['source_url']}}
    assert not incremental_plan(active,[],{1:old,4:independent})['additions']
    assert incremental_plan(active,[],{1:old,4:independent},listed)['additions'][0]['to']==4
    assert incremental_plan(active,[],{1:old,4:{**independent,'issues':['missing stat: Lv120'],'stats':{},'pageMetadata':{}}},listed)['additions'][0]['to']==4
    assert not incremental_plan(active,[],{1:old,4:independent},{4:{**listed[4],'name':'不一致'}})['additions']
    print('Incremental successor and new character safety tests PASS',file=sys.stderr)

def run_incremental(base, candidate, full, out):
    manifest=read(candidate/'manifest.json')
    master=read(candidate/'master.json')
    labels={c['dexNo']:c['name'] for f in ('rebuilt-listing.json','branch-additions.json') for c in read(base/f)['characters']}
    labels.update({c['dexNo']:c['displayName'] for c in master['characters'] if c.get('displayName')})
    active={n:labels[n] for n in manifest['activeDexNos']}
    historical=manifest['historicalDexNos']
    collected={}
    for p in sorted((full/'characters').glob('*/*.json')):
        c=read(p);n=c['dexNo']
        if n in collected:raise ValueError(f'Duplicate collected dex {n}')
        collected[n]=c
    # Check the previously published source identities, not just the latest
    # source-page grouping. A regrouped page must be explicitly reviewed.
    previous={}
    for p in sorted((candidate/'details').glob('*.json')):
        for c in read(p)['characters']:
            n=c['dexNo']
            if n in previous:raise ValueError(f'Duplicate published dex {n}')
            previous[n]=c
    if set(previous)!=set(active)|set(historical):
        raise ValueError('Published detail coverage mismatch')
    manual={a['dexNo']:a for a in manifest['additions'] if a.get('kind')=='manual_character'}
    # Screenshot-verified records are deliberately absent from the crawler.
    # Preserve them without inventing an external page or treating them as a successor.
    for n,a in manual.items():
        c=previous[n]
        if a.get('provenance')!='user_confirmed_game_screenshot' or c.get('provenance',{}).get('type')!='user_confirmed_game_screenshot' or c.get('source_url') is not None or n not in active:
            raise ValueError(f'Invalid manual identity {n}')
        if n in collected:
            raise ValueError(f'Manual identity {n} now collected; explicit source reconciliation required')
    for n,c in previous.items():
        if n in manual:continue
        newer=collected.get(n)
        if not newer or c['source_url']!=newer['source_url'] or RANK.get(c['formation'])!=RANK.get(newer['formation']):
            raise ValueError(f'Published source identity changed {n}')
    listing={}
    for p in sorted((full.parent/'latest-state'/'characters').glob('*/*.json')):
        l=read(p);n=l['dexNo']
        if n in listing:raise ValueError(f'Duplicate latest listing {n}')
        listing[n]=l
    blocked={n for n,l in listing.items() if l.get('identityBlocked')}
    for n in blocked:
        if n not in previous:collected.pop(n,None)
        listing.pop(n,None)
    result=incremental_plan({n:label for n,label in active.items() if n not in manual},historical,collected,listing)
    # New identities need their real local icon before initial publication.
    # Already-published provisional identities are retained and enriched in place.
    for kind in ('replacements','additions'):
        waiting=[change for change in result[kind] if not (full.parent/'images'/f"{change['to']//100:04d}"/f"{change['to']}.webp").is_file()]
        result[kind]=[change for change in result[kind] if change not in waiting]
        result['review'].extend({'dexNo':change['to'],'reason':'waiting for verified icon'} for change in waiting)
    result['refresh']=[n for n in sorted(previous) if n not in manual and n not in blocked and previous[n].get('missingFields') and n in collected]
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'automaticCandidates':len(result['replacements']),'review':len(result['review'])},ensure_ascii=False))

if __name__=='__main__':
    incremental_selftest()
    if len(sys.argv)>1 and sys.argv[1]=='--incremental':
        run_incremental(*map(Path,sys.argv[2:]))
        sys.exit(0)
    result=plan(Path(sys.argv[1]),Path(sys.argv[2]))
    Path(sys.argv[3]).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'current':result['currentCount'],'collected':result['collectedCount'],'candidates':len(result['candidates']),'kinds':dict(Counter(c['kind'] for c in result['candidates'])),'blocked':[(c['dexNo'],c['review']) for c in result['candidates'] if c['review']],'unknown':result['review'],'confirmedArt':sum(c['artOf'] is not None for c in result['candidates'])},ensure_ascii=False))
