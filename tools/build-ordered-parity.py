"""Synthetic complete-pipeline parity cases, with identical scores in Python/JS."""
import importlib.util
import json
from pathlib import Path
import sys
from unittest.mock import patch
import numpy as np
spec=importlib.util.spec_from_file_location('matcher',Path(__file__).with_name('recognition-match.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(n,element='火',acquisition='gacha'):
    return dict(dexNo=n,element=element,acquisition=acquisition,terminalCandidates=[n],mappingStatus='active',formation='獣神化',sourcePage='/test/')
rows=[row(n) for n in range(100,135)]+[row(200,'水'),row(201,'火','other')]
rows[105-100].update(mappingStatus='single_source_candidate',terminalCandidates=[106],formation='進化前')
rows[110-100].update(mappingStatus='review_branch',terminalCandidates=[111,112])
neighbors={134:{101,200,201},105:{106},110:{111,112}}
def fixture(targets,holds,weak,retry_fail):
    idx=m.Index.__new__(m.Index);idx.rows=rows
    idx.by_dex={r['dexNo']:i for i,r in enumerate(rows)}
    idx.by_element={'火':np.arange(35)}
    idx.risk_neighbors=neighbors;idx.terminal_revision='fixture'
    idx.reference=lambda r:r['dexNo']
    table=[]
    for i,n in enumerate(targets):
        scores={}
        for r in rows[:35]:
            d=r['dexNo'];v=.25+(d-100)*.002
            scores[d]={'coarse':.98 if d==n else v,'tile':(.81 if i in weak else .96) if d==n else v,
              'verify':(.81 if i in retry_fail else .94) if d==n else v,'retry':.96 if d==n else v}
        table.append(scores)
    idx.rank=lambda q,ids:np.array([table[int(q[0,0,0])][rows[int(j)]['dexNo']]['coarse'] for j in ids])
    def scorer(mode):
        return lambda q,n:table[int(q[0,0,0])][n][mode]
    crops=[None if i in holds else np.full((106,106,3),i,np.uint8) for i in range(len(targets))]
    with patch.object(m,'tile_score',scorer('tile')),patch.object(m,'verify_score',scorer('verify')),patch.object(m,'verify_weak_image',scorer('retry')):
        expected=idx.identify_ordered(crops,len(crops),'火',capture_holds=holds)
    return dict(rows=rows,element='火',revision='fixture',count=len(crops),holds=holds,neighbors={str(k):sorted(v) for k,v in neighbors.items()},table=table,expected=expected)
cases=[fixture([134,110,110,105,104,100],[],[3],[3,4]),fixture([134,125,130,120],[],[],[]),fixture([134,130,110,100],[1],[],[])]
Path(sys.argv[1]).write_text(json.dumps(cases,separators=(',',':')))
