"""Experimental five-column BOX row alignment. Geometry must be calibrated externally.
No image or ownership persistence. Input images must be in capture order, same filter.
"""
from dataclasses import dataclass
from math import ceil
import cv2
import numpy as np

@dataclass(frozen=True)
class Geometry:
    xs: tuple
    first_y: float
    pitch: float
    icon_size: int
    top: int
    bottom: int
    # Patch coordinates relative to icon: avoid attribute badge, fruits, lock,
    # and bottom-right count. These are calibrated, not device constants.
    patch: tuple

def align_offset(previous, current, offset, geometry, count):
    """Match complete horizontal rows at identical column indices, never by identity.
    A unique forward scroll hypothesis is required; contradictory rows stop the batch.
    """
    g=geometry; x0,y0,x1,y1=g.patch; candidates=[]
    for k in range(count//5):
        y=round(offset+k*g.pitch)
        if y+y0<g.top or y+y1>g.bottom:continue
        scores=[]
        for x in g.xs:
            p=previous[y+y0:y+y1,x+x0:x+x1]
            if float(p.std())<5:break
            scores.append(cv2.matchTemplate(current[g.top:g.bottom,x+x0:x+x1],p,cv2.TM_CCOEFF_NORMED).ravel())
        if len(scores)!=5:continue
        scores=np.stack(scores); means=scores.mean(0)
        # Only local maxima; a single peak cannot masquerade as multiple rows.
        for i in np.argsort(means)[::-1]:
            if means[i]<.85:break
            if scores[:,i].min()<.70 or means[i]<means[max(0,i-3):i+4].max():continue
            target=g.top+int(i)-y0-k*g.pitch
            if target<=offset+3:candidates.append((float(means[i]),target,k))
    if not candidates:raise ValueError('no full-row overlap')
    hypotheses=[]
    for _,target,_ in candidates:
        per_row={}
        for s,t,k in candidates:
            if abs(t-target)<=3 and (k not in per_row or s>per_row[k][0]):per_row[k]=(s,t)
        values=list(per_row.values());quality=sum(v[0] for v in values)
        hypotheses.append((quality,float(np.median([v[1] for v in values])),len(values)))
    best=max(hypotheses)
    rivals=[h for h in hypotheses if abs(h[1]-best[1])>6]
    if rivals and max(h[0] for h in rivals)>=best[0]-.12:raise ValueError('ambiguous row overlap')
    return best[1], {'matchedRows':best[2],'scoreSum':best[0]}

def align_rows(images,geometry,expected_count):
    if not images or expected_count<1 or len(geometry.xs)!=5:raise ValueError('invalid batch')
    g=geometry;shape=images[0].shape
    if any(im.shape!=shape for im in images) or not 0<=g.top<g.bottom<=shape[0] or any(x<0 or x+g.icon_size>shape[1] for x in g.xs):raise ValueError('geometry mismatch')
    if not 0<g.icon_size<g.pitch:raise ValueError('invalid pitch')
    offset=g.first_y;rows={};alignments=[]
    for i,im in enumerate(images):
        if i:
            offset,evidence=align_offset(images[i-1],im,offset,g,expected_count)
            alignments.append(evidence)
        for k in range(ceil(expected_count/5)):
            y=round(offset+k*g.pitch)
            if y>=g.top and y+g.icon_size<=g.bottom:
                rows.setdefault(k,[]).append((i,y))
    if set(rows)!=set(range(ceil(expected_count/5))):raise ValueError('incomplete row coverage')
    slots=[]
    for row,observations in sorted(rows.items()):
        for col in range(min(5,expected_count-row*5)):
            slots.append({'row':row,'column':col,'observations':[(i,g.xs[col],y) for i,y in observations]})
    return {'slots':slots,'alignments':alignments,'observations':sum(len(s['observations']) for s in slots),'autoRegister':False}
