"""Read-only server selector for annotation formats. Never accept unrestricted paths."""
from pathlib import Path
import os
import stat
import json

TYPES={'.star','.mod','.xyz','.point','.pts','.csv','.json'}
LIMIT=128*1024**2


def resolve(server,name):
    path=Path(name).expanduser().resolve(strict=True)
    if not any(path.is_relative_to(r) and not any(c.startswith('.') for c in path.relative_to(r).parts)
               for r in server.roots) or (server.guard and not server.guard(path)):
        raise ValueError('Permission denied')
    if not os.access(path,os.R_OK | (os.X_OK if path.is_dir() else 0)):
        raise ValueError('Permission denied')
    return path


def present(server,body):
    folder=resolve(server,body['path'])
    kinds=set(body['types']) & TYPES
    result=[]
    if not kinds or not folder.is_dir():raise ValueError('Choose a data folder')
    recursive=body.get('recursive') is True
    def failed(exc):raise exc
    for base,dirs,files in os.walk(folder,followlinks=False,onerror=failed):
        dirs[:]=sorted(d for d in dirs if not d.startswith('.'))
        for name in ([] if recursive else dirs)+[f for f in files if Path(f).suffix.lower() in kinds and not f.startswith('.')]:
            raw=Path(base)/name
            try:
                path=resolve(server,raw)
                if not path.is_dir() and (path.suffix.lower() not in kinds or not path.is_file()):continue
                result.append(dict(name=str(raw.relative_to(folder)),path=str(path),dir=path.is_dir(),
                                   size=path.stat().st_size,link=raw.is_symlink()))
            except (RuntimeError,OSError,ValueError):
                if not recursive and name in dirs:result.append(dict(name=name,denied=True,dir=True))
            if len(result)>10000:raise ValueError('Select a smaller folder')
        if not recursive:break
    try:up=str(resolve(server,folder.parent))
    except (ValueError,OSError):up=None
    return dict(path=str(folder),up=up,items=sorted(result,key=lambda x:(not x['dir'],x['name'].casefold())))


def handle(handler,body):
    server=handler.server
    if handler.path=='/stream/files':
        return handler.reply(json.dumps(present(server,body)),'application/json')
    path=resolve(server,body['path'])
    if path.suffix.lower() not in TYPES or not path.is_file():raise ValueError('Unsupported annotation')
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as src:
        info=os.fstat(src.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size>LIMIT:raise ValueError('Expected a regular annotation up to 128 MiB')
        data=src.read(LIMIT+1)
        if len(data)!=info.st_size:raise ValueError('File changed while reading')
        handler.send_response(200)
        handler.send_header('Content-Type','application/octet-stream')
        handler.send_header('Cache-Control','no-store')
        handler.send_header('Content-Length',str(len(data)))
        handler.end_headers()
        handler.wfile.write(data)
