"""Public-reference-only Python/browser parity fixtures. No player images."""
import importlib.util
import json
from pathlib import Path
import sys
import cv2
import numpy as np
from PIL import Image
spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
root=Path(sys.argv[1]);index=m.Index(root)
try:
    tests=[]
    for element in m.ELEMENT_ORDER:
        ids=index.attribute_indices(element)
        for k in np.linspace(0,len(ids)-1,2,dtype=int):
            row=index.rows[int(ids[k])]
            ref=index.reference(row)
            crop=cv2.resize(ref[5:115,5:115],(106,106),interpolation=cv2.INTER_AREA)
            crop[:12,:12]=0;crop[-13:,-24:]=0
            rgb=cv2.cvtColor(crop,cv2.COLOR_BGR2RGB)
            im=Image.fromarray(rgb);w,h=im.size
            features=[np.asarray(im.crop(tuple(round(x*(w if i%2==0 else h)) for i,x in enumerate(v))).resize((12,12),Image.Resampling.BILINEAR),dtype=np.uint8).ravel().tolist() for v in m.variants(index.rect)]
            scores=index.rank(crop,ids)
            order=np.argsort(scores)[-30:][::-1]
            tests.append({'element':element,'expectedDexNo':row['dexNo'],'width':w,'height':h,'rgb':rgb.ravel().tolist(),'features':features,'ranked':[{'dexNo':index.rows[int(ids[j])]['dexNo'],'coarse':float(scores[j])} for j in order]})
    (root/'browser-parity.json').write_text(json.dumps(tests,separators=(',',':')))
finally:index.close()
