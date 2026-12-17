"""Experimental all-form recognition index. Offline, read-only inputs.
No ownership writes or production catalog changes. All uncertain mappings stay explicit.
"""
import argparse
import hashlib
import json
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image

SCHEMA=1
# User-confirmed evolution routes, independent of artwork/family classification.
# Page identity survives a later terminal-form update; no name substring heuristic.
NORMAL_TO_MV={929:3647,2054:5166,3086:3645,4793:5167,4847:5168}
ELEMENTS={'火':'fire','水':'water','木':'wood','光':'light','闇':'dark'}
RANK={'進化前':0,'未進化':0,'獣神化前':0,'真獣神化前':0,'進化':1,'神化':1,'獣神化':2,'獣神化・改':3,'獣神化改':3,'真獣神化':4}
# Alternative central crops are experimental, not calibrated confidence scores.
CROPS=((.18,.16,.85,.72),(.23,.21,.80,.69),(.12,.10,.90,.78))
FEATURE_BYTES=12*12*3
STRIDE=FEATURE_BYTES*len(CROPS)

def read(p):
    return json.loads(p.read_text(encoding='utf-8'))

def write(p,obj):
    p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')

def keyed(rows):
    out={}
    for row in rows:
        n=row['dexNo']
        if not isinstance(n,int) or n<=0 or n in out:
            raise ValueError('Invalid or duplicate dex '+str(n))
        out[n]=row
    return out

def source(row):
    n=row['dexNo']
    url=urlsplit(row.get('source_url') or '')
    if url.scheme=='https' and url.netloc=='game.technophere.com' and re.fullmatch(r'/monst/char/\d+/',url.path) and not url.query and url.fragment==f'f{n}':
        return url.path
    return None

def acquisition(raw,actual=None,legacy=None):
    # Ordinary gacha only; never assume that an unknown source is non-gacha.
    if actual and actual!='gacha':
        return 'other'
    if isinstance(raw,list) and raw:
        types={'gacha' if x in ('ガチャ（恒常）','ガチャ（限定）','ガチャ（期間限定）') else 'other' for x in raw if isinstance(x,str) and x}
        return next(iter(types)) if len(types)==1 else 'unknown'
    if legacy in ('regular','limited','seasonal'):
        return 'gacha'
    return 'unknown'

def resolve(n,row,active,retired,by_page,classes,by_family,*,audit_family_filter=True):
    if n in active:
        return [n],'active'
    seen={n}
    successor=n
    while str(successor) in retired:
        successor=retired[str(successor)]
        if successor in seen:
            raise ValueError('Cyclic retired mapping')
        seen.add(successor)
    if successor!=n and successor in active:
        return [successor],'approved_successor'
    page=source(row)
    if not page:
        return [],'unresolved_source'
    peers=sorted(by_page.get(page,()))
    if not peers:
        return [],'unresolved_source'
    rank=RANK.get(row.get('formation'),-1)
    # Shared source alone is not proof that same-stage artwork is identical.
    higher=[x for x in peers if rank>=0 and RANK.get(active[x].get('formation'),-1)>rank]
    if not higher:
        return peers,'review_same_stage'
    families={classes[x]['familyId'] for x in higher}
    candidates=set(higher)
    for f in families:
        candidates.update(x for x in by_family[f] if RANK.get(active[x].get('formation'),-1)>rank)
    if audit_family_filter and len(peers)==1 and len(higher)==1 and row.get('element') in ELEMENTS and active[higher[0]].get('element')==row.get('element'):
        # A family/artwork link alone is insufficient evidence for a
        # different-page, different-attribute evolution. Keep direct
        # source-page branches, explicit successors, and unknowns intact.
        # Same-page evolution and same-attribute artwork variants remain.
        candidates={x for x in candidates if x in higher or source(active[x]) is None or source(active[x])==page or active[x].get('element') not in ELEMENTS or active[x].get('element')==row.get('element')}
    if audit_family_filter:
        # Family membership describes grouping, not legal evolution. A separate
        # artwork page must never become an evolution target by family alone.
        candidates=set(higher)
        if rank==0 and n in NORMAL_TO_MV and page==f'/monst/char/{n}/':
            mv_page=f'/monst/char/{NORMAL_TO_MV[n]}/'
            candidates.update(x for x in by_page.get(mv_page,()) if RANK.get(active[x].get('formation'),-1)>rank and active[x].get('element')==row.get('element'))
    candidates=sorted(candidates)
    if len(candidates)==1 and source(active[candidates[0]])==page and rank>=0 and active[candidates[0]].get('element')==row.get('element'):
        return candidates,'single_source_candidate'
    return candidates,'review_branch'

def features(path):
    data=path.read_bytes()
    if len(data)<12 or data[:4]!=b'RIFF' or data[8:12]!=b'WEBP' or int.from_bytes(data[4:8],'little')+8!=len(data):
        raise ValueError('Invalid WebP container')
    with Image.open(path) as im:
        if im.format!='WEBP' or not(0<im.width<=2048 and 0<im.height<=2048):
            raise ValueError('Invalid WebP')
        im.load()
        im=im.convert('RGB')
        w,h=im.size
        result=b''.join(im.crop(tuple(round(x*(w if i%2==0 else h)) for i,x in enumerate(rect))).resize((12,12),Image.Resampling.BILINEAR).tobytes() for rect in CROPS)
    if len(result)!=STRIDE:
        raise ValueError('Unexpected feature size')
    return result,hashlib.sha256(data).hexdigest()

def build(candidate,collector,base,manual,out):
    manifest=read(candidate/'manifest.json')
    active_ids=set(manifest['activeDexNos'])
    historical=set(manifest['historicalDexNos'])
    details=keyed(c for p in sorted((candidate/'details').glob('*.json')) for c in read(p)['characters'])
    classes=keyed(read(candidate/'classification.json')['characters'])
    if active_ids&historical or set(details)!=active_ids|historical or set(classes)!=set(details):
        raise ValueError('Inconsistent terminal snapshot')
    active={n:details[n] for n in active_ids}
    by_page=defaultdict(set)
    by_family=defaultdict(set)
    for n,row in active.items():
        if source(row):
            by_page[source(row)].add(n)
        by_family[classes[n]['familyId']].add(n)
    full=keyed(read(p) for p in sorted((collector/'full'/'characters').glob('*/*.json')))
    blocked=set()
    for p in sorted((collector/'latest-state'/'characters').glob('*/*.json')):
        row=read(p)
        if row.get('identityBlocked'):
            blocked.add(row['dexNo'])
    # Proven published identities win; source conflict is reported, not overwritten.
    records={**full,**details}
    roots=[('base/icons',base/'icons'),('base/branches',base/'branches'),('collector/images',collector/'images'),('manual/icons',manual/'icons'),('terminal/icons',candidate/'icons')]
    icons=defaultdict(list)
    for label,root in roots:
        for p in sorted(root.rglob('*.webp')):
            if p.stem.isdecimal():
                icons[int(p.stem)].append((label,p))
    if not set(manifest.get('localIcons',[]))<=set(icons):
        raise ValueError('Missing published icon inputs')
    out.mkdir(parents=True,exist_ok=True)
    shards=defaultdict(list)
    buffers=defaultdict(bytearray)
    review=[]
    family_filter_audit=[]
    counts=Counter()
    references={}
    for n in sorted(set(records)|set(icons)):
        row=records.get(n)
        if not row or n not in icons:
            review.append({'dexNo':n,'reason':'missing_metadata' if not row else 'missing_image'})
            continue
        if n in blocked and n not in details:
            review.append({'dexNo':n,'reason':'identity_blocked'})
            continue
        if n in details and n in full and source(details[n])!=source(full[n]):
            review.append({'dexNo':n,'reason':'published_source_conflict'})
        element=ELEMENTS.get(row.get('element'),'unknown')
        cl=classes.get(n,{})
        raw=cl.get('sourceAcquisition',row.get('pageMetadata',{}).get('入手方法',[]))
        kind=acquisition(raw,cl.get('actualAcquisition'),cl.get('legacyAcquisition'))
        targets,status=resolve(n,row,active,manifest.get('retiredTo',{}),by_page,classes,by_family)
        old_targets,old_status=resolve(n,row,active,manifest.get('retiredTo',{}),by_page,classes,by_family,audit_family_filter=False)
        if (old_targets,old_status)!=(targets,status):
            assert targets, 'Empty verified evolution target set'
            family_filter_audit.append({'dexNo':n,'sourcePage':source(row),'originalTargets':old_targets,'originalStatus':old_status,'candidateTargets':targets,'candidateStatus':status,'added':sorted(set(targets)-set(old_targets)),'removed':[{'dexNo':x,'name':active[x].get('fullName') or active[x].get('name'),'element':active[x].get('element'),'sourcePage':source(active[x])} for x in old_targets if x not in targets]})
        if status not in ('active','approved_successor'):
            review.append({'dexNo':n,'reason':status,'targets':targets})
        if element=='unknown' or kind=='unknown':
            review.append({'dexNo':n,'reason':'unknown_filter','element':element,'acquisition':kind})
        label,path=icons[n][-1]
        try:
            vector,digest=features(path)
        except (OSError,ValueError) as exc:
            review.append({'dexNo':n,'reason':'invalid_image','detail':str(exc)[:150]})
            continue
        # Duplicate copies are allowed; record conflicts without replacing originals.
        hashes={hashlib.sha256(p.read_bytes()).hexdigest() for _,p in icons[n]}
        if len(hashes)>1:
            review.append({'dexNo':n,'reason':'different_image_copies','selected':label})
        key=element+'-'+kind
        offset=len(buffers[key])
        buffers[key].extend(vector)
        shards[key].append({'dexNo':n,'name':row.get('fullName') or row.get('name'),'element':row.get('element'),'formation':row.get('formation'),'rarity':row.get('rarity'),'acquisition':kind,'sourceAcquisition':raw,'sourcePage':source(row),'familyId':cl.get('familyId'),'artworkId':cl.get('artworkId'),'terminalCandidates':targets,'mappingStatus':status,'imageSource':label,'imageSha256':digest,'offset':offset})
        references[n]=(path,digest)
        counts['indexed']+=1
        counts['mapping_'+status]+=1
        counts['acquisition_'+kind]+=1
    if not shards:
        raise ValueError('No usable images')
    entries=[]
    for key,rows in sorted(shards.items()):
        data=bytes(buffers[key])
        assert len(data)==len(rows)*STRIDE
        write(out/(key+'.json'),rows)
        (out/(key+'.bin')).write_bytes(data)
        entries.append({'key':key,'count':len(rows),'metadata':key+'.json','features':key+'.bin','sha256':hashlib.sha256(data).hexdigest()})
    counts.update({'imageDexNos':len(icons),'metadataDexNos':len(records),'reviewItems':len(review),'activeDexNos':len(active),'historicalDexNos':len(historical)})
    # Exact same verified source images as the feature vectors, for offline precision trials.
    # Not a public app resource; generated only in the experimental artifact.
    with zipfile.ZipFile(out/'references.zip','w',compression=zipfile.ZIP_STORED) as archive:
        for n,(path,digest) in sorted(references.items()):
            data=path.read_bytes()
            if hashlib.sha256(data).hexdigest()!=digest:raise ValueError('Reference changed during generation')
            archive.writestr(f'{n}.webp',data)
        if len(archive.namelist())!=counts['indexed']:raise ValueError('Reference coverage mismatch')
    write(out/'review.json',review)
    write(out/'family-filter-audit.json',{'auditOnly':False,'terminalRevision':manifest.get('contentRevision'),'changes':family_filter_audit})
    print('Family expansion applied changes:',len(family_filter_audit))
    write(out/'manifest.json',{'schema':SCHEMA,'terminalRevision':manifest.get('contentRevision'),'feature':{'algorithm':'central-rgb12-multicrop-v1','crops':CROPS,'stride':STRIDE},'counts':dict(counts),'referenceArchive':'references.zip','shards':entries,'reviewCounts':dict(Counter(x['reason'] for x in review))})
    print(json.dumps({'counts':dict(counts),'reviewCounts':dict(Counter(x['reason'] for x in review))},ensure_ascii=False))
    return counts

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for name in ('candidate','collector','base','manual','out'):
        parser.add_argument(name,type=Path)
    args=parser.parse_args()
    build(args.candidate,args.collector,args.base,args.manual,args.out)
