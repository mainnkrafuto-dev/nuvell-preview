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

def precise(q,ref):
    # Compare the central patch at alternative scales/positions. Full precision
    # score is not probability, and is not independent proof of identity.
    t=q[20:65,30:78];best=-1.
    for scale in np.arange(.8,1.401,.05):
        p=cv2.resize(t,None,fx=scale,fy=scale,interpolation=cv2.INTER_LINEAR)
        h,w=p.shape[:2]; canvas=ref[8:-8,8:-8]
        if h>canvas.shape[0] or w>canvas.shape[1]:continue
        co=cv2.matchTemplate(canvas,p,cv2.TM_CCOEFF_NORMED)
        flat=co.ravel();k=min(3,len(flat))
        for ind in np.argpartition(flat,-k)[-k:]:
            yy,xx=np.unravel_index(ind,co.shape)
            b=canvas[yy:yy+h,xx:xx+w].astype(np.float32)
            d=np.sqrt(((p.astype(np.float32)-b)**2).mean())
            best=max(best,float(co[yy,xx]-.10*d/75))
    return best

class Index:
    def __init__(self,root):
        self.root=Path(root)
        m=json.loads((self.root/'manifest.json').read_text())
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
        self.archive=zipfile.ZipFile(self.root/m['referenceArchive'])
        if set(self.archive.namelist())!={f"{r['dexNo']}.webp" for r in self.rows}:raise ValueError('reference coverage mismatch')
    def close(self):self.archive.close()
    def rank(self,crop):
        im=Image.fromarray(cv2.cvtColor(crop,cv2.COLOR_BGR2RGB))
        w,h=im.size
        q=np.stack([np.asarray(im.crop(tuple(round(x*(w if i%2==0 else h)) for i,x in enumerate(v))).resize((12,12),Image.Resampling.BILINEAR),dtype=np.float32) for v in variants(self.rect)])
        x=vector(q,MASK); y=vector(q,INNER)
        co=norm(x)@self.ref.T; co2=norm(y)@self.ref2.T
        ms=np.maximum((x*x).mean(1)[:,None]+self.sq[None,:]-2*(x@self.raw.T)/x.shape[1],0)
        return (.7*co+.3*co2-.15*np.sqrt(ms)/75).max(0)
    def identify(self,crop,topk=30):
        if crop is None or crop.ndim!=3 or min(crop.shape[:2])<32:raise ValueError('invalid or incomplete crop')
        crop=cv2.resize(crop,(106,106),interpolation=cv2.INTER_AREA)
        scores=self.rank(crop)
        if not np.isfinite(scores).all():raise ValueError('invalid score')
        # No destructive attribute/acquisition filter: competitors outside the
        # expected group can expose wrong assumptions. Never treat top-k as proof.
        top=np.argsort(scores)[-min(topk,len(scores)):][::-1]
        result=[]
        for j in top:
            row=self.rows[j];data=self.archive.read(f"{row['dexNo']}.webp")
            if hashlib.sha256(data).hexdigest()!=row['imageSha256']:raise ValueError('reference digest mismatch')
            ref=cv2.imdecode(np.frombuffer(data,np.uint8),cv2.IMREAD_COLOR)
            if ref is None:raise ValueError('invalid reference image')
            ref=cv2.resize(ref,(120,120),interpolation=cv2.INTER_AREA)
            result.append({'dexNo':row['dexNo'],'element':row['element'],'acquisition':row['acquisition'],'terminalCandidates':row['terminalCandidates'],'mappingStatus':row['mappingStatus'],'coarse':float(scores[j]),'precise':precise(crop,ref)})
        result.sort(key=lambda x:(-x['precise'],-x['coarse'],x['dexNo']))
        return {'status':'experimental_review_only','autoRegister':False,'candidates':result}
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
                    hits.append({'missingDexNo':original['dexNo'],'impostorDexNo':other['dexNo'],'score':s,'margin':d,'differentTargets':original['terminalCandidates']!=other['terminalCandidates']})
        return {'tested':n,'threshold':threshold,'margin':margin,'impostors':hits,'autoRegister':False}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('index',type=Path);parser.add_argument('crops',nargs='*',type=Path)
    parser.add_argument('--missing-reference-audit',action='store_true')
    args=parser.parse_args();index=Index(args.index)
    try:
        if args.missing_reference_audit:print(json.dumps(index.missing_reference_audit(),ensure_ascii=False))
        for p in args.crops:print(json.dumps({'input':str(p),**index.identify(cv2.imread(str(p)))},ensure_ascii=False))
    finally:index.close()
