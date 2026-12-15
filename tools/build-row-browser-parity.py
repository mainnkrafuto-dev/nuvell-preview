"""Public synthetic row parity fixture; no actual BOX screenshots."""
import json
from pathlib import Path
import sys
import cv2
import numpy as np
from recognition_rows import Geometry,select_box_crops,detect_row_phase
g=Geometry((40,168,296,424,552),None,126,106,30,750,(36,20,78,33))
rng=np.random.default_rng(52)
world=np.full((1052,707,3),25,np.uint8)
for y in range(100,900,126):
    for x in g.xs:
        world[y:y+106,x:x+106]=rng.integers(100,256,(106,106,3),dtype=np.uint8)
world[100:206,168:274]=world[100:206,40:146]
frames=[world[:800].copy(),world[252:1052].copy()]
# Ensure equal frame dimensions with sufficient trailing viewport.
assert frames[0].shape==frames[1].shape
occ=[[(40,352,146,458),(168,100,274,206)],[]]
crops,prov,held,aligned=select_box_crops(frames,g,33,occ)
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
for i,im in enumerate(frames):(out/f'frame{i}.rgb').write_bytes(cv2.cvtColor(im,cv2.COLOR_BGR2RGB).tobytes())
for i,q in enumerate(crops):
    if q is not None:(out/f'crop{i}.rgb').write_bytes(cv2.cvtColor(q,cv2.COLOR_BGR2RGB).tobytes())
(out/'manifest.json').write_text(json.dumps(dict(geometry=g.__dict__,width=707,height=800,count=33,occlusions=occ,provenance=prov,held=held,rowPhases=aligned['rowPhases'],observationCount=aligned['observations'])))
