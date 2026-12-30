"""Project library shared by named date sessions and project-wide sessions."""
from pathlib import Path
import json, re, secrets, gzip, shutil, os
from library_store import group, safe_dir

MARK='.tomospace-session.json'


def check(base, path):
    if not path.is_relative_to(base) or path.resolve()!=path:
        raise ValueError('Permission denied')
    return path


def label(value):
    if not isinstance(value,str) or not 1<=len(value)<=64:
        raise ValueError('Enter a session name (1–64 characters)')
    return group(value,'20000101')[0]


def metadata(path):
    marker=check(path,path/MARK)
    return json.loads(marker.read_text()) if marker.is_file() else None


def store(path,data):
    tmp=path/('.meta-'+secrets.token_hex(16))
    with tmp.open('x') as out:json.dump(data,out)
    os.replace(tmp,path/MARK)


def latest(path):
    directory=check(path,path/'Project')
    return max((p for p in directory.glob('*.tsp') if not p.is_symlink() and p.is_file()),
               key=lambda x:x.stat().st_mtime_ns,default=None)


def operate(server,body):
    base=Path(body['path']).expanduser().resolve(strict=True)
    if not base.is_dir() or (server.guard and not server.guard(base,True)):
        raise ValueError('Permission denied')
    project=label(body['project'])
    date=body.get('date','')
    if date:
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',date):raise ValueError('Invalid date')
        group(project,date.replace('-',''))
    root=check(base,base/project)
    bucket=check(root,root/date/'Sessions')
    action=body['action']
    if action=='list':
        result=[]
        if bucket.is_dir():
            for path in bucket.iterdir():
                if path.is_symlink() or not path.is_dir():continue
                meta=metadata(path)
                if not meta:continue
                tsp=latest(path)
                if tsp:
                    result.append(dict(id=path.name,label=meta['label'],archived=meta.get('archived',False),
                                       path=str(path),name=tsp.name,modified=tsp.stat().st_mtime_ns//1000000))
        return sorted(result,key=lambda x:-x['modified'])
    if action not in ('create','duplicate','rename','archive','restore'):
        raise ValueError('Unknown session action')
    if action!='create':
        path=check(bucket,bucket/label(body['id']))
        meta=metadata(path)
        if not meta:raise ValueError('Choose a managed session')
        if action in ('archive','restore'):
            store(path,{**meta,'archived':action=='archive'})
            return True
    title=label(body['label'])
    if any(r['label'].casefold()==title.casefold() for r in operate(server,{**body,'action':'list'})):
        raise ValueError('Session name already exists. Choose another name.')
    if action=='rename':
        store(path,{**meta,'label':title})
        return True
    safe_dir(base,project)
    safe_dir(root,'Library')
    if date:safe_dir(root,date)
    safe_dir(bucket.parent,'Sessions')
    new=bucket/title
    if new.exists() or new.is_symlink():new=bucket/(secrets.token_hex(12))
    new.mkdir(mode=0o700)
    folder=safe_dir(new,'Project')
    target=folder/(title+'.tsp')
    with target.open('xb') as out:
        out.write(b'TSP2'+secrets.token_hex(16).encode()+b'\n')
        if action=='duplicate':
            with latest(path).open('rb') as src:
                if not re.fullmatch(b'TSP2[a-f0-9]{32}\n',src.read(37)):raise ValueError('Invalid TSP')
                shutil.copyfileobj(src,out)
        else:
            out.write(gzip.compress(json.dumps(dict(format='tomospace-project',version=2,name=title,
                                                        entries=[],ui={'page':'start'})).encode()))
    store(new,dict(label=title,project=project,date=date))
    return dict(path=str(new),name=target.name,label=title)
