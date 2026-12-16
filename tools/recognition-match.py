"""Offline experimental recognition: all-shard retrieval and full-image verification.
No automatic registration. No user screenshots in repository. Input: individual
icon crops from a BOX screenshot and an extracted recognition-index artifact.
"""
import argparse
import hashlib
import json
from itertools import product
from pathlib import Path
import zipfile
import numpy as np
import cv2
from PIL import Image
from recognition_rows import Geometry, select_box_crops
from recognition_mapping import review_plan, audit_catalog
from recognition_order import ELEMENT_ORDER, order_key, anchor_ranges, ordered_proposals, recheck_windows, recheck_result, may_retry_weak_image, apply_weak_image_retry, ranked, range_recovery, all_anchor_windows, range_evidence, directional_audit
MASK=np.ones((12,12),bool)
MASK[:2,:2]=MASK[-2:,:2]=MASK[:2,-2:]=False
INNER=np.zeros((12,12),bool); INNER[2:10,2:10]=True

def vector(a,mask):
    return a[...,mask,:].reshape(*a.shape[:-3],-1)

def norm(a):
    a=a-a.mean(axis=-1,keepdims=True)
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-5)

def variants(rect):
    rect=np.asarray(rect)
    for scale,dx,dy in product([.87,1.,1.12,1.25,1.38,1.48],[-.10,-.05,0,.05,.10],[-.10,-.05,0,.05,.10]):
        center=(rect[:2]+rect[2:])/2+[dx,dy]
        half=(rect[2:]-rect[:2])/2*scale
        v=np.r_[center-half,center+half]
        if np.all(v>=0) and np.all(v<=1):yield v

# Fit on the central patch; independently compare other visible pixels at the
# SAME geometry. Mask badges, corner overlays, frame and lower game labels.
Y,X=np.mgrid[:106,:106].astype(np.float32)
VISIBLE=(X>=12)&(X<96)&(Y>=8)&(Y<81)&~((X<32)&(Y<36))&~((X>75)&(Y<26))&~((X<32)&(Y>65))
HELD=VISIBLE&~((X>=30)&(X<78)&(Y>=20)&(Y<65))

def correlation(a,b):
    a=a.astype(np.float32).ravel();b=b.astype(np.float32).ravel()
    d=float(np.sqrt(np.mean((a-b)**2)))
    a-=a.mean();b-=b.mean()
    return float(a@b/(np.linalg.norm(a)*np.linalg.norm(b)+1e-6)),d

def precise(q,ref):
    t=q[20:65,30:78];best=-2.
    for scale in np.arange(.8,1.401,.05):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR)
        h,w=p.shape[:2];canvas=ref[8:-8,8:-8]
        if h>canvas.shape[0] or w>canvas.shape[1]:continue
        co=cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED)
        flat=co.ravel();k=min(3,len(flat))
        for ind in np.argpartition(flat,-k)[-k:]:
            yy,xx=np.unravel_index(ind,co.shape)
            mx=(X-30+.5)*(w/48)+xx+7.5
            my=(Y-20+.5)*(h/45)+yy+7.5
            valid=(mx>=13)&(mx<107)&(my>=13)&(my<107)
            hm=HELD&valid;mm=VISIBLE&valid
            if hm.sum()<400:continue
            aligned=cv2.remap(ref,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR)
            hc,_=correlation(q[hm],aligned[hm]);fc,fd=correlation(q[mm],aligned[mm])
            score=.45*float(co[yy,xx])+.35*hc+.2*fc-.12*fd/75
            best=max(best,score)
    return best

# Robust tile score used for ordered real-BOX experiments. At most two lowest
# visible tile scores may be omitted; geometry is shared by all tiles.
TILES=[(X>=x)&(X<x+18)&(Y>=y)&(Y<y+18)&VISIBLE for y in (10,28,46,64) for x in (12,30,48,66,84)]
PREFERRED_BAND=(1.045,1.235)
def in_scale_band(w,h,pw,ph,band):
    return band is None or (band[0]<=w/pw<=band[1] and band[0]<=h/ph<=band[1])

def tile_score(q,ref,return_alignment=False,scale_band=None):
    t=q[20:65,30:78];canvas=ref[8:-8,8:-8];hyp=[]
    for scale in np.arange(.82,1.361,.04):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR)
        h,w=p.shape[:2]
        if not in_scale_band(w,h,48,45,scale_band):continue
        co=cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED)
        _,score,_,(xx,yy)=cv2.minMaxLoc(co);hyp.append((score,xx,yy,w,h))
    best=-2.;best_alignment=None
    for central,xx,yy,w,h in sorted(hyp,reverse=True)[:3]:
        mx=(X-30+.5)*(w/48)+xx+7.5;my=(Y-20+.5)*(h/45)+yy+7.5
        valid=(mx>=13)&(mx<107)&(my>=13)&(my<107)
        aligned=cv2.remap(ref,mx,my,cv2.INTER_LINEAR);ts=[]
        for tile in TILES:
            m=tile&valid
            if m.sum()<130:continue
            c,d=correlation(q[m],aligned[m]);ts.append(c-.12*d/75)
        if len(ts)>=8:
            value=float(.35*central+.65*np.mean(sorted(ts)[2:]))
            if value>best:
                best_alignment={'scaleX':w/48,'scaleY':h/45,'offsetX':(xx+8-30*w/48)/120,'offsetY':(yy+8-20*h/45)/120}
            best=max(best,value)
    return (best,best_alignment) if return_alignment else best

# Second verifier: different alignment patch, independent surrounding pixels,
# no discarded low-scoring tiles. Score is still correlated image evidence.
HELD2=VISIBLE&~((X>=36)&(X<81)&(Y>=30)&(Y<61))
def verify_score(q,ref,scale_band=None):
    t=q[30:61,36:81];canvas=ref[8:-8,8:-8];hyp=[]
    for scale in np.arange(.82,1.401,.08):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR);h,w=p.shape[:2]
        if not in_scale_band(w,h,45,31,scale_band):continue
        co=cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED);_,sc,_,(xx,yy)=cv2.minMaxLoc(co);hyp.append((sc,xx,yy,w,h))
    best=-2.
    for central,xx,yy,w,h in sorted(hyp,reverse=True)[:2]:
        mx=(X-36+.5)*(w/45)+xx+7.5;my=(Y-30+.5)*(h/31)+yy+7.5
        valid=(mx>=13)&(mx<107)&(my>=13)&(my<107);hm=HELD2&valid;mm=VISIBLE&valid
        if hm.sum()<700:continue
        aligned=cv2.remap(ref,mx,my,cv2.INTER_LINEAR);hc,_=correlation(q[hm],aligned[hm]);fc,fd=correlation(q[mm],aligned[mm])
        best=max(best,.35*central+.45*hc+.2*fc-.12*fd/75)
    return float(best)

# A fixed, narrower visible mask and finer alignment search for weak-image
# retries. Do not select an arbitrary mask per candidate or reduce thresholds.
RETRY_MASK=(X>=20)&(X<91)&(Y>=12)&(Y<76)&~((X<34)&(Y<36))&~((X>74)&(Y<27))&~((X<34)&(Y>63))
RETRY_HELD=RETRY_MASK&~((X>=36)&(X<81)&(Y>=30)&(Y<61))
def verify_weak_image(q,ref,scale_band=None):
    t=q[30:61,36:81];canvas=ref[8:-8,8:-8];hyp=[]
    for scale in np.arange(.82,1.401,.04):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR);h,w=p.shape[:2]
        if not in_scale_band(w,h,45,31,scale_band):continue
        co=cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED);_,sc,_,(xx,yy)=cv2.minMaxLoc(co);hyp.append((sc,xx,yy,w,h))
    best=-2.
    for central,xx,yy,w,h in sorted(hyp,reverse=True)[:3]:
        mx=(X-36+.5)*(w/45)+xx+7.5;my=(Y-30+.5)*(h/31)+yy+7.5
        valid=(mx>=13)&(mx<107)&(my>=13)&(my<107);hm=RETRY_HELD&valid;mm=RETRY_MASK&valid
        if hm.sum()<500:continue
        aligned=cv2.remap(ref,mx,my,cv2.INTER_LINEAR);hc,_=correlation(q[hm],aligned[hm]);fc,fd=correlation(q[mm],aligned[mm])
        best=max(best,.35*central+.45*hc+.2*fc-.12*fd/75)
    return float(best)

def local_detail_evidence(q,ref):
    """Inspect the worst visible tiles at the existing best alignment.
    No reference to the correct label or to an omitted competitor."""
    score,a=tile_score(q,ref,return_alignment=True)
    if a is None:return None
    mx=(X+.5)*a['scaleX']+120*a['offsetX']-.5
    my=(Y+.5)*a['scaleY']+120*a['offsetY']-.5
    valid=(mx>=13)&(mx<107)&(my>=13)&(my<107)
    aligned=cv2.remap(ref,mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR)
    details=[]
    for tile in TILES:
        m=tile&valid
        if m.sum()<130:continue
        c,d=correlation(q[m],aligned[m])
        details.append((c,d))
    if len(details)<8:return None
    # Fixed robust local summaries; no learned cutoffs or cherry-picked regions.
    cs=sorted(x[0] for x in details);ds=sorted((x[1] for x in details),reverse=True)
    return {'tileCount':len(details),'worstCorr':float(cs[0]),'secondWorstCorr':float(cs[1]),'worstRms':float(ds[0]),'secondWorstRms':float(ds[1]),'tileScore':score}

def fine_verify(q,ref):
    """Shadow-only bounded anisotropic/subpixel refinement.
    Use the original retry hypotheses as seeds, but choose geometry by
    central patch NCC alone, then independently score held pixels."""
    t=q[30:61,36:81];canvas=ref[8:-8,8:-8];hyp=[]
    for scale in np.arange(.82,1.401,.04):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR)
        h,w=p.shape[:2]
        _,sc,_,(xx,yy)=cv2.minMaxLoc(cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED))
        hyp.append((sc,xx,yy,w,h))
    best=-2.
    for _,xx,yy,w,h in sorted(hyp,reverse=True)[:2]:
        sx=w/45;sy=h/31
        base_x=xx+7.5+(.5-36)*sx;base_y=yy+7.5+(.5-30)*sy
        # Preserve the central patch center under anisotropic scale changes.
        # Only central NCC selects the transform; held pixels do not tune it.
        winner=None
        for dx,dy,ax,ay in product((-.5,0.,.5),(-.5,0.,.5),(-.02,0.,.02),(-.02,0.,.02)):
            nx=sx+ax;ny=sy+ay
            if not (.80<=nx<=1.42 and .80<=ny<=1.42):continue
            ox=base_x+dx-58*ax;oy=base_y+dy-45*ay
            px=(X[30:61,36:81]*nx+ox).astype(np.float32);py=(Y[30:61,36:81]*ny+oy).astype(np.float32)
            if px.min()<8 or px.max()>=112 or py.min()<8 or py.max()>=112:continue
            z=cv2.remap(ref,px,py,cv2.INTER_LINEAR)
            # TM_CCOEFF_NORMED equivalent per-channel centering; no flattened
            # RGB mean (the held-region scorer intentionally uses that).
            aa=t.astype(np.float64).reshape(-1,3);bb=z.astype(np.float64).reshape(-1,3)
            aa-=aa.mean(0);bb-=bb.mean(0)
            den=np.sqrt(np.sum(aa*aa)*np.sum(bb*bb))
            central=float(np.sum(aa*bb)/den) if den>1e-9 else 0.
            if winner is None or central>winner[0]:winner=(central,nx,ny,ox,oy)
        if winner is None:continue
        central,nx,ny,ox,oy=winner
        mx=(X*nx+ox).astype(np.float32);my=(Y*ny+oy).astype(np.float32)
        valid=(mx>=13)&(mx<107)&(my>=13)&(my<107);hm=RETRY_HELD&valid;mm=RETRY_MASK&valid
        if hm.sum()<500:continue
        aligned=cv2.remap(ref,mx,my,cv2.INTER_LINEAR)
        hc,_=correlation(q[hm],aligned[hm]);fc,fd=correlation(q[mm],aligned[mm])
        best=max(best,.35*central+.45*hc+.2*fc-.12*fd/75)
    return float(best)

class Index:
    def __init__(self,root):
        self.root=Path(root)
        m=json.loads((self.root/'manifest.json').read_text())
        self.terminal_revision=m.get('terminalRevision')
        if m['feature']['algorithm']!='central-rgb12-multicrop-v1':raise ValueError('unsupported feature schema')
        self.rows=[];vectors=[]
        for shard in m['shards']:
            rows=json.loads((self.root/shard['metadata']).read_text())
            data=(self.root/shard['features']).read_bytes()
            if hashlib.sha256(data).hexdigest()!=shard['sha256'] or len(rows)!=shard['count']:raise ValueError('invalid shard')
            self.rows.extend(rows)
            vectors.append(np.frombuffer(data,np.uint8).reshape(len(rows),3,12,12,3)[:,1])
        if len(self.rows)!=m['counts']['indexed'] or len({r['dexNo'] for r in self.rows})!=len(self.rows):raise ValueError('invalid coverage')
        self.v=np.concatenate(vectors).astype(np.float32)
        self.raw=vector(self.v,MASK);self.ref=norm(self.raw);self.ref2=norm(vector(self.v,INNER))
        self.sq=(self.raw*self.raw).mean(1)
        self.rect=m['feature']['crops'][1]
        self.by_dex={r['dexNo']:i for i,r in enumerate(self.rows)}
        self.by_element={e:np.array([i for i,r in enumerate(self.rows) if r.get('element')==e and r.get('acquisition')=='gacha'],dtype=np.intp) for e in ELEMENT_ORDER}
        self.risk_neighbors=None
        self.archive=zipfile.ZipFile(self.root/m['referenceArchive'])
        if set(self.archive.namelist())!={f"{r['dexNo']}.webp" for r in self.rows}:raise ValueError('reference coverage mismatch')
    def close(self):self.archive.close()
    def attribute_indices(self,element):
        if element not in ELEMENT_ORDER:raise ValueError('explicit BOX attribute required')
        ids=self.by_element[element]
        if not len(ids):raise ValueError('empty attribute gacha gallery')
        return ids
    def rank_matrix(self,crop,indices,rectangles=None):
        im=Image.fromarray(cv2.cvtColor(crop,cv2.COLOR_BGR2RGB))
        w,h=im.size
        q=np.stack([np.asarray(im.crop(tuple(round(x*(w if i%2==0 else h)) for i,x in enumerate(v))).resize((12,12),Image.Resampling.BILINEAR),dtype=np.float32) for v in (variants(self.rect) if rectangles is None else rectangles)])
        x=vector(q,MASK); y=vector(q,INNER)
        co=norm(x)@self.ref[indices].T; co2=norm(y)@self.ref2[indices].T
        ms=np.maximum((x*x).mean(1)[:,None]+self.sq[indices][None,:]-2*(x@self.raw[indices].T)/x.shape[1],0)
        return .7*co+.3*co2-.15*np.sqrt(ms)/75
    def rank(self,crop,indices):
        return self.rank_matrix(crop,indices).max(0)
    def reference(self,row):
        data=self.archive.read(f"{row['dexNo']}.webp")
        if hashlib.sha256(data).hexdigest()!=row['imageSha256']:raise ValueError('reference digest mismatch')
        ref=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
        if ref is None:raise ValueError('invalid reference image')
        return cv2.resize(ref,(120,120),interpolation=cv2.INTER_AREA)

    def risk_pairs(self,threshold=.80):
        # All unordered pairs, not just nearest or high-margin matches.
        # Same singleton destination is exempt; ambiguous destinations are not.
        n=len(self.rows);pairs=[];same_target_pairs=[]
        for i in range(0,n,128):
            j=min(i+128,n);x=self.raw[i:j]
            ms=np.maximum(self.sq[i:j,None]+self.sq[None,:]-2*(x@self.raw.T)/x.shape[1],0)
            sc=.7*(self.ref[i:j]@self.ref.T)+.3*(self.ref2[i:j]@self.ref2.T)-.15*np.sqrt(ms)/75
            for k,l in zip(*np.where(sc>=threshold)):
                a=i+int(k);b=int(l)
                if a>=b:continue
                u,v=self.rows[a],self.rows[b]
                ta,tb=u['terminalCandidates'],v['terminalCandidates']
                item={'dexNos':sorted([u['dexNo'],v['dexNo']]),'score':float(sc[k,l]),'sameElement':u['element']==v['element']}
                if len(ta)==len(tb)==1 and ta==tb:
                    # Same registration destination does not prove identical original form.
                    # Audit separately; existing runtime graph is deliberately unchanged.
                    same_target_pairs.append({**item,'bothGacha':u.get('acquisition')==v.get('acquisition')=='gacha'})
                    continue
                pairs.append(item)
        pairs.sort(key=lambda x:(-x['score'],x['dexNos']))
        same_target_pairs.sort(key=lambda x:(-x['score'],x['dexNos']))
        return {'testedPairs':n*(n-1)//2,'threshold':threshold,'pairs':pairs,'sameTargetPairs':same_target_pairs,'autoRegister':False}
    def load_risk_neighbors(self):
        if self.risk_neighbors is None:
            # Compute against the loaded snapshot; a stale risk list cannot
            # silently hide a newly added competitor.
            self.risk_neighbors={}
            for pair in self.risk_pairs()['pairs']:
                a,b=pair['dexNos']
                self.risk_neighbors.setdefault(a,set()).add(b)
                self.risk_neighbors.setdefault(b,set()).add(a)
        return self.risk_neighbors
    def identify(self,crop,topk=30,scorer=precise,extra_dex=(),*,expected_element,excluded_dex=()):
        if crop is None or crop.ndim!=3 or min(crop.shape[:2])<32:raise ValueError('invalid or incomplete crop')
        crop=cv2.resize(crop,(106,106),interpolation=cv2.INTER_AREA)
        gallery=self.attribute_indices(expected_element)
        # Audit-only exclusion must apply before ranking and to lookalikes.
        excluded=set(excluded_dex)
        if excluded:
            gallery=np.array([i for i in gallery if self.rows[int(i)]['dexNo'] not in excluded],dtype=np.intp)
        if not len(gallery):raise ValueError('empty comparison gallery')
        allowed=set(map(int,gallery))
        if topk<1:raise ValueError('invalid topk')
        extras={self.by_dex[n] for n in extra_dex}
        if not extras<=allowed:raise ValueError('extra candidate outside selected attribute or gacha')
        scores=self.rank(crop,gallery)
        if not np.isfinite(scores).all():raise ValueError('invalid score')
        # Attribute is fixed by the screenshot batch, not inferred from pixels.
        # Ordinary gacha is also fixed by the screenshot capture contract.
        score_by_index=dict(zip(gallery,scores))
        top=gallery[np.argsort(scores)[-min(topk,len(scores)):][::-1]]
        neighbors=self.load_risk_neighbors()
        indices=set(map(int,top))|extras
        # Force direct lookalike competitors into the precise comparison even
        # if retrieval missed them. No fixed graph can prove open-set safety.
        for j in list(indices):
            indices.update(self.by_dex[n] for n in neighbors.get(self.rows[j]['dexNo'],()) if self.by_dex[n] in allowed)
        result=[]
        for j in sorted(indices):
            row=self.rows[j];ref=self.reference(row)
            result.append({'dexNo':row['dexNo'],'element':row['element'],'acquisition':row['acquisition'],'terminalCandidates':row['terminalCandidates'],'mappingStatus':row['mappingStatus'],'coarse':float(score_by_index[j]),'precise':scorer(crop,ref)})
        result.sort(key=lambda x:(-x['precise'],-x['coarse'],x['dexNo']))
        return {'status':'experimental_review_only','autoRegister':False,'expectedElement':expected_element,'expectedAcquisition':'gacha','lookalikeDexNos':sorted(n for n in neighbors.get(result[0]['dexNo'],()) if self.by_dex[n] in allowed),'candidates':result}
    def identify_box(self,images,geometry,expected_count,expected_element,occlusions):
        crops,provenance,held,aligned=select_box_crops(images,geometry,expected_count,occlusions)
        result=self.identify_ordered(crops,expected_count,expected_element,capture_holds=held)
        for item,source in zip(result['results'],provenance):
            item['capture']=source
        result['capture']={'observations':aligned['observations'],'slots':len(crops),'occludedHolds':len(held),'alignments':aligned['alignments'],'rowPhases':aligned['rowPhases']}
        return result

    def identify_ordered(self,crops,expected_count,expected_element,*,capture_holds=()):
        # Explicit ordered mode: input is already de-duplicated icon crops in
        # game BOX order; count validation does not certify screenshot coverage.
        if expected_count!=len(crops) or not crops:raise ValueError('BOX count mismatch')
        holds=set(capture_holds)
        if holds!={i for i,crop in enumerate(crops) if crop is None}:raise ValueError('invalid or undeclared missing crop')
        gallery=[self.rows[int(i)] for i in self.attribute_indices(expected_element)]
        allowed={r['dexNo'] for r in gallery}
        results=[[] if i in holds else self.identify(crop,scorer=tile_score,expected_element=expected_element)['candidates'] for i,crop in enumerate(crops)]
        initial=ordered_proposals(results)
        weak_windows,consistent=anchor_ranges(results)
        windows,_=all_anchor_windows(results)
        expanded={};recovered={};evidence={}
        neighbors=self.load_risk_neighbors()
        for i,(lo,hi) in windows.items():
            if i in holds:continue
            ids=[r['dexNo'] for r in gallery if lo<=order_key(r)<=hi]
            # Retain earlier same-attribute candidates outside the interval. Full interval comparison,
            # limited to ordinary gacha. No threshold lowering on order.
            prior={r['dexNo']:r for r in results[i]}
            crop=cv2.resize(crops[i],(106,106),interpolation=cv2.INTER_AREA)
            for n in ids:
                if n in prior:continue
                row=self.rows[self.by_dex[n]]
                prior[n]={'dexNo':n,'element':row['element'],'acquisition':row['acquisition'],'terminalCandidates':row['terminalCandidates'],'mappingStatus':row['mappingStatus'],'coarse':None,'precise':tile_score(crop,self.reference(row))}
            results[i]=sorted(prior.values(),key=lambda r:(-r['precise'],r['dexNo']))
            expanded[i]=len(ids)
            evidence[i]=range_evidence(results[i],ids,(lo,hi))
            # Recover weak images at the recognition stage, not in the final
            # check. Compare the complete frozen interval plus prior rivals
            # and same-attribute lookalikes, using the alternate image mask.
            primary=results[i]
            tops=ranked(primary)
            if i in weak_windows and len(tops)>=2 and tops[0]['precise']<.85 and tops[0]['precise']-tops[1]['precise']>=.12:
                pool=set(prior)
                pool.update(n for k in list(pool) for n in neighbors.get(k,()) if n in allowed)
                alternate=[]
                for n in sorted(pool):
                    row=self.rows[self.by_dex[n]]
                    alternate.append({'dexNo':n,'element':row['element'],'acquisition':row['acquisition'],'terminalCandidates':row['terminalCandidates'],'mappingStatus':row['mappingStatus'],'precise':verify_weak_image(crop,self.reference(row))})
                passed=range_recovery(primary,alternate,(lo,hi),set(ids))
                recovered[i]={'passed':passed,'rangeSize':len(ids),'compared':len(pool),'bounds':[lo,hi],'initialTop':tops[0],'alternateTop':ranked(alternate)[:2]}
                if passed:
                    results[i]=alternate
                    evidence[i]=range_evidence(alternate,ids,(lo,hi))
        # Stage 3: leave-one-out bounds for EVERY slot, including initial passes.
        # Compare all interval references, all previous candidates (including
        # outside the interval), and their same-attribute ordinary-gacha lookalikes.
        # Freeze the stage-2 sequence so corrections cannot propagate.
        proposals=ordered_proposals(results)
        # Freeze image winners separately from sequence optimization and score gates.
        candidates=[p['imageTop'] for p in proposals]
        directions=directional_audit(candidates)
        for i,p in enumerate(proposals):
            ev=evidence.get(i)
            if ev is not None and not ev['rangeWinnerAgrees']:p['reasons'].append('range_image_disagreement')
            if not directions[i]['head'] or not directions[i]['tail']:p['reasons'].append('directional_order_conflict')
        # Only stage-2 image/sequence passes may constrain the final check.
        # Keep unresolved proposals for diagnostics, never as final anchors.
        final_anchors=[{**p,'proposal':None} if p['reasons'] else p for p in proposals]
        bounds=recheck_windows(final_anchors)
        checked=[]
        for i,(lo,hi) in enumerate(bounds):
            stage1={'candidate':candidates[i],'strictPass':not proposals[i]['reasons'],'rangeEvidence':evidence.get(i),'reasons':list(proposals[i]['reasons'])}
            if i in holds:
                item=recheck_result(proposals[i],[],(lo,hi),expected_element)
                item['reasons'].append('occluded_capture')
                item.update({'rangeSize':0,'compared':0,'passesExperimentalDoubleCheck':False,'stage1':stage1,'headTail':directions[i]})
                checked.append(item);continue
            domain={r['dexNo'] for r in gallery if lo<=order_key(r)<=hi}
            pool=domain|{r['dexNo'] for r in results[i]}
            pool.update(n for k in list(pool) for n in neighbors.get(k,()) if n in allowed)
            if not pool<=allowed:raise ValueError('candidate outside selected attribute or gacha')
            crop=cv2.resize(crops[i],(106,106),interpolation=cv2.INTER_AREA)
            verified=[]
            for n in sorted(pool):
                row=self.rows[self.by_dex[n]]
                verified.append({'dexNo':n,'element':row['element'],'acquisition':row['acquisition'],'terminalCandidates':row['terminalCandidates'],'mappingStatus':row['mappingStatus'],'precise':verify_score(crop,self.reference(row))})
            item=recheck_result(proposals[i],verified,(lo,hi),expected_element)
            item.update({'rangeSize':len(domain),'compared':len(pool)})
            if not consistent:
                item['reasons'].append('initial_anchor_conflict')
                item['passesExperimentalDoubleCheck']=False
            if may_retry_weak_image(item) and not recovered.get(i,{}).get('passed'):
                # Do not reuse the stage-2 recovery scorer as final evidence.
                # Compare exactly the SAME full candidate pool. No winner-only
                # rescoring, no removing stronger outside-range competitors.
                alternate=[]
                for row in verified:
                    n=row['dexNo']
                    alternate.append({**row,'precise':verify_weak_image(crop,self.reference(self.rows[self.by_dex[n]]))})
                item=apply_weak_image_retry(proposals[i],item,alternate,(lo,hi),expected_element)
            item['rangeRecovery']=recovered.get(i)
            item['stage1']=stage1
            item['headTail']=directions[i]
            checked.append(item)
        return {'status':'experimental_review_only','autoRegister':False,'expectedElement':expected_element,'expectedAcquisition':'gacha','gallerySize':len(gallery),'anchorOrderConsistent':consistent,'rangeSizes':expanded,'terminalRevision':getattr(self,'terminal_revision',None),'registrationReview':review_plan(checked,self.rows),'recognitionStages':{'candidateIdentified':sum(x is not None for x in candidates),'rangeWinnerAgrees':sum(x['rangeWinnerAgrees'] for x in evidence.values()),'rangeSeparated':sum(x['rangeSeparated'] for x in evidence.values()),'rangeSingletons':sum(x['singleCandidate'] for x in evidence.values()),'headTailConsistent':sum(x['head'] and x['tail'] for x in directions),'initialPasses':sum(not p['reasons'] for p in initial),'rangePasses':sum(not p['reasons'] for p in proposals),'rangeRecoveryAttempts':len(recovered),'rangeRecoveryPasses':sum(v['passed'] for v in recovered.values()),'finalPasses':sum(x['passesExperimentalDoubleCheck'] for x in checked)},'results':checked}
    def geometry_retrieval_audit(self):
        """Shadow-only experiment on labeled public reference crops.
        No changes to the live retrieval pool, score gates or registration.
        Test the effect of fewer transforms separately from the effect of
        fewer returned candidates. Source-derived geometry is not real BOX."""
        rects=list(variants(self.rect))
        base=np.asarray(self.rect,dtype=float);center=(base[:2]+base[2:])/2
        width=base[2]-base[0]
        priority=sorted(range(len(rects)),key=lambda i:(
            abs((rects[i][2]-rects[i][0])/width-1)
            +2*np.abs((rects[i][:2]+rects[i][2:])/2-center).sum(),i))
        profiles={'center':(5,5,115,115),'shifted':(13,3,119,109),'zoomed':(18,10,114,106)}
        budgets=sorted(set([6,15,30,len(rects)]))
        result={}
        for name,(x0,y0,x1,y1) in profiles.items():
            metrics={str(k):{'top1':0,'top6':0,'top15':0,'top30':0} for k in budgets}
            alignments={'scaleX':{},'scaleY':{},'offsetX':{},'offsetY':{}}
            tested=0;strong=0
            for element in ELEMENT_ORDER:
                gallery=self.attribute_indices(element)
                for j in np.unique(np.linspace(0,len(gallery)-1,min(20,len(gallery)),dtype=int)):
                    index=int(gallery[j]);ref=self.reference(self.rows[index])
                    q=cv2.resize(ref[y0:y1,x0:x1],(106,106),interpolation=cv2.INTER_AREA)
                    q[:18,:18]=0;q[-20:,-34:]=0
                    matrix=self.rank_matrix(q,gallery,rects)
                    if matrix.shape!=(len(rects),len(gallery)) or not np.isfinite(matrix).all():
                        raise ValueError('invalid shadow geometry ranking')
                    for k in budgets:
                        scores=matrix[priority[:k]].max(0)
                        # Stable dexNo tie-break matches browser ordering.
                        ranked=np.lexsort((np.array([self.rows[int(v)]['dexNo'] for v in gallery]),-scores))
                        position=int(np.flatnonzero(ranked==int(j))[0])+1
                        for top in (1,6,15,30):metrics[str(k)]['top'+str(top)]+=int(position<=top)
                    score,alignment=tile_score(q,ref,return_alignment=True)
                    if score>=.85 and alignment:
                        strong+=1
                        for key,value in alignment.items():
                            bin=f'{value:.2f}';a=alignments[key];a[bin]=a.get(bin,0)+1
                    tested+=1
            result[name]={'tested':tested,'strongKnownAlignments':strong,'retrieval':metrics,'alignmentHistograms':alignments}
        return {'kind':'public-source-derived-shadow','transformCount':len(rects),'profiles':result,'autoRegister':False}

    @staticmethod
    def final_value_sample(matches,verified,expected,omitted,element):
        """Counterfactuals on an identical, fully scored candidate pool.
        Single-crop audit only; no order/attribute inference or runtime change.
        All results are measured against the known source label, not consensus.
        """
        bounds=((-1,0),(5,0))
        p=ordered_proposals([matches])[0]
        leader=p['proposal']['dexNo'] if p['proposal'] else None
        correct=not omitted and leader==expected
        full=recheck_result(p,verified,bounds,element)
        full_pass=full['passesExperimentalDoubleCheck']
        normal={'first_only':not p['reasons'],'full_verify':full_pass}
        order=sorted(matches,key=lambda x:(-x['precise'],x['dexNo']))
        for k in (5,10,15):
            keep={x['dexNo'] for x in order[:k]}
            if order:keep.update(x['dexNo'] for x in order if order[0]['precise']-x['precise']<=.12)
            if leader is not None:keep.add(leader)
            # Python audit pool is already risk-expanded when supplied by
            # the caller; do not claim this is the exact browser policy.
            subset=[x for x in verified if x['dexNo'] in keep]
            normal[f'shortlist_{k}']=recheck_result(p,subset,bounds,element)['passesExperimentalDoubleCheck']
        for floor in (.84,.83,.82,.80):
            normal[f'full_floor_{floor:.2f}']=recheck_result(p,verified,bounds,element,floor=floor)['passesExperimentalDoubleCheck']
        return {'correct':correct,'fullPass':full_pass,'policies':normal,'fullReasons':full['reasons']}

    @staticmethod
    def record_final_value(stats,sample,after_retry):
        stats['tested']=stats.get('tested',0)+1
        full=sample['fullPass'];correct=sample['correct']
        policies={**sample['policies'],'full_with_existing_retry':after_retry}
        for label,passed in policies.items():
            row=stats.setdefault('policies',{}).setdefault(label,{'correct':0,'wrong':0,'held':0,'newWrongVsFull':0,'newCorrectVsFull':0,'lostCorrectVsFull':0})
            row['correct' if passed and correct else 'wrong' if passed else 'held']+=1
            row['newWrongVsFull']+=int(passed and not correct and not full)
            row['newCorrectVsFull']+=int(passed and correct and not full)
            row['lostCorrectVsFull']+=int(not passed and correct and full)
        for reason in sample['fullReasons']:
            d=stats.setdefault('fullRejectionReasons',{}).setdefault(reason,{'correctCandidate':0,'wrongCandidate':0})
            d['correctCandidate' if correct else 'wrongCandidate']+=1

    def record_initial_pool(self,stats,matches,expected,omitted):
        # Compare coarse retrieval cutoffs, not precision-score cutoffs.
        # Only existing scores are used. Risk neighbors are retained.
        order=sorted(matches,key=lambda x:(-x['coarse'],x['dexNo']))
        neighbors=self.load_risk_neighbors()
        base=ordered_proposals([matches])[0]
        base_id=base['proposal']['dexNo'] if base['proposal'] else None
        base_pass=not base['reasons']
        for k in (5,10,15):
            keep={x['dexNo'] for x in order[:k]}
            for n in list(keep):keep.update(neighbors.get(n,()))
            subset=[x for x in matches if x['dexNo'] in keep]
            first=ordered_proposals([subset])[0]
            for mode in ('fixed','adaptive'):
                fallback=mode=='adaptive' and bool(first['reasons'])
                used=matches if fallback else subset
                p=base if fallback else first
                pred=p['proposal']['dexNo'] if p['proposal'] else None
                passed=not p['reasons']
                correct=not omitted and pred==expected
                a=stats.setdefault(f'{k}_{mode}',{'tested':0,'full':0,'compared':0,'fallback':0,'correct':0,'wrong':0,'held':0,'winnerChanges':0,'newWrong':0,'lostCorrect':0,'expectedMissing':0})
                a['tested']+=1;a['full']+=len(matches);a['compared']+=len(used);a['fallback']+=int(fallback and len(subset)<len(matches))
                a['correct' if passed and correct else 'wrong' if passed else 'held']+=1
                a['winnerChanges']+=int(pred!=base_id)
                a['newWrong']+=int(passed and not correct and not (base_pass and (omitted or base_id!=expected)))
                a['lostCorrect']+=int(not (passed and correct) and base_pass and not omitted and base_id==expected)
                a['expectedMissing']+=int(not omitted and not any(x['dexNo']==expected for x in used))

    def lookalike_shadow_audit(self):
        """Explicit hard negatives, including identical registration targets.
        Public source-derived crops only; no change to runtime risk graph."""
        graph=self.risk_pairs()
        pairs=[]
        for kind,group in [('same_target',graph['sameTargetPairs']),('different_target',graph['pairs'])]:
            for pair in group:
                a,b=pair['dexNos'];ra,rb=(self.rows[self.by_dex[n]] for n in (a,b))
                if ra['element']!=rb['element'] or ra['acquisition']!='gacha' or rb['acquisition']!='gacha':continue
                pairs.append((kind,a,b))
        stats={};final_value={};initial_pool={};details=[];local_gates=((.50,65),(.60,55),(.70,45));
        for kind,a,b in pairs:
            for n,rival in ((a,b),(b,a)):
                row=self.rows[self.by_dex[n]];element=row['element']
                ref=self.reference(row);rival_row=self.rows[self.by_dex[rival]];rival_ref=self.reference(rival_row)
                # Device-like alignment and fixed occlusions, not actual game screenshots.
                coords=np.arange(106,dtype=np.float32)+.5
                mx,my=np.meshgrid(coords*1.15-1.7,coords*1.13-.5)
                q=cv2.remap(ref,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
                q[:18,:18]=0;q[-20:,-34:]=0
                for omitted in (False,True):
                    label=kind+('_omitted' if omitted else '_known')
                    m=stats.setdefault(label,{'tested':0,'rivalAlreadyRetrieved':0,'baseCorrect':0,'baseWrong':0,'baseHeld':0,'forcedCorrect':0,'forcedWrong':0,'forcedHeld':0,'changedIdentity':0,'changedDecision':0,'newWrong':0})
                    matches=self.identify(q,scorer=tile_score,expected_element=element,excluded_dex=(n,) if omitted else ())['candidates']
                    if omitted and any(x['dexNo']==n for x in matches):raise ValueError('hard negative exclusion leaked')
                    present=any(x['dexNo']==rival for x in matches)
                    m['rivalAlreadyRetrieved']+=int(present)
                    verified=[{**x,'precise':verify_score(q,self.reference(self.rows[self.by_dex[x['dexNo']]]))} for x in matches]
                    def decide(initial,second):
                        proposal=ordered_proposals([initial])[0]
                        item=recheck_result(proposal,second,((-1,0),(5,0)),element)
                        if may_retry_weak_image(item):
                            retry=[{**x,'precise':verify_weak_image(q,self.reference(self.rows[self.by_dex[x['dexNo']]]))} for x in second]
                            item=apply_weak_image_retry(proposal,item,retry,((-1,0),(5,0)),element)
                        return (item['proposal']['dexNo'] if item['proposal'] else None,item['passesExperimentalDoubleCheck'])
                    self.record_initial_pool(initial_pool.setdefault(label,{}),matches,n,omitted)
                    base=decide(matches,verified)
                    sample=self.final_value_sample(matches,verified,n,omitted,element)
                    self.record_final_value(final_value.setdefault(label,{}),sample,base[1])
                    if present:forced=base
                    else:
                        extra={'dexNo':rival,'element':element,'acquisition':rival_row['acquisition'],'terminalCandidates':rival_row['terminalCandidates'],'mappingStatus':rival_row['mappingStatus']}
                        forced=decide(matches+[{**extra,'precise':tile_score(q,rival_ref)}],verified+[{**extra,'precise':verify_score(q,rival_ref)}])
                    m['tested']+=1
                    for prefix,(pred,passed) in [('base',base),('forced',forced)]:
                        m[prefix+('Correct' if passed and pred==n and not omitted else 'Wrong' if passed else 'Held')]+=1
                    m['changedIdentity']+=int(base[0]!=forced[0]);m['changedDecision']+=int(base[1]!=forced[1])
                    m['newWrong']+=int(forced[1] and (omitted or forced[0]!=n) and not (base[1] and (omitted or base[0]!=n)))
                    # Evaluate only the candidate the baseline would accept.
                    # The omitted reference is never accessed by this gate.
                    if base[1]:
                        candidate=self.reference(self.rows[self.by_dex[base[0]]]);d=local_detail_evidence(q,candidate)
                        correct=not omitted and base[0]==n
                        details.append({'profile':label,'expectedDexNo':n,'candidateDexNo':base[0],'correct':correct,'detail':d})
                        for c,rms in local_gates:
                            g=m.setdefault('detailGates',{}).setdefault(f'{c:.2f}/{rms}',{'correct':0,'wrong':0,'held':0})
                            passed=d is not None and d['secondWorstCorr']>=c and d['secondWorstRms']<=rms
                            g['correct' if passed and correct else 'wrong' if passed else 'held']+=1
        return {'kind':'source-derived-hard-negative-shadow','pairCount':len(pairs),'profiles':stats,'initialPoolAudit':initial_pool,'finalValueAudit':final_value,'acceptedDetailEvidence':details,'autoRegister':False}

    def known_reference_audit(self,omit_correct=False,profile='center'):
        """Deterministic known-label image trials, not real BOX screenshots.
        Check actual retrieval and both image scorers with degraded source icons.
        No ordering claims: this audit tests individual crops, not BOX extraction.
        """
        if profile not in ('center','device-scale-shadow'):raise ValueError('unknown audit profile')
        trials=[];band_trials=[];fine_trials=[];final_value={};initial_pool={}
        per_element=20 if profile=='center' else 5
        for element in ELEMENT_ORDER:
            gallery=self.attribute_indices(element)
            positions=np.unique(np.linspace(0,len(gallery)-1,min(per_element,len(gallery)),dtype=int))
            for j in positions:
                row=self.rows[int(gallery[j])]
                n=row['dexNo'];ref=self.reference(row)
                # Fixed resampling, mild JPEG compression and simulated corner
                # occlusion. Source-derived labels are known, but image-domain
                # realism and independent real-BOX accuracy are not implied.
                if profile=='center':
                    crop=cv2.resize(ref[5:115,5:115],(70,70),interpolation=cv2.INTER_AREA)
                else:
                    # Approximate the aggregate device-observed geometry, not
                    # the actual game renderer. Include less common scales and
                    # translations; use replicated edges beyond the reference.
                    sx,sy,dx,dy=((1.15,1.13,-1.2,0.),(1.15,1.13,0.,1.2),(1.10,1.09,1.2,-1.2),(1.06,1.07,-2.4,2.4),(1.19,1.18,0.,-1.2))[len(trials)%5]
                    coords=np.arange(106,dtype=np.float32)+.5
                    mx,my=np.meshgrid(coords*sx+dx-.5,coords*sy+dy-.5)
                    warped=cv2.remap(ref,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
                    crop=cv2.resize(warped,(70,70),interpolation=cv2.INTER_AREA)
                crop[:12,:12]=0;crop[-13:,-24:]=0
                ok,encoded=cv2.imencode('.jpg',crop,[cv2.IMWRITE_JPEG_QUALITY,75])
                if not ok:raise ValueError('audit encoding failed')
                crop=cv2.imdecode(encoded,cv2.IMREAD_COLOR)
                matches=self.identify(crop,scorer=tile_score,expected_element=element,excluded_dex=(n,) if omit_correct else ())['candidates']
                if omit_correct and any(x['dexNo']==n for x in matches):raise ValueError('excluded reference leaked')
                if any(x['element']!=element or x['acquisition']!='gacha' for x in matches):
                    raise ValueError('audit gallery leak')
                q=cv2.resize(crop,(106,106),interpolation=cv2.INTER_AREA)
                verified=[{**x,'precise':verify_score(q,self.reference(self.rows[self.by_dex[x['dexNo']]]))} for x in matches]
                p=ordered_proposals([matches])[0]
                item=recheck_result(p,verified,((-1,0),(5,0)),element)
                if may_retry_weak_image(item):
                    alt=[{**x,'precise':verify_weak_image(q,self.reference(self.rows[self.by_dex[x['dexNo']]]))} for x in verified]
                    item=apply_weak_image_retry(p,item,alt,((-1,0),(5,0)),element)
                predicted=item['proposal']['dexNo'] if item['proposal'] else None
                self.record_initial_pool(initial_pool,matches,n,omit_correct)
                sample=self.final_value_sample(matches,verified,n,omit_correct,element)
                self.record_final_value(final_value,sample,item['passesExperimentalDoubleCheck'])
                # Only on weak absolute image evidence, never rescue a
                # different identity, a missing proposal, or ambiguous margin.
                # Keep the complete original competitor pool on a possible pass.
                if profile=='device-scale-shadow' and not item['passesExperimentalDoubleCheck'] and item['reasons']==['second_weak_image'] and predicted is not None and item['secondImageTop'] and item['secondImageTop']['dexNo']==predicted:
                    target=self.reference(self.rows[self.by_dex[predicted]])
                    target_score=fine_verify(q,target)
                    recovered=False;compared=1;gap=None
                    if target_score>=.85:
                        competitors=[fine_verify(q,self.reference(self.rows[self.by_dex[x['dexNo']]])) for x in verified if x['dexNo']!=predicted]
                        compared+=len(competitors);gap=target_score-max(competitors) if competitors else None
                        recovered=gap is not None and gap>=.12
                    fine_trials.append({'expectedDexNo':n,'candidateDexNo':predicted,'correct':not omit_correct and predicted==n,'targetScore':target_score,'margin':gap,'compared':compared,'recovered':recovered})
                trials.append({'element':element,'expectedDexNo':n,'predictedDexNo':predicted,'retrieved':any(x['dexNo']==n for x in matches),'passed':item['passesExperimentalDoubleCheck'],'correct':predicted==n,'reasons':item['reasons']})
                # Shadow restricted-scale experiment on the identical complete
                # candidate pool. No runtime change or threshold override.
                refs={x['dexNo']:self.reference(self.rows[self.by_dex[x['dexNo']]]) for x in matches}
                narrow=[{**x,'precise':tile_score(q,refs[x['dexNo']],scale_band=PREFERRED_BAND)} for x in matches]
                checked=[{**x,'precise':verify_score(q,refs[x['dexNo']],scale_band=PREFERRED_BAND)} for x in matches]
                bp=ordered_proposals([narrow])[0]
                bi=recheck_result(bp,checked,((-1,0),(5,0)),element)
                if may_retry_weak_image(bi):
                    ba=[{**x,'precise':verify_weak_image(q,refs[x['dexNo']],scale_band=PREFERRED_BAND)} for x in checked]
                    bi=apply_weak_image_retry(bp,bi,ba,((-1,0),(5,0)),element)
                bn=bi['proposal']['dexNo'] if bi['proposal'] else None
                band_trials.append({'expectedDexNo':n,'predictedDexNo':bn,'passed':bi['passesExperimentalDoubleCheck'],'correct':bn==n,'fullPredictedDexNo':predicted,'fullPassed':item['passesExperimentalDoubleCheck']})
        result={'kind':'source-derived-single-crop','correctReferenceOmitted':omit_correct,'tested':len(trials),'galleryCounts':{e:len(self.by_element[e]) for e in ELEMENT_ORDER},'correctPasses':sum(x['passed'] and x['correct'] for x in trials),'incorrectPasses':sum(x['passed'] and not x['correct'] for x in trials),'held':sum(not x['passed'] for x in trials),'trials':trials,'autoRegister':False}
        result['preferredBandAudit']={'kind':'source-derived-shadow','band':list(PREFERRED_BAND),'tested':len(band_trials),'correctReferenceOmitted':omit_correct,'correctPasses':sum(x['passed'] and x['correct'] for x in band_trials),'incorrectPasses':sum(x['passed'] and not x['correct'] for x in band_trials),'held':sum(not x['passed'] for x in band_trials),'changedIdentity':sum(x['predictedDexNo']!=x['fullPredictedDexNo'] for x in band_trials),'changedDecision':sum(x['passed']!=x['fullPassed'] for x in band_trials),'newIncorrectPasses':sum(x['passed'] and (omit_correct or not x['correct']) and not (x['fullPassed'] and (omit_correct or x['fullPredictedDexNo']!=x['expectedDexNo'])) for x in band_trials),'trials':band_trials,'autoRegister':False}
        result['profile']=profile;result['preferredBandAudit']['profile']=profile;result['finalValueAudit']=final_value;result['initialPoolAudit']=initial_pool
        if profile=='device-scale-shadow':result['fineAlignmentShadow']={'attempted':len(fine_trials),'correctRecovery':sum(x['recovered'] and x['correct'] for x in fine_trials),'wrongRecovery':sum(x['recovered'] and not x['correct'] for x in fine_trials),'trials':fine_trials}
        if not omit_correct and profile=='center':result['geometryAudit']=self.geometry_retrieval_audit()
        return result

    def missing_reference_audit(self,threshold=.94,margin=.20):
        # Closed gallery cannot prove open-set safety. Remove each exact answer
        # from the competing gallery to count high-confidence impostor matches.
        hits=[];n=len(self.rows)
        for i in range(0,n,128):
            j=min(i+128,n);x=self.raw[i:j]
            ms=np.maximum(self.sq[i:j,None]+self.sq[None,:]-2*(x@self.raw.T)/x.shape[1],0)
            sc=.7*(self.ref[i:j]@self.ref.T)+.3*(self.ref2[i:j]@self.ref2.T)-.15*np.sqrt(ms)/75
            sc[np.arange(j-i),np.arange(i,j)]=-np.inf
            ix=np.argsort(sc,axis=1)[:,-2:][:,::-1]
            for k,(a,b) in enumerate(ix):
                s=float(sc[k,a]);d=float(sc[k,a]-sc[k,b])
                if s>=threshold and d>=margin:
                    original,other=self.rows[i+k],self.rows[a]
                    q=cv2.resize(self.reference(original),(106,106),interpolation=cv2.INTER_LINEAR)
                    p=precise(q,self.reference(other))
                    hits.append({'missingDexNo':original['dexNo'],'impostorDexNo':other['dexNo'],'score':s,'margin':d,'differentTargets':original['terminalCandidates']!=other['terminalCandidates'],'sameElement':original['element']==other['element'],'precise':p})
        return {'tested':n,'threshold':threshold,'margin':margin,'impostors':hits,'autoRegister':False}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('index',type=Path);parser.add_argument('crops',nargs='*',type=Path)
    parser.add_argument('--missing-reference-audit',action='store_true')
    parser.add_argument('--risk-pairs',action='store_true')
    parser.add_argument('--mapping-audit',action='store_true')
    parser.add_argument('--known-reference-audit',action='store_true')
    parser.add_argument('--unknown-reference-audit',action='store_true')
    parser.add_argument('--ordered',action='store_true')
    parser.add_argument('--box-config',type=Path,help='JSON containing geometry (first_y null for automatic phase) and per-image occlusions; positional paths are ordered BOX screenshots')
    parser.add_argument('--expected-count',type=int)
    parser.add_argument('--attribute',choices=list(ELEMENT_ORDER),help='Required for crop recognition; only ordinary gacha of this attribute is searched')
    args=parser.parse_args()
    if (args.ordered or args.box_config or args.crops) and args.attribute is None:parser.error('--attribute is required for crop recognition')
    if args.box_config and (args.ordered or args.missing_reference_audit or args.risk_pairs or args.known_reference_audit or args.unknown_reference_audit):parser.error('--box-config is a separate recognition mode')
    if (args.box_config or args.ordered) and (not args.expected_count or not args.crops):parser.error('ordered BOX modes require images and a positive --expected-count')
    index=Index(args.index)
    try:
        if args.missing_reference_audit:print(json.dumps(index.missing_reference_audit(),ensure_ascii=False))
        if args.risk_pairs:
            audit=index.risk_pairs()
            print(json.dumps(audit,ensure_ascii=False))
            import sys
            print('Same-target lookalikes:',len(audit['sameTargetPairs']),'same-attribute gacha:',sum(x['sameElement'] and x['bothGacha'] for x in audit['sameTargetPairs']),file=sys.stderr)
        if args.mapping_audit:print(json.dumps(audit_catalog(index.rows),ensure_ascii=False))
        if args.known_reference_audit:
            # Exercise both kinds of counterfactual before using the audit.
            synthetic=[{'dexNo':101,'element':'火','precise':.94},{'dexNo':102,'element':'火','precise':.30}]
            secondary=[{**synthetic[0],'precise':.83},synthetic[1]]
            value={}
            for omitted in (False,True):
                case=index.final_value_sample(synthetic,secondary,101,omitted,'火')
                assert case['policies']['first_only'] and not case['fullPass']
                assert case['policies']['full_floor_0.83']
                index.record_final_value(value,case,False)
            assert value['policies']['first_only']['newWrongVsFull']==1
            assert value['policies']['first_only']['newCorrectVsFull']==1
            assert value['policies']['full_verify']['held']==2
            print('Final verifier counterfactual oracle passed',file=__import__('sys').stderr)
            audit=index.known_reference_audit()
            print(json.dumps(audit,ensure_ascii=False))
            import sys
            print('Geometry retrieval shadow:',json.dumps(audit['geometryAudit'],ensure_ascii=False,separators=(',',':')),file=sys.stderr)
            print('Initial pool known:',json.dumps(audit['initialPoolAudit'],ensure_ascii=False),file=sys.stderr)
            print('Final verifier value known:',json.dumps(audit['finalValueAudit'],ensure_ascii=False),file=sys.stderr)
            print('Preferred scale band known shadow:',json.dumps({k:v for k,v in audit['preferredBandAudit'].items() if k!='trials'}),file=sys.stderr)
            device=index.known_reference_audit(profile='device-scale-shadow')
            print('Device-scale known shadow:',json.dumps({'full':{k:v for k,v in device.items() if k not in ('trials','preferredBandAudit')},'band':{k:v for k,v in device['preferredBandAudit'].items() if k!='trials'}}),file=sys.stderr)
            print('Hard-negative shadow:',json.dumps(index.lookalike_shadow_audit(),ensure_ascii=False),file=sys.stderr)
        if args.unknown_reference_audit:
            audit=index.known_reference_audit(omit_correct=True)
            print(json.dumps(audit,ensure_ascii=False))
            import sys
            print('Initial pool unknown:',json.dumps(audit['initialPoolAudit'],ensure_ascii=False),file=sys.stderr)
            print('Final verifier value unknown:',json.dumps(audit['finalValueAudit'],ensure_ascii=False),file=sys.stderr)
            print('Preferred scale band unknown shadow:',json.dumps({k:v for k,v in audit['preferredBandAudit'].items() if k!='trials'}),file=sys.stderr)
            device=index.known_reference_audit(omit_correct=True,profile='device-scale-shadow')
            print('Device-scale unknown shadow:',json.dumps({'full':{k:v for k,v in device.items() if k not in ('trials','preferredBandAudit')},'band':{k:v for k,v in device['preferredBandAudit'].items() if k!='trials'}}),file=sys.stderr)
        if args.box_config:
            config=json.loads(args.box_config.read_text())
            g=Geometry(**config['geometry'])
            images=[cv2.imread(str(p)) for p in args.crops]
            print(json.dumps(index.identify_box(images,g,args.expected_count,args.attribute,config['occlusions']),ensure_ascii=False))
        elif args.ordered:
            print(json.dumps(index.identify_ordered([cv2.imread(str(p)) for p in args.crops],args.expected_count,args.attribute),ensure_ascii=False))
        else:
            for p in args.crops:print(json.dumps({'input':str(p),**index.identify(cv2.imread(str(p)),expected_element=args.attribute)},ensure_ascii=False))
    finally:index.close()
