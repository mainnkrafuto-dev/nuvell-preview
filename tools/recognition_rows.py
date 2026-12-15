"""Experimental five-column BOX row alignment. Horizontal geometry must be calibrated externally; vertical phase is detected per frame.
No image or ownership persistence. Input images must be in capture order, same filter.
"""
from dataclasses import dataclass
from math import ceil
import cv2
import numpy as np

@dataclass(frozen=True)
class Geometry:
    xs: tuple
    first_y: float | None  # None: detect per image; explicit value is for calibrated legacy tests
    pitch: float
    icon_size: int
    top: int
    bottom: int
    # Patch coordinates relative to icon: avoid attribute badge, fruits, lock,
    # and bottom-right count. These are calibrated, not device constants.
    patch: tuple

def detect_row_phase(im,g):
    """Find the vertical grid phase from icon outlines, independent of attribute.
    Normalize the icon scale, not the scroll offset. Phase is not an absolute row ID.
    """
    scale=106/g.icon_size
    gray=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
    gray=cv2.resize(gray,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA if scale<1 else cv2.INTER_LINEAR).astype(np.float32)
    xs=[round(x*scale) for x in g.xs]
    top=round(g.top*scale);bottom=round(g.bottom*scale);pitch=g.pitch*scale;period=round(pitch);size=106
    if period<=size or top<0 or bottom>gray.shape[0] or any(x<2 or x+size+3>gray.shape[1] for x in xs):
        raise ValueError('invalid phase geometry')
    dx=np.pad(np.abs(gray[:,2:]-gray[:,:-2]),((0,0),(1,1)))
    dy=np.pad(np.abs(gray[2:]-gray[:-2]),((1,1),(0,0)))
    side=np.stack([np.maximum(dx[:,x-2:x+4].max(1),dx[:,x+size-4:x+size+3].max(1)) for x in xs],axis=1)
    edge=np.stack([dy[:,x+32:x+98].mean(1) for x in xs],axis=1)
    scores=[];tops=[]
    for y0 in range(top,top+period):
        ys=[round(y0+k*pitch) for k in range(int((bottom-top)/pitch)+1) if round(y0+k*pitch)+size<=bottom and round(y0+k*pitch)-13>=top]
        if len(ys)<2:
            scores.append(-np.inf);tops.append(-np.inf);continue
        a=np.array([side[y+10:y+size-10].mean(0) for y in ys])
        b=np.array([side[y-13:y-3].mean(0) for y in ys])
        scores.append(float(np.median(a-b)))
        tops.append(float(np.median([edge[y-1:y+3].max(0) for y in ys])))
    peak=int(np.argmax(scores))
    if not np.isfinite(scores[peak]):raise ValueError('insufficient visible rows for automatic phase')
    dist=lambda j:min(abs(j-peak),period-abs(j-peak))
    best=max((j for j in range(period) if dist(j)<=8),key=lambda j:tops[j])
    rival=max((v for j,v in enumerate(scores) if dist(j)>12),default=-np.inf)
    margin=scores[peak]-rival
    if scores[peak]<15 or margin<8 or not np.isfinite(tops[best]):
        raise ValueError('weak or ambiguous row phase')
    return (top+best)/scale,{'sideScore':scores[peak],'phaseMargin':float(margin) if np.isfinite(margin) else None}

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
    auto=g.first_y is None
    phases=[detect_row_phase(im,g) for im in images] if auto else []
    offset=phases[0][0] if auto else g.first_y
    rows={};alignments=[]
    for i,im in enumerate(images):
        if i:
            offset,evidence=align_offset(images[i-1],im,offset,g,expected_count)
            if auto:
                delta=abs((offset-phases[i][0]+g.pitch/2)%g.pitch-g.pitch/2)
                if delta>6*g.icon_size/106:raise ValueError('row overlap contradicts independently detected phase')
                evidence['phaseDifference']=delta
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
    return {'slots':slots,'alignments':alignments,'rowPhases':[{'y':y,**ev} for y,ev in phases],'observations':sum(len(s['observations']) for s in slots),'autoRegister':False}

def select_box_crops(images, geometry, expected_count, occlusions):
    """Preserve row/column identity; prefer an unobstructed observation.
    Occlusions are explicit per-frame pixel rectangles (x0,y0,x1,y1).
    A completely obstructed slot is kept as None, not silently dropped.
    """
    if not images or any(im is None or im.ndim!=3 or im.shape[2]!=3 for im in images):
        raise ValueError('invalid screenshot image')
    if len(occlusions)!=len(images):
        raise ValueError('one occlusion list is required per screenshot')
    for im,rects in zip(images,occlusions):
        h,w=im.shape[:2]
        for rect in rects:
            if len(rect)!=4 or not all(isinstance(v,int) for v in rect):
                raise ValueError('invalid occlusion rectangle')
            x0,y0,x1,y1=rect
            if not (0<=x0<x1<=w and 0<=y0<y1<=h):
                raise ValueError('occlusion outside screenshot')
    aligned=align_rows(images,geometry,expected_count)
    crops=[];provenance=[];held=[]
    size=geometry.icon_size
    for k,slot in enumerate(aligned['slots']):
        choices=[]
        for i,x,y in slot['observations']:
            blocked=any(x<a1 and x+size>a0 and y<b1 and y+size>b0 for a0,b0,a1,b1 in occlusions[i])
            choices.append({'image':i,'x':x,'y':y,'occluded':blocked})
        usable=[v for v in choices if not v['occluded']]
        selected=max(usable,key=lambda v:(min(v['y']-geometry.top,geometry.bottom-v['y']-size),-v['image'])) if usable else None
        if selected is None:
            held.append(k);crops.append(None)
        else:
            i,x,y=selected['image'],selected['x'],selected['y']
            crops.append(images[i][y:y+size,x:x+size].copy())
        provenance.append({'slot':k,'row':slot['row'],'column':slot['column'],'observations':choices,'selected':selected})
    return crops,provenance,held,aligned
