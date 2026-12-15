"""Experimental BOX ordering. Order is supporting evidence, never proof of identity."""
from bisect import bisect_right
from math import isfinite

ELEMENT_ORDER={v:i for i,v in enumerate(('火','水','木','光','闇'))}

def order_key(row):
    return (ELEMENT_ORDER[row['element']],-row['dexNo'])

def ranked(candidates):
    return sorted((r for r in candidates if isfinite(r['precise'])),key=lambda r:(-r['precise'],r['dexNo']))

def valid_order(row):
    return row is not None and row.get('element') in ELEMENT_ORDER

def invalid_scores(candidates):
    return any(not isfinite(r['precise']) for r in candidates)

def anchor_ranges(results, floor=.85, margin=.12):
    """Provisional two-sided retrieval windows. Never remove original candidates."""
    lists=[ranked(r) for r in results]
    anchors=[(i,c[0]) for i,c in enumerate(lists) if len(c)>=2 and valid_order(c[0]) and not invalid_scores(results[i]) and c[0]['precise']>=floor and c[0]['precise']-c[1]['precise']>=margin]
    # A conflicting anchor makes the whole sequence untrustworthy for narrowing.
    if any(order_key(a)>order_key(b) for (_,a),(_,b) in zip(anchors,anchors[1:])):
        return {},False
    positions=[i for i,_ in anchors]; anchor_set=set(positions); windows={}
    for i in range(len(lists)):
        if i in anchor_set:continue
        j=bisect_right(positions,i)
        lo=order_key(anchors[j-1][1]) if j else (-1,0)
        hi=order_key(anchors[j][1]) if j<len(anchors) else (5,0)
        windows[i]=(lo,hi)
    return windows,True

def ordered_proposals(results, proposal_floor=.75, image_floor=.85, margin=.12):
    """Maximum-weight nondecreasing sequence with optional gaps (unknowns).
    Uses original dex, permits duplicate copies, never forces an out-of-order match.
    Low or conflicting image evidence stays review-only even if order agrees.
    """
    lists=[ranked(r) for r in results]
    keys=sorted({order_key(r) for rs in lists for r in rs if valid_order(r) and r['precise']>proposal_floor})
    positions={k:i+1 for i,k in enumerate(keys)}; tree=[(0.,-1)]*(len(keys)+1);nodes=[]
    def query(k):
        best=(0.,-1)
        while k:
            if tree[k][0]>best[0]:best=tree[k]
            k-=k&-k
        return best
    def update(k,v):
        while k<len(tree):
            if v[0]>tree[k][0]:tree[k]=v
            k+=k&-k
    for i,rs in enumerate(lists):
        updates=[]
        for r in rs:
            if not valid_order(r) or r['precise']<=proposal_floor:continue
            k=positions[order_key(r)]; prior,parent=query(k);idx=len(nodes)
            nodes.append((i,r,parent));updates.append((k,(prior+r['precise']-proposal_floor,idx)))
        # Do not chain two candidates from the same physical slot.
        for k,v in updates:update(k,v)
    _,idx=query(len(keys));selected={}
    while idx>=0:
        i,r,idx=nodes[idx];selected[i]=r
    output=[]
    for i,rs in enumerate(lists):
        r=selected.get(i);top=rs[0] if rs else None
        reasons=[]
        if invalid_scores(results[i]):reasons.append('invalid_image_score')
        if top is not None and not valid_order(top):reasons.append('unknown_image_attribute')
        if r is None:reasons.append('sequence_gap')
        elif top['dexNo']!=r['dexNo']:reasons.append('order_conflicts_with_image')
        if not top or top['precise']<image_floor:reasons.append('weak_image')
        if len(rs)<2 or top['precise']-rs[1]['precise']<margin:reasons.append('ambiguous_image')
        output.append({'slot':i,'proposal':r,'imageTop':top,'reasons':reasons,'autoRegister':False})
    return output

def all_anchor_windows(results, floor=.85, margin=.12):
    """Leave each slot out of its own frozen initial-anchor interval."""
    windows,consistent=anchor_ranges(results,floor,margin)
    if not consistent:return {},False
    anchors=[(i,ranked(rs)[0]) for i,rs in enumerate(results) if i not in windows]
    positions=[i for i,_ in anchors];out={}
    for i in range(len(results)):
        j=bisect_right(positions,i)
        left=j-1
        if left>=0 and positions[left]==i:left-=1
        lo=order_key(anchors[left][1]) if left>=0 else (-1,0)
        hi=order_key(anchors[j][1]) if j<len(anchors) else (5,0)
        out[i]=(lo,hi)
    return out,True

def range_evidence(candidates, domain_ids, bounds, margin=.12):
    """Conditional evidence, not calibrated probability; no threshold override."""
    ids=set(domain_ids)
    if not ids<={r['dexNo'] for r in candidates}:raise ValueError('incomplete range comparison')
    scores=ranked(candidates);inside=[r for r in scores if r['dexNo'] in ids]
    outside=[r for r in scores if r['dexNo'] not in ids]
    if invalid_scores(candidates) or len(inside)!=len(ids):
        return {'rangeSize':len(ids),'rangeWinnerAgrees':False,'invalidScores':True,'rangeMargin':None,'singleCandidate':False,'rangeSeparated':False}
    top=scores[0] if scores else None
    winner=inside[0] if inside else None
    gap=inside[0]['precise']-inside[1]['precise'] if len(inside)>1 else None
    agrees=bool(top and winner and top['dexNo']==winner['dexNo'] and valid_order(winner) and bounds[0]<=order_key(winner)<=bounds[1])
    return {'rangeSize':len(ids),'bounds':[bounds[0],bounds[1]],'bothAnchors':bounds[0]!=(-1,0) and bounds[1]!=(5,0),
        'imageTop':top,'rangeTop':winner,'rangeRunnerUp':inside[1] if len(inside)>1 else None,'outsideTop':outside[0] if outside else None,
        'rangeMargin':gap,'globalMargin':scores[0]['precise']-scores[1]['precise'] if len(scores)>1 else None,
        'rangeWinnerAgrees':agrees,'singleCandidate':len(ids)==1,'rangeSeparated':agrees and (len(ids)==1 or (gap is not None and gap>=margin)),'invalidScores':False}

def directional_audit(candidates):
    """Read-only independent head/tail sweeps over frozen original dex candidates.
    No re-selection. A missing slot is explicitly unresolved; identical IDs are legal.
    """
    result=[{'head':False,'tail':False,'previousDexNo':None,'nextDexNo':None} for _ in candidates]
    for reverse,field,neighbor in ((False,'head','previousDexNo'),(True,'tail','nextDexNo')):
        previous=None
        indices=range(len(candidates)-1,-1,-1) if reverse else range(len(candidates))
        for i in indices:
            row=candidates[i]
            result[i][neighbor]=previous['dexNo'] if previous else None
            if not valid_order(row):continue
            result[i][field]=previous is None or (order_key(row)<=order_key(previous) if reverse else order_key(previous)<=order_key(row))
            previous=row
    return result

def range_recovery(primary, alternate, bounds, domain_ids, floor=.85, margin=.12):
    """A stage-2 image recovery, not a final check. Frozen bounds only.
    Require agreement with the original winner, complete interval coverage,
    and preserve all prior/out-of-interval competitors in the retry pool.
    """
    p=ranked(primary);a=ranked(alternate);lo,hi=bounds
    p_ids={r['dexNo'] for r in primary};a_ids={r['dexNo'] for r in alternate}
    if not p_ids|set(domain_ids)<=a_ids:raise ValueError('incomplete range recovery pool')
    if len(p)<2 or len(a)<2 or invalid_scores(primary) or invalid_scores(alternate):return False
    top=p[0];new=a[0]
    return (valid_order(top) and valid_order(new) and
        top['precise']<floor and top['precise']-p[1]['precise']>=margin and
        top['dexNo']==new['dexNo'] and new['dexNo'] in domain_ids and
        lo<=order_key(new)<=hi and new['precise']>=floor and new['precise']-a[1]['precise']>=margin)

def recheck_windows(proposals):
    """Freeze the provisional sequence, leaving the current slot OUT of its bounds.
    Gaps widen the interval; no in-place updates can cascade into later checks.
    """
    p=[x['proposal'] for x in proposals]
    if any(order_key(a)>order_key(b) for a,b in zip([x for x in p if x],[x for x in p if x][1:])):
        raise ValueError('unordered provisional sequence')
    left=[];prev=None
    for x in p:
        left.append(prev)
        if x is not None:prev=x
    right=[None]*len(p);nex=None
    for i in range(len(p)-1,-1,-1):
        right[i]=nex
        if p[i] is not None:nex=p[i]
    return [(order_key(a) if a else (-1,0),order_key(b) if b else (5,0)) for a,b in zip(left,right)]

def recheck_result(provisional, verified, bounds, expected_element=None, floor=.85, margin=.12):
    """Both image passes must agree. Ordering cannot turn weak evidence into a pass."""
    scores=ranked(verified);first=provisional.get('proposal');top=scores[0] if scores else None
    reasons=list(provisional['reasons'])
    lo,hi=bounds
    if not first or not top or first['dexNo']!=top['dexNo']:reasons.append('second_image_disagreement')
    if invalid_scores(verified):reasons.append('second_invalid_image_score')
    if top is not None and not valid_order(top):reasons.append('second_unknown_image_attribute')
    if not valid_order(top) or not lo<=order_key(top)<=hi:reasons.append('second_order_conflict')
    if expected_element is not None and (not top or top['element']!=expected_element):reasons.append('attribute_conflict')
    if not top or top['precise']<floor:reasons.append('second_weak_image')
    if len(scores)<2 or scores[0]['precise']-scores[1]['precise']<margin:reasons.append('second_ambiguous_image')
    return {'slot':provisional['slot'],'proposal':first,'imageTop':provisional['imageTop'],'secondImageTop':top,'secondMargin':scores[0]['precise']-scores[1]['precise'] if len(scores)>=2 else None,'bounds':[lo,hi],'reasons':reasons,'passesExperimentalDoubleCheck':not reasons,'autoRegister':False}

def may_retry_weak_image(primary):
    """Only a low second score is eligible. Never rescue conflicts or first-pass failures."""
    return primary['reasons']==['second_weak_image'] and not primary['passesExperimentalDoubleCheck']

def apply_weak_image_retry(provisional,primary,alternate,bounds,expected_element=None):
    if not may_retry_weak_image(primary):
        raise ValueError('weak-image retry not permitted')
    result=recheck_result(provisional,alternate,bounds,expected_element)
    # Keep the primary evidence even when the fixed alternate comparison passes.
    primary=dict(primary)
    primary['weakImageRetry']={'imageTop':result['secondImageTop'],'margin':result['secondMargin'],'reasons':result['reasons'],'passed':result['passesExperimentalDoubleCheck']}
    if result['passesExperimentalDoubleCheck']:
        primary['reasons']=[]
        primary['passesExperimentalDoubleCheck']=True
    return primary
