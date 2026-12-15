#!/usr/bin/env python3
"""Publish only a verified public reference pack to a dedicated generated branch.
No modification of the app branch; no force pushes; immutable commit URLs."""
import hashlib,json,os,re,shutil,subprocess,tempfile
from pathlib import Path
import sys

repo=Path.cwd()
pack=Path(sys.argv[1]).resolve()
branch='recognition-assets'
marker='RECOGNITION-ASSETS-ONLY'
def git(*args,cwd=repo):
    return subprocess.check_output(['git','-C',str(cwd),*args],text=True).strip()
def run(*args,cwd=repo):
    subprocess.run(['git','-C',str(cwd),*args],check=True)
def desc(p):
    data=p.read_bytes()
    return {'path':p.name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
m=json.loads((pack/'manifest.json').read_text())
revision=m['terminalRevision']
assert re.fullmatch('[0-9a-f]{64}',revision)
assert m['schema']==1 and m['index']['terminalRevision']==revision
assert {s['key'] for s in m['shards']}=={e+'-gacha' for e in ('fire','water','wood','light','dark')}
def check(info):
    name=info['path']
    assert re.fullmatch('[a-zA-Z0-9_.-]+',name) and name not in ('.','..')
    p=pack/name
    assert p.is_file() and not p.is_symlink() and desc(p)=={k:info[k] for k in ('path','bytes','sha256')}
    return name
allowed={'manifest.json',check(m['metadata']),check(m['risk']),'opencv.js'}
for s in m['shards']:
    allowed.add(check({'path':s['features'],'bytes':s['count']*1296,'sha256':s['sha256']}))
    for b in m['blocks'][s['key']]:allowed.add(check(b))
wasm=sorted(pack.glob('*.wasm'))
allowed.update(p.name for p in wasm)
assert {p.name for p in pack.iterdir()}==allowed
assert all(p.is_file() and not p.is_symlink() and p.stat().st_size<64*1024*1024 for p in pack.iterdir())
runtime={'js':desc(pack/'opencv.js'),'wasm':[desc(p) for p in wasm]}
manifest=desc(pack/'manifest.json')
run('fetch','--depth=1','origin','main')
live=json.loads(git('show','FETCH_HEAD:catalog/terminal-candidate/manifest.json'))
if live['contentRevision']!=revision:
    print('Catalog moved; skip recognition publication rather than publish stale references')
    sys.exit(0)
remote=git('ls-remote','--heads','origin','refs/heads/'+branch)
if remote:
    run('fetch','--depth=1','origin','refs/heads/'+branch)
    parent=git('rev-parse','FETCH_HEAD')
    assert git('show',parent+':'+marker)=='Generated public recognition assets only.'
    previous=json.loads(git('show',parent+':release.json'))
    if previous.get('revision')==revision and previous.get('manifest')==manifest and previous.get('runtime')==runtime:
        print('Recognition pack already current')
        sys.exit(0)
else:parent=None
with tempfile.TemporaryDirectory(prefix='nuvell-recognition-') as tmp:
    work=Path(tmp)/'tree'
    run('worktree','add','--detach',str(work),parent or 'HEAD')
    try:
        if not parent:run('switch','--orphan',branch,cwd=work)
        else:run('rm','-r','--ignore-unmatch','.',cwd=work)
        for name in sorted(allowed):shutil.copy2(pack/name,work/name)
        (work/marker).write_text('Generated public recognition assets only.\n')
        run('add','-A',cwd=work)
        run('-c','user.name=github-actions','-c','user.email=github-actions@users.noreply.github.com','commit','-m','Publish validated recognition pack '+revision[:12],cwd=work)
        asset_commit=git('rev-parse','HEAD',cwd=work)
        pointer={'schema':1,'revision':revision,'commit':asset_commit,'manifest':manifest,'runtime':runtime}
        (work/'release.json').write_text(json.dumps(pointer,separators=(',',':'))+'\n')
        run('add','release.json',cwd=work)
        run('-c','user.name=github-actions','-c','user.email=github-actions@users.noreply.github.com','commit','-m','Point to immutable recognition pack',cwd=work)
        run('push','origin','HEAD:refs/heads/'+branch,cwd=work)
        print('Published recognition asset commit:',asset_commit)
    finally:run('worktree','remove','--force',str(work))
