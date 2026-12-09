"""Stage verified local icons for the entire published dex set; no network."""
import json,shutil,sys,hashlib
from pathlib import Path
from PIL import Image
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def stage(out,collector,base):
    manifest=read(out/'manifest.json')
    expected=set(manifest['activeDexNos'])|set(manifest['historicalDexNos'])
    candidates={}
    for root in (base/'icons',base/'branches',collector/'images',Path(__file__).resolve().parents[1]/'catalog'/'manual'/'icons'):
        for p in sorted(root.rglob('*.webp')):
            if p.stem.isdecimal() and int(p.stem) in expected:
                n=int(p.stem)
                with p.open('rb') as f:h=f.read(12)
                if len(h)!=12 or h[:4]!=b'RIFF' or h[8:]!=b'WEBP' or int.from_bytes(h[4:8],'little')+8!=p.stat().st_size:raise ValueError(f'Invalid WebP {p}')
                with Image.open(p) as im:
                    if im.format!='WEBP' or not(0<im.width<=2048 and 0<im.height<=2048):raise ValueError(f'Invalid icon {p}')
                    im.load()
                candidates[n]=p
    missing=expected-set(candidates)
    if not missing<=set(manifest.get('provisionalDexNos',[])):raise ValueError(f'Missing verified published icons: {sorted(missing)[:30]}')
    for n,p in candidates.items():
        dest=out/'icons'/f'{n//100:04d}'/f'{n}.webp'
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(p,dest)
    manifest['localIcons']=sorted(expected-missing)
    if missing:manifest['missingIcons']=sorted(missing)
    else:manifest.pop('missingIcons',None)
    revision=hashlib.sha256()
    for f in [out/'master.json',*sorted((out/'details').glob('*.json'))]:
        revision.update(f.name.encode());revision.update(f.read_bytes())
    manifest['contentRevision']=revision.hexdigest()
    (out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(f'Validated {len(candidates)} icons; {len(missing)} provisional icons pending')
if __name__=='__main__':stage(*map(Path,sys.argv[1:]))
