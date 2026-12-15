"""Experimental BOX ordering. Order is supporting evidence, never proof of identity."""
from bisect import bisect_right
from math import isfinite

ELEMENT_ORDER={v:i for i,v in enumerate(('火','水','木','光','闇'))}

def order_key(row):
    return (ELEMENT_ORDER[row['element']],-row['dexNo'])

def ranked(candidates):
    return sorted((r for r in candidates if r.get('element') in ELEMENT_ORDER and isfinite(r['precise'])),key=lambda r:(-r['precise'],r['dexNo']))

def anchor_ranges(results, floor=.85, margin=.12):
    """Provisional two-sided retrieval windows. Never remove original candidates."""
    lists=[ranked(r) for r in results]
    anchors=[(i,c[0]) for i,c in enumerate(lists) if len(c)>=2 and c[0]['precise']>=floor and c[0]['precise']-c[1]['precise']>=margin]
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
    keys=sorted({order_key(r) for rs in lists for r in rs if r['precise']>proposal_floor})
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
            if r['precise']<=proposal_floor:continue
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
        if r is None:reasons.append('sequence_gap')
        elif top['dexNo']!=r['dexNo']:reasons.append('order_conflicts_with_image')
        if not top or top['precise']<image_floor:reasons.append('weak_image')
        if len(rs)<2 or top['precise']-rs[1]['precise']<margin:reasons.append('ambiguous_image')
        output.append({'slot':i,'proposal':r,'imageTop':top,'reasons':reasons,'autoRegister':False})
    return output
