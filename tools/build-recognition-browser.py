"""Package public recognition references for local browser inference.
Only generated test artifacts; no player images or ownership."""
import argparse
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import cv2
import numpy as np
spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def write(out,name,data):
    (out/name).write_bytes(data)
    return {'path':name,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}
def js(out,name,value):
    return write(out,name,json.dumps(value,ensure_ascii=False,separators=(',',':')).encode())
def filtered(raw):
    """Lossless byte predictors per RGB scanline; no browser image decoder."""
    arr=np.frombuffer(raw,np.uint8).reshape(-1,120,360)
    left=np.zeros_like(arr);left[:,:,3:]=arr[:,:,:-3]
    up=np.zeros_like(arr);up[:,1:,:]=arr[:,:-1,:]
    candidates=np.stack([arr,arr-left,arr-up])
    costs=np.minimum(candidates.astype(np.int16),256-candidates.astype(np.int16)).sum(axis=-1)
    choice=costs.argmin(axis=0)
    selected=np.take_along_axis(candidates,choice[None,:,:,None],axis=0)[0]
    result=np.concatenate([choice[:,:,None].astype(np.uint8),selected],axis=-1).tobytes()
    # Independent decoder verification before packaging.
    recovered=np.frombuffer(result,np.uint8).reshape(-1,120,361)
    out=np.empty_like(arr)
    for y in range(120):
        for i in range(len(arr)):
            mode=int(recovered[i,y,0]);row=recovered[i,y,1:]
            if mode==0:out[i,y]=row
            elif mode==1:out[i,y]=np.cumsum(row.reshape(120,3),axis=0,dtype=np.uint32).astype(np.uint8).reshape(360)
            elif mode==2:out[i,y]=row+(out[i,y-1] if y else 0)
            else:raise ValueError('invalid predictor')
    assert out.tobytes()==raw
    return result

def package(root,out,fixture=False):
    index=m.Index(root)
    try:
        original=json.loads((root/'manifest.json').read_text())
        risk=json.loads((root/'lookalike-pairs.json').read_text())
        if not original.get('terminalRevision'):raise ValueError('missing revision')
        out.mkdir(parents=True,exist_ok=True)
        rows=index.rows
        if fixture:
            # Small real-reference gallery for browser execution smoke tests.
            chosen=[]
            for element in ('火','水','木','光','闇'):
                group=index.attribute_indices(element)
                chosen.extend(int(group[i]) for i in np.linspace(0,len(group)-1,5,dtype=int))
            rows=[index.rows[i] for i in chosen]
        allowed={r['dexNo'] for r in rows}
        pairs=[p['dexNos'] for p in risk['pairs'] if set(p['dexNos'])<=allowed]
        meta=js(out,'rows.json',rows);risks=js(out,'risk.json',pairs)
        shards=[];blocks={}
        for s in original['shards']:
            if not s['key'].endswith('-gacha'):continue
            source=json.loads((root/s['metadata']).read_text())
            data=(root/s['features']).read_bytes()
            if hashlib.sha256(data).hexdigest()!=s['sha256']:raise ValueError('feature digest mismatch')
            selected=[r for r in source if r['dexNo'] in allowed]
            if not selected:continue
            features=b''.join(data[r['offset']:r['offset']+1296] for r in selected)
            local=[{**r,'offset':i*1296} for i,r in enumerate(selected)]
            f=write(out,s['key']+'.bin',features)
            shard={**s,'count':len(local),'sha256':f['sha256'],'features':f['path'],'rows':local}
            shards.append(shard);blocks[s['key']]=[]
            for i in range(0,len(local),64):
                group=local[i:i+64]
                raw=b''.join(cv2.cvtColor(index.reference(r),cv2.COLOR_BGR2RGB).tobytes() for r in group)
                assert len(raw)==len(group)*120*120*3
                original_packed=gzip.compress(raw,compresslevel=6,mtime=0)
                delta=filtered(raw)
                predicted=gzip.compress(delta,compresslevel=6,mtime=0)
                packed,codec=(predicted,'rgb-predict-v1') if len(predicted)<len(original_packed) else (original_packed,'rgb-raw-v1')
                # Content-addressed blocks are immutable across catalog revisions.
                digest=hashlib.sha256(packed).hexdigest()
                info=write(out,f"{s['key']}-{digest[:24]}.rgb.gz",packed)
                blocks[s['key']].append({**info,'dexNos':[r['dexNo'] for r in group],'rawBytes':len(raw),'codec':codec,'encodedBytes':len(delta) if codec=='rgb-predict-v1' else len(raw),'rawSha256':hashlib.sha256(raw).hexdigest(),'baselineBytes':len(original_packed)})
        if not shards:raise ValueError('empty browser pack')
        catalog={**original,'shards':[{k:v for k,v in s.items() if k!='rows'} for s in shards]}
        manifest={'schema':1,'terminalRevision':original['terminalRevision'],'index':catalog,'metadata':meta,'risk':risks,'shards':shards,'blocks':blocks}
        js(out,'manifest.json',manifest)
        if fixture:
            chosen=sorted([r for r in rows if r['element']=='火'],key=lambda r:-r['dexNo'])
            # 3 slots, including a duplicate and a missing observation.
            ref=index.reference(chosen[1])
            q=cv2.resize(ref[5:115,5:115],(106,106),interpolation=cv2.INTER_AREA)
            rgb=cv2.cvtColor(q,cv2.COLOR_BGR2RGB)
            js(out,'fixture.json',{'dexNo':chosen[1]['dexNo'],'revision':original['terminalRevision'],'rgb':rgb.ravel().tolist()})
            # Real public reference artwork in a synthetic scroll viewport.
            # No player screenshots. Duplicate instances and attribute transitions.
            screenshot=np.full((1536,707,3),25,np.uint8)
            expected=[]
            colors={'火':(8,15,245),'水':(240,130,10),'木':(15,245,10),'光':(10,160,240),'闇':(220,25,150)}
            for element in colors:
                r=sorted([r for r in rows if r['element']==element],key=lambda r:-r['dexNo'])[1]
                q=cv2.resize(index.reference(r)[5:115,5:115],(106,106),interpolation=cv2.INTER_AREA)
                cv2.circle(q,(17,18),14,colors[element],-1)
                for _ in range(7):
                    k=len(expected);x=(40,168,296,424,552)[k%5];y=465+round(k//5*125.9)
                    screenshot[y:y+106,x:x+106]=q;expected.append(r['dexNo'])
            cv2.imwrite(str(out/'fixture-screen.png'),screenshot)
            js(out,'fixture-screen.json',{'revision':original['terminalRevision'],'expected':expected})
        print('Browser pack raw-gzip baseline:',sum(b['baselineBytes'] for group in blocks.values() for b in group),'bytes')
        print('Browser asset pack:',len(rows),'metadata rows;',sum(s['count'] for s in shards),'gacha reference images;',sum(b['bytes'] for group in blocks.values() for b in group),'compressed RGB bytes')
    finally:index.close()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('index',type=Path);p.add_argument('out',type=Path);p.add_argument('--fixture',action='store_true');a=p.parse_args();package(a.index,a.out,a.fixture)
