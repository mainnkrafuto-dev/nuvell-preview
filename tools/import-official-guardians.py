"""Import explicitly reviewed official guardian art; never crawl third-party pages."""
import hashlib,json,urllib.request,urllib.error
from urllib.robotparser import RobotFileParser
from urllib.parse import urlsplit
from pathlib import Path
from io import BytesIO
from PIL import Image,ImageOps

ROOT=Path('catalog/guardians')
AGENT='nuvell-catalog/2.0'
HOST='www.monster-strike.com'
def fetch(url):
    p=urlsplit(url)
    if p.scheme!='https' or p.netloc!=HOST: raise ValueError('unexpected source')
    req=urllib.request.Request(url,headers={'User-Agent':AGENT})
    with urllib.request.urlopen(req,timeout=25) as response:
        if urlsplit(response.geturl()).netloc!=HOST: raise ValueError('unexpected source redirect')
        raw=response.read(8*1024*1024+1)
        if len(raw)>8*1024*1024: raise ValueError('asset too large')
        return raw

def main():
    manifest=ROOT/'master.json'
    old=json.loads(manifest.read_text())
    rows={r['name']:r for r in old['guardians']}
    if len(rows)!=len(old['guardians']): raise ValueError('duplicate guardian names')
    entries=json.loads(Path('tools/guardian-official-sources.json').read_text())
    policy=None
    for r in entries:
        name,source,url=r['name'],r['source'],r['imageSource']
        key=hashlib.sha256(name.encode()).hexdigest()[:20]
        target=ROOT/(key+'.webp')
        if name in rows and target.is_file(): continue
        if policy is None:
            policy=RobotFileParser()
            try: policy.parse(fetch('https://'+HOST+'/robots.txt').decode().splitlines())
            except urllib.error.HTTPError as e:
                if e.code==404: policy.parse([])
                else: raise
        if not policy.can_fetch(AGENT,url): raise RuntimeError('official image access not permitted by robots policy')
        with Image.open(BytesIO(fetch(url))) as im:
            im.load()
            if not (16<=im.width<=2048 and 16<=im.height<=2048): raise ValueError('invalid art dimensions')
            im=im.convert('RGBA')
            crop=im.getbbox()
            if crop: im=im.crop(crop)
            im=ImageOps.contain(im,(192,192),Image.Resampling.LANCZOS)
            square=Image.new('RGBA',(192,192))
            square.alpha_composite(im,((192-im.width)//2,(192-im.height)//2))
            square.save(target,'WEBP',lossless=True)
        rows[name]={'id':key,'name':name,'icon':'./catalog/guardians/'+key+'.webp','imageSource':url,'source':source}
    assert set(r['id'] for r in old['guardians'])<=set(r['id'] for r in rows.values())
    manifest.write_text(json.dumps({'schema':1,'guardians':sorted(rows.values(),key=lambda r:r['name'])},ensure_ascii=False,indent=2)+'\n')
    print('Verified guardian entries:',len(rows))
if __name__=='__main__': main()
