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
            fire=index.attribute_indices('火')
            chosen=[int(fire[i]) for i in np.linspace(0,len(fire)-1,5,dtype=int)]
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
                info=write(out,f"{s['key']}-{i//64}.rgb.gz",gzip.compress(raw,compresslevel=6,mtime=0))
                blocks[s['key']].append({**info,'dexNos':[r['dexNo'] for r in group],'rawBytes':len(raw)})
        if not shards:raise ValueError('empty browser pack')
        catalog={**original,'shards':[{k:v for k,v in s.items() if k!='rows'} for s in shards]}
        manifest={'schema':1,'terminalRevision':original['terminalRevision'],'index':catalog,'metadata':meta,'risk':risks,'shards':shards,'blocks':blocks}
        js(out,'manifest.json',manifest)
        if fixture:
            chosen=sorted(rows,key=lambda r:-r['dexNo'])
            # 3 slots, including a duplicate and a missing observation.
            ref=index.reference(chosen[1])
            q=cv2.resize(ref[5:115,5:115],(106,106),interpolation=cv2.INTER_AREA)
            rgb=cv2.cvtColor(q,cv2.COLOR_BGR2RGB)
            js(out,'fixture.json',{'dexNo':chosen[1]['dexNo'],'revision':original['terminalRevision'],'rgb':rgb.ravel().tolist()})
        print('Browser asset pack:',len(rows),'metadata rows;',sum(s['count'] for s in shards),'gacha reference images;',sum(b['bytes'] for group in blocks.values() for b in group),'compressed RGB bytes')
    finally:index.close()
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('index',type=Path);p.add_argument('out',type=Path);p.add_argument('--fixture',action='store_true');a=p.parse_args();package(a.index,a.out,a.fixture)
