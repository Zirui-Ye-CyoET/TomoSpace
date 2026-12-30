"""Server-side folder picker. Only enumerate configured data directories."""
from pathlib import Path
import os
import library_store as lib

def resolve(server,body,relative):
    if body.get('directPath') and (not getattr(server,'guard',False) or getattr(server,'web_owner',False)):
        root=Path(body['directPath']).expanduser().resolve(strict=True)
        if getattr(server,'guard',None) and not server.guard(root):raise ValueError('Permission denied')
        if not root.is_dir():raise ValueError('Not a directory: '+str(root))
        if not relative:return root
        p=Path(relative)
        path=(p if p.is_absolute() else root/p).resolve(strict=True)
        if getattr(server,'guard',None) and not server.guard(path):raise ValueError('Permission denied')
        return path
    i=body['root']
    if type(i)!=int or not 0<=i<len(server.roots):raise ValueError('Invalid root')
    root=server.roots[i]
    if not isinstance(relative,str) or Path(relative).is_absolute() or any(part.startswith('.') for part in Path(relative).parts):
        raise ValueError('Invalid relative path')
    path=root/relative
    if not path.is_relative_to(root) or path.resolve(strict=True)!=path:
        raise ValueError('Choose a real path inside the data directory')
    if getattr(server,'guard',None) and not server.guard(path):raise ValueError('Permission denied')
    return path

def handle(server,base,action,body,directory=None):
    if action=='roots':return [str(p) for p in server.roots]
    if action=='browse':
        if body.get('directPath'):
            dp = Path(body['directPath']).expanduser().resolve(strict=True)
            if getattr(server,'guard',None) and not server.guard(dp):raise ValueError('Permission denied')
            if not dp.is_dir():
                raise ValueError('Not a directory: ' + str(dp))
            folder = dp
        else:
            folder=resolve(server,body,body['folder'])
        entries=[]
        with os.scandir(folder) as files:
            for f in files:
                if f.name.startswith('.'):continue
                if f.is_symlink():
                    if not getattr(server,'web_owner',False):continue
                    try:
                        actual=Path(f.path).resolve(strict=True)
                        if not server.guard(actual) or not body.get('directPath'):continue
                        if actual.is_dir() or (actual.is_file() and not body.get('foldersOnly') and actual.suffix.lower() in lib.FORMATS):
                            entries.append(dict(name=f.name,dir=actual.is_dir(),link=str(actual)))
                    except (OSError,RuntimeError):pass
                    continue
                directory=f.is_dir(follow_symlinks=False)
                if directory or (not body.get('foldersOnly') and Path(f.name).suffix.lower() in lib.FORMATS and f.is_file(follow_symlinks=False)):
                    entries.append(dict(name=f.name,dir=directory))
        return sorted(entries,key=lambda r:(not r['dir'],r['name'].casefold()))
    if action not in ('import','relink'):raise ValueError('Unsupported action')
    files=body['files']
    folders=body.get('folders',[])
    if not isinstance(files,list) or not isinstance(folders,list) or not (files or folders):
        raise ValueError('Select files or folders')
    paths=dict.fromkeys(resolve(server,body,f) for f in files)
    match=body.get('match','').strip().casefold()
    def failed(err):
        raise ValueError('Cannot read folder: '+str(err.filename))
    for relative in folders:
        top=resolve(server,body,relative)
        if not relative or not top.is_dir():raise ValueError('Select a subfolder')
        for directory_path,dirs,names in os.walk(top,onerror=failed,followlinks=False):
            parent=Path(directory_path)
            if parent.resolve(strict=True)!=parent:raise ValueError('Folder changed during scan')
            dirs[:]=sorted(n for n in dirs if not n.startswith('.') and not (parent/n).is_symlink())
            for name in sorted(names):
                file=parent/name
                if (name.startswith('.') or file.suffix.lower() not in lib.FORMATS
                    or match not in name.casefold() or file.is_symlink() or not file.is_file()):continue
                paths[file.resolve(strict=True) if body.get('directPath') and (not getattr(server,'guard',False) or getattr(server,'web_owner',False)) else resolve(server,body,str(file.relative_to(server.roots[body['root']])))] = None
    if not paths:raise ValueError('No matching MRC, REC, MAP or ST volumes in these folders')
    project=body.get('project','').strip()
    day=body.get('date','')
    if project or day:lib.group(project or 'Inbox',day or '20000101')
    for p in paths:
        if getattr(server,'guard',None) and not server.guard(p):raise ValueError('Permission denied')
        if p.suffix.lower() not in lib.FORMATS or not p.is_file() or not os.access(p,os.R_OK):
            raise ValueError('Unreadable volume: '+p.name)
    if action=='relink':
        # The browser verifies each digest before registering any library item.
        with server.input_lock:
            server.inputs+=tuple(p for p in paths if p not in server.inputs)
            return [dict(name=p.name,index=server.inputs.index(p),label=str(p)) for p in paths]
    with server.project_lock:
        work=server.destinations[server.pinned if directory is None else directory]
        existing={r['label']:r for r in lib.catalog(server,base,work,'list',dict(lazy=True))}
        items=[]
        with server.input_lock:
            indices={p:i for i,p in enumerate(server.inputs)}
            new=[p for p in paths if p not in indices]
            indices.update((p,len(server.inputs)+i) for i,p in enumerate(new))
            server.inputs+=tuple(new)
            for p in paths:
                item={'index':indices[p]}
                if str(p) not in existing:
                    item.update(project=project,date=day)
                items.append(item)
        return lib.catalog(server,base,work,'register',dict(items=items))
