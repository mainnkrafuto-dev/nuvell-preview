"""Offline regression: listing-only publication, cumulative enrichment, same dex."""
import importlib.util,json,tempfile,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parent))
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+'.py'))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
apply=load('apply-terminal-update').apply
stage=load('stage-terminal-images').stage
def write(p,v):
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False),encoding='utf-8')
def read(p):return json.loads(p.read_text(encoding='utf-8'))
with tempfile.TemporaryDirectory() as td:
    root=Path(td);base=root/'base';full=root/'collector'/'full';out=root/'out';final=root/'final'
    n=99991;url=f'https://game.technophere.com/monst/char/{n}/'
    old=dict(dexNo=1,fullName='既存',formation='獣神化',element='火',race='神',shot='反射',battleType='バランス',rarity=6)
    write(base/'master.json',{'schema':1,'characters':[old]})
    write(base/'details'/'0000.json',{'schema':1,'characters':[old]})
    write(base/'manifest.json',{'schema':1,'activeDexNos':[1],'historicalDexNos':[],'retiredTo':{},'additions':[]})
    icon=root/'collector'/'images'/'0000'/'1.webp';icon.parent.mkdir(parents=True);Image.new('RGB',(8,8)).save(icon,'WEBP')
    path=full/'characters'/f'{n//100:04d}'/f'{n}.json'
    raw=dict(dexNo=n,name='新キャラ',formation='獣神化',element='水',source_url=url+f'#f{n}',race='不明',shot='不明',battleType='不明',rarity=None,image_source=None,stats={},abilityRows={},pageMetadata={},issues=['missing detail','missing image','missing stat: Lv120'],listingOnly=True)
    write(path,raw)
    plan={'replacements':[],'additions':[{'to':n,'sourcePage':url,'displayName':'新キャラ','formation':'獣神化'}],'review':[]}
    apply(base,full,plan,out);stage(out,root/'collector',root/'empty')
    manifest=read(out/'manifest.json');assert manifest['activeDexNos']==[1,n] and manifest['provisionalDexNos']==[n] and manifest['missingIcons']==[n]
    assert read(out/'details'/'0000.json')['characters']==[old]
    raw.update(name='進化した 新キャラ',race='神',shot='反射',battleType='バランス',rarity='★6',issues=[],stats={'Lv120':{'hp':'1','attack':'2','speed':'3'}},pageMetadata={'入手方法':['ガチャ（恒常）']})
    raw.pop('listingOnly')
    write(path,raw)
    icon=root/'collector'/'images'/f'{n//100:04d}'/f'{n}.webp';icon.parent.mkdir(parents=True);Image.new('RGB',(8,8)).save(icon,'WEBP')
    apply(out,full,{'replacements':[],'additions':[],'review':[],'refresh':[n]},final);stage(final,root/'collector',root/'empty')
    m=read(final/'manifest.json');assert m['activeDexNos']==[1,n] and not m.get('provisionalDexNos') and not m.get('missingIcons') and m['contentRevision']!=manifest['contentRevision']
    assert read(final/'details'/'0000.json')['characters']==[old]
    row=read(final/'master.json')['characters'][1];assert row['dexNo']==n and row['fullName']=='進化した 新キャラ' and row['race']=='神'
    print('Provisional publication and in-place enrichment PASS')
