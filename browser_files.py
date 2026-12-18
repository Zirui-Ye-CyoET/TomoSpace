"""Server-side folder picker. Only enumerate configured data directories."""
from pathlib import Path
import os
import library_store as lib

def resolve(server,body,relative):
    i=body['root']
    if type(i)!=int or not 0<=i<len(server.roots):raise ValueError('Invalid root')
    root=server.roots[i]
    if not isinstance(relative,str) or Path(relative).is_absolute() or any(part.startswith('.') for part in Path(relative).parts):
        raise ValueError('Invalid relative path')
    path=root/relative
    if not path.is_relative_to(root) or path.resolve(strict=True)!=path:
        raise ValueError('Choose a real path inside the data directory')
    return path

def handle(server,base,action,body,directory=None):
    if action=='roots':return [str(p) for p in server.roots]
    if action=='browse':
        folder=resolve(server,body,body['folder'])
        entries=[]
        with os.scandir(folder) as files:
            for f in files:
                if f.name.startswith('.') or f.is_symlink():continue
                directory=f.is_dir(follow_symlinks=False)
                if directory or (Path(f.name).suffix.lower() in lib.FORMATS and f.is_file(follow_symlinks=False)):
                    entries.append(dict(name=f.name,dir=directory))
        return sorted(entries,key=lambda r:(not r['dir'],r['name'].casefold()))
    if action!='import':raise ValueError('Unsupported action')
    files=body['files']
    if not isinstance(files,list) or not 1<=len(files)<=500:raise ValueError('Select 1–500 volumes')
    paths=list(dict.fromkeys(resolve(server,body,f) for f in files))
    project=body.get('project','').strip()
    day=body.get('date','')
    if project or day:lib.group(project or 'Inbox',day or '20000101')
    for p in paths:
        if p.suffix.lower() not in lib.FORMATS or not p.is_file() or not os.access(p,os.R_OK):
            raise ValueError('Unreadable volume: '+p.name)
    with server.project_lock:
        work=server.destinations[server.pinned if directory is None else directory]
        existing={r['label']:r for r in lib.catalog(server,base,work,'list',dict(lazy=True))}
        items=[]
        with server.input_lock:
            for p in paths:
                if p not in server.inputs:server.inputs+=(p,)
                item={'index':server.inputs.index(p)}
                if str(p) not in existing:
                    item.update(project=project,date=day)
                items.append(item)
        return lib.catalog(server,base,work,'register',dict(items=items))
