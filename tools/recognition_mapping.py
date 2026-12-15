"""Read-only recognition-to-catalog mapping. Never writes ownership."""
from collections import Counter
RANK={'進化前':0,'未進化':0,'獣神化前':0,'真獣神化前':0,'進化':1,'神化':1,'獣神化':2,'獣神化・改':3,'獣神化改':3,'真獣神化':4}

def mapping_for(n, rows):
    row=rows.get(n)
    out={'sourceDexNo':n,'targetCandidates':[],'suggestedDexNo':None,'mappingDecision':'unresolved','mappingReasons':[]}
    if row is None:
        out['mappingReasons'].append('missing_source')
        return out
    ids=row.get('terminalCandidates',[])
    out['targetCandidates']=list(ids)
    status=row.get('mappingStatus')
    if not ids or len(set(ids))!=len(ids):
        out['mappingReasons'].append('invalid_targets')
        return out
    for i in ids:
        target=rows.get(i)
        if not target or target.get('mappingStatus')!='active' or target.get('terminalCandidates')!=[i]:
            out['mappingReasons'].append('target_not_active')
        elif target.get('element')!=row.get('element') or target.get('acquisition')!=row.get('acquisition'):
            out['mappingReasons'].append('target_filter_conflict')
    if out['mappingReasons']:return out
    if status=='active' and ids==[n]:
        out.update(mappingDecision='exact_active',suggestedDexNo=n)
    elif status=='approved_successor' and len(ids)==1 and ids[0]!=n:
        out.update(mappingDecision='approved_successor',suggestedDexNo=ids[0])
    elif status=='single_source_candidate' and len(ids)==1:
        target=rows[ids[0]]
        if (not row.get('sourcePage') or row['sourcePage']!=target.get('sourcePage') or
            RANK.get(row.get('formation'),-1)<0 or RANK.get(target.get('formation'),-1)<=RANK.get(row.get('formation'),-1)):
            out['mappingReasons'].append('unverified_single_source_relationship')
        else:
            out.update(mappingDecision='single_target_review',suggestedDexNo=ids[0])
    elif status in ('review_branch','review_same_stage'):
        out['mappingDecision']='choose_target'
    else:
        out['mappingReasons'].append('unsupported_mapping')
    return out

def review_plan(results, rows):
    by_dex={r['dexNo']:r for r in rows}
    if len(by_dex)!=len(rows):raise ValueError('duplicate catalog dex')
    slots=[];seen=set()
    for item in results:
        slot=item['slot']
        if slot in seen:raise ValueError('duplicate physical slot')
        seen.add(slot)
        candidate=item.get('stage1',{}).get('candidate')
        n=candidate['dexNo'] if candidate else None
        mapping=mapping_for(n,by_dex)
        proposal=item.get('proposal')
        audited=bool(candidate and proposal and proposal['dexNo']==n and item.get('passesExperimentalDoubleCheck') and
            item.get('headTail',{}).get('head') and item.get('headTail',{}).get('tail'))
        if not audited:decision='recognition_review'
        elif mapping['mappingDecision'] in ('exact_active','approved_successor'):decision='registration_preview'
        elif mapping['mappingDecision'] in ('single_target_review','choose_target'):decision='mapping_review'
        else:decision='mapping_unresolved'
        slots.append({'slot':slot,**mapping,'decision':decision,'autoRegister':False})
    return {'slots':slots,'counts':dict(Counter(s['decision'] for s in slots)),'mappingCounts':dict(Counter(s['mappingDecision'] for s in slots)),'autoRegister':False}

def audit_catalog(rows):
    by_dex={r['dexNo']:r for r in rows}
    if len(by_dex)!=len(rows):raise ValueError('duplicate catalog dex')
    decisions=[mapping_for(n,by_dex) for n in by_dex]
    return {'tested':len(decisions),'counts':dict(Counter(x['mappingDecision'] for x in decisions)),
        'issues':[x for x in decisions if x['mappingReasons']],'autoRegister':False}
