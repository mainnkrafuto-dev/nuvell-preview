import json,re,hashlib,time,urllib.request
from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urljoin,urlparse
from PIL import Image
from io import BytesIO
URL='https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/article/show/466397'
root=Path('catalog/guardians');root.mkdir(parents=True,exist_ok=True)
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'nuvell catalog maintenance/1.0'}),timeout=25) as r:return r.read(8*1024*1024)
soup=BeautifulSoup(get(URL),'html.parser')
old=json.loads((root/'master.json').read_text()) if (root/'master.json').exists() else {'guardians':[]}
rows={x['name']:x for x in old['guardians']}
found={}
for tr in soup.select('tr'):
    cells=tr.find_all('td',recursive=False)
    if len(cells)<2:continue
    txt=cells[1].get_text(' ',strip=True)
    if '効果' not in txt or '条件' not in txt:continue
    a=cells[0].find('a');img=cells[0].find('img')
    if not a or not img:continue
    name=a.get_text(strip=True) or img.get('alt','').removesuffix('アイコン').strip()
    if not name or len(name)>45:continue
    src=img.get('data-src') or img.get('data-original') or img.get('src')
    if not src:continue
    src=urljoin(URL,src)
    if urlparse(src).scheme!='https' or not urlparse(src).hostname.endswith('.gamewith.jp'):continue
    found[name]=(src,txt)
if len(found)<40:raise RuntimeError(f'Incomplete guardian source: {len(found)}')
for name,(src,txt) in found.items():
    previous=rows.get(name,{})
    key=hashlib.sha256(name.encode()).hexdigest()[:20]
    path=root/(key+'.webp')
    if not path.exists() or previous.get('imageSource')!=src:
        time.sleep(2)
        with Image.open(BytesIO(get(src))) as im:
            im.load()
            if not (16<=im.width<=1024 and 16<=im.height<=1024):raise ValueError(name)
            im.convert('RGBA').save(path,'WEBP',lossless=True)
    rows[name]={'id':key,'name':name,'icon':'./catalog/guardians/'+key+'.webp','imageSource':src,'source':URL}
out={'schema':1,'guardians':sorted(rows.values(),key=lambda x:x['name'])}
(root/'master.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('Verified guardian icons:',len(rows),'source:',len(found))
