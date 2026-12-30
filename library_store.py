"""Linux desktop catalog. Only launcher-authorized sources may be indexed or calibrated."""
import datetime as dt
import hashlib
import json
import math
import os
import re
import secrets
import sqlite3
import struct
from contextlib import closing
from pathlib import Path

FORMATS = ('.mrc', '.rec', '.map', '.st')
QC = ('thicknessRating', 'quality', 'ice', 'decision', 'grade', 'note', 'done', 'slab','pixelZ')


def _is_date_dir(work):
    return bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}', work.name))

def _library_parent(work):
    if work.parent.name=='Sessions' and (work/'.tomospace-session.json').is_file():
        import session_store
        meta=session_store.metadata(work)
        root=work.parents[2] if meta.get('date') else work.parents[1]
        if root.name!=meta['project'] or (meta.get('date') and work.parents[1].name!=meta['date']):
            raise ValueError('Invalid session layout')
        return root
    return work.parent if _is_date_dir(work) else work

def safe_dir(parent, name):
    folder = parent / name
    folder.mkdir(exist_ok=True)
    if folder.is_symlink() or folder.resolve() != folder:
        raise ValueError('Unsafe library directory')
    return folder


def group(project, date):
    if not isinstance(project, str) or not re.fullmatch(r'[\w .()\-]{1,72}', project) or project.strip(' .') != project or re.fullmatch(r'(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?', project):
        raise ValueError('Invalid project name')
    if not isinstance(date, str) or not re.fullmatch(r'[0-9]{8}', date):
        raise ValueError('Use YYYYMMDD')
    dt.datetime.strptime(date, '%Y%m%d')
    return project, date


def infer_date(path):
    for part in (path.stem, *reversed(path.parent.parts)):
        for s in re.findall(r'(?<!\d)(20\d\d[-_]?\d\d[-_]?\d\d)(?!\d)', part):
            try:
                return group('X', re.sub('[-_]', '', s))[1]
            except ValueError:
                pass
    return dt.datetime.fromtimestamp(path.stat().st_mtime).strftime('%Y%m%d')


def stamp(stat):
    return f'{stat.st_size},{stat.st_mtime_ns//1000000}'


def input_path(server, index):
    if type(index) is not int or not 0 <= index < len(server.inputs):
        raise ValueError('Invalid input')
    path = server.inputs[index]
    if getattr(server,'web_owner',False) and not server.guard(path):raise ValueError('Permission denied')
    if path.suffix.lower() not in FORMATS or path.resolve() != path or not path.is_file():
        raise ValueError('Source unavailable or replaced')
    return path


def read_path(server, index):
    original = server.inputs[index]
    alias = server.library_links.get(index)
    if not alias:
        return original
    if alias.suffix==".tslink":
        if alias.is_symlink() or alias.read_text(encoding="utf8")!=str(original):raise ValueError("Reference changed")
        if original.resolve()!=original:raise ValueError('Original path changed')
        return original
    if alias.resolve() != original or not alias.is_symlink():
        raise ValueError('Link missing or changed. Repair it in Library.')
    return alias.resolve()


def identity(stat):
    return f'{stat.st_dev}:{stat.st_ino}:{stat.st_size}:{stat.st_mtime_ns}'


def write_spacing(path, expected, values, root, restore=False, observed=None):
    """Patch only CELLA. Never replace a file or write a stale header."""
    with path.open('r+b', buffering=0) as f:
        stat = os.fstat(f.fileno())
        if expected != stamp(stat) or (observed and identity(stat)!=observed) or not os.path.samestat(stat, path.stat()):
            raise ValueError('File changed. Reopen the source before writing.')
        head = f.read(1024)
        if len(head) != 1024:
            raise ValueError('Truncated MRC')
        endian = '>' if head[212] == 17 else '<'
        nx, ny, nz, mode = struct.unpack_from(endian+'4i', head)
        grid = struct.unpack_from(endian+'3i', head, 28)
        axes = struct.unpack_from(endian+'3i', head, 64)
        extra = struct.unpack_from(endian+'i', head, 92)[0]
        width = {0:1, 1:2, 2:4, 6:2, 12:2}.get(mode)
        if not width or min(nx,ny,nz,*grid)<1 or max(nx,ny,nz)>16384 or extra<0 or 1024+extra+nx*ny*nz*width>stat.st_size or sorted(axes) not in ([0,0,0],[1,2,3]):
            raise ValueError('Invalid MRC grid, mode or axis order')
        key = hashlib.sha256(str(path).encode()).hexdigest()
        backups = safe_dir(safe_dir(root,'HeaderBackups'), key)
        if restore:
            candidates = sorted(backups.glob('*.json'),reverse=True)
            if not candidates or candidates[0].is_symlink():
                raise ValueError('No backup in this working directory')
            last = json.loads(candidates[0].read_text(encoding='utf8'))
            if last['after'] != head.hex() or last['file'] != [stat.st_dev,stat.st_ino,stat.st_size]:
                raise ValueError('Header or source has changed since backup')
            replacement = bytes.fromhex(last['before'])[40:52]
            if len(replacement)!=12:
                raise ValueError('Invalid backup')
        else:
            if not isinstance(values,list) or len(values)!=3 or any(type(x) not in (float,int) or not 0<x<1e9 for x in values):
                raise ValueError('Invalid spacing')
            replacement = struct.pack(endian+'3f',*(a*n for a,n in zip(values,grid)))
            if min(struct.unpack(endian+'3f',replacement))<=0:
                raise ValueError('Spacing too small')
        after=head[:40]+replacement+head[52:]
        if after!=head:
            name=dt.datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'-'+secrets.token_hex(4)+'.json'
            with (backups/name).open('x',encoding='utf8') as out:
                json.dump(dict(path=str(path),file=[stat.st_dev,stat.st_ino,stat.st_size],before=head.hex(),after=after.hex()),out)
                out.flush()
                os.fsync(out.fileno())
            f.seek(0)
            if identity(os.fstat(f.fileno()))!=identity(stat) or f.read(1024)!=head:
                raise ValueError('Concurrent change. Aborted.')
            try:
                f.seek(40)
                if f.write(replacement)!=12:
                    raise IOError('Short write')
                os.fsync(f.fileno())
                f.seek(0)
                if f.read(1024)!=after:
                    raise IOError('Header verification failed')
            except OSError:
                f.seek(40)
                if f.write(head[40:52])!=12:
                    raise IOError('Header recovery required: '+str(backups))
                os.fsync(f.fileno())
                raise
    spacing=[a/n for a,n in zip(struct.unpack(endian+'3f',replacement),grid)]
    return dict(stamp=stamp(path.stat()),spacing=[x if math.isfinite(x) else 0 for x in spacing],header=after.hex(),backup=str(backups))


def link_file(folder, path, uid, extra=""):
    stem = path.stem[:52].rstrip(' .')+extra+'__'+uid[:12]+path.suffix
    link=folder/stem
    if not os.path.lexists(link):
        try:
            link.symlink_to(path)
        except OSError:
            fallback=folder/(stem+'.tslink')
            if not fallback.exists() and not fallback.is_symlink():
                with fallback.open('x',encoding='utf8') as f:
                    f.write(str(path))
            if fallback.is_symlink() or fallback.read_text(encoding='utf8')!=str(path):
                raise ValueError('Unexpected link file')
            return fallback
    if not link.is_symlink() or link.resolve()!=path:
        raise ValueError('Conflicting link')
    return link


def authorized(base,path,register=False):
    tag=hashlib.sha256(str(path).encode()).hexdigest()
    ref=safe_dir(safe_dir(base,'Project'),'.links')/tag
    if register and not ref.exists():
        with ref.open('x',encoding='utf8') as f:
            f.write(str(path))
    return not ref.is_symlink() and ref.is_file() and ref.read_text(encoding='utf8')==str(path)


def project_changes(work, old, new, ids, day=None, new_day=None):
    """Update only TSP2 library nodes, never user notes, paths or source volumes."""
    import gzip
    files=safe_dir(work,'Project')
    for path in (*files.glob('*.tsp'),*safe_dir(files,'.recovery').glob('*.tsp')):
        if path.is_symlink() or not path.is_file():continue
        try:
            with path.open('rb') as f:
                marker=f.read(37)
                if not re.fullmatch(rb'TSP2[a-f0-9]{32}\n',marker):continue
                with gzip.GzipFile(fileobj=f) as src:
                    raw=src.read(512*1024**2+1)
                if len(raw)>512*1024**2:continue
                doc=json.loads(raw)
            if doc.get('format')!='TomoSpace/2' or doc.get('schema')!=1:continue
        except Exception:
            continue
        changed=False
        for kind,fields in doc['data']:
            if kind!='obj':continue
            values=dict(fields)
            if values.get('project')!=old:continue
            if values.get('id') not in ids and set(values)!={'project','date'}:continue
            if day and values.get('date')!=day:continue
            for pair in fields:
                if day and pair[0]=='date':pair[1]=new_day
                if not day and pair[0]=='project':pair[1]=new
            changed=True
        target=path
        if not day and doc['name']==old and (changed or path.name==old+'.tsp'):
            doc['name']=new
            changed=True
            if path.name.startswith(old+'.') or path.name.startswith(old+'-'):target=path.with_name(new+path.name[len(old):])
        if not changed:continue
        packed=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
        if len(packed)>512*1024**2:raise ValueError('Renamed project too large')
        yield path,target,marker+gzip.compress(packed,compresslevel=3)
    for path in safe_dir(work,'Summary').glob('Review*.json'):
        if path.is_symlink() or not path.is_file():continue
        doc=json.loads(path.read_text(encoding='utf8'))
        if not isinstance(doc,dict) or doc.get('format')!='TomoSpace-QC-1':continue
        changed=False
        for row in doc['rows']:
            ref=row.get('library') or {}
            if ref.get('id') in ids and ref.get('project')==old:
                if day:
                    if ref.get('date')!=day:continue
                    ref['date']=new_day
                else:ref['project']=new
                changed=True
        if changed:yield path,path,json.dumps(doc,ensure_ascii=False,indent=2).encode()


def manage_groups(server,work,root,con,action,data):
    con.execute('CREATE TABLE IF NOT EXISTS folders (name TEXT PRIMARY KEY)')
    names={r[0] for r in con.execute('SELECT name FROM folders UNION SELECT project FROM volumes')}
    if action=='folders':return sorted(names)
    if action=='deleteDate':
        proj,day=group(data['project'],data['date'])
        con.execute('CREATE TABLE IF NOT EXISTS thumbs (id TEXT PRIMARY KEY, version TEXT, pixels TEXT)')
        rows=list(con.execute('SELECT * FROM volumes WHERE project=? AND day=?',(proj,day)))
        ids=[r['id'] for r in rows]
        for r in rows:
            try:
                lp=safe_dir(safe_dir(root,proj),day)/r['link']
                if lp.is_symlink() or lp.suffix=='.tslink':lp.unlink(missing_ok=True)
            except (OSError,ValueError):pass
            con.execute('DELETE FROM volumes WHERE id=?',(r['id'],))
            con.execute('DELETE FROM thumbs WHERE id=?',(r['id'],))
        day_dir=root/proj/day
        if day_dir.is_dir() and not day_dir.is_symlink():
            for junk in ('.DS_Store','Thumbs.db'):
                try:(day_dir/junk).unlink(missing_ok=True)
                except OSError:pass
            try:day_dir.rmdir()
            except OSError:pass
        con.commit()
        return {'deleted':ids,'count':len(ids),'project':proj,'date':day}
    day=new_day=None
    if action=='renameDate':
        name,day=group(data['old'],data['date'])
        new_day=group(name,data['newDate'])[1]
    else:name=group(data['name'],'20000101')[0]
    if not day and len(name)>64:raise ValueError('Use up to 64 characters')
    target=root/name
    if not day and (name.casefold() in {p.casefold() for p in names} or target.exists() or target.is_symlink()):
        raise ValueError('Folder already exists')
    if action=='createFolder':
        target.mkdir()
        try:
            con.execute('INSERT INTO folders VALUES (?)',(name,))
            con.commit()
        except Exception:
            target.rmdir()
            raise
        return name
    old=group(data['old'],'20000101')[0]
    origin=root/old
    if old not in names:
        raise ValueError('Select an existing project folder')
    rows=list(con.execute('SELECT * FROM volumes WHERE project=?',(old,)))
    has_origin=origin.is_dir() and origin.resolve()==origin
    if has_origin:
        # Never move a directory containing real non-symlink MRC/data files; ignore benign hidden files or stale links.
        for folder in origin.iterdir():
            if folder.name in ('.DS_Store','Thumbs.db') or folder.name.startswith('._'):continue
            if folder.is_symlink() or not folder.is_dir():
                if folder.suffix.lower() in ('.mrc','.rec','.map','.st') and not folder.is_symlink():
                    raise ValueError('Original volume file inside Library folder')
                continue
            for entry in folder.iterdir():
                if entry.name in ('.DS_Store','Thumbs.db') or entry.name.startswith('._'):continue
                if not entry.is_symlink() and entry.suffix!='.tslink' and entry.suffix.lower() in ('.mrc','.rec','.map','.st'):
                    raise ValueError('Original volume file inside Library folder')
    if day:
        origin=origin/day
        target=target/new_day
        if target.exists() or target.is_symlink() or any(r['day']==new_day for r in rows):
            raise ValueError('Date folder already exists')
        rows=[r for r in rows if r['day']==day]
        if not rows or not origin.is_dir() or origin.resolve()!=origin:
            raise ValueError('Select an existing date folder')
    ids={r['id'] for r in rows}
    staged=[]
    backups=[]
    moved=False
    try:
        for src,dst,content in project_changes(work,old,name,ids,day,new_day):
            if dst!=src and (dst.exists() or dst.is_symlink()):
                raise ValueError('Project file already exists: '+dst.name)
            tmp=src.with_name(secrets.token_hex(16)+'.tmp')
            staged.append((src,dst,tmp))
            with tmp.open('xb') as out:
                out.write(content)
                out.flush()
                os.fsync(out.fileno())
        if day:
            con.execute('UPDATE volumes SET day=? WHERE project=? AND day=?',(new_day,old,day))
        else:
            con.execute('UPDATE volumes SET project=? WHERE project=?',(name,old))
            con.execute('DELETE FROM folders WHERE name=?',(old,))
            con.execute('INSERT INTO folders VALUES (?)',(name,))
        for title,raw in list(con.execute('SELECT name,query FROM collections')):
            query=json.loads(raw)
            if query.get('project')==old:
                if day:
                    if query.get('date')!=day:continue
                    query['date']=new_day
                else:query['project']=name
                con.execute('UPDATE collections SET query=? WHERE name=?',(json.dumps(query),title))
        if has_origin:
            origin.rename(target)
            moved=True
        else:
            target.mkdir(parents=True,exist_ok=True)
            moved=True
        for src,dst,tmp in staged:
            bak=src.with_name(secrets.token_hex(16)+'.bak')
            src.rename(bak)
            backups.append((src,dst,bak))
            tmp.replace(dst)
        con.commit()
    except Exception:
        con.rollback()
        for src,dst,bak in reversed(backups):
            if dst!=src:dst.unlink(missing_ok=True)
            bak.replace(src)
        if moved:target.rename(origin)
        raise
    finally:
        for _,_,tmp in staged:tmp.unlink(missing_ok=True)
    with server.input_lock:
        for index,alias in server.library_links.items():
            if alias.is_relative_to(origin):server.library_links[index]=target/alias.relative_to(origin)
    for _,_,bak in backups:
        try:bak.unlink()
        except OSError:pass
    return dict(name=name,files=len(staged),volumes=len(rows))


def signature(path):
    """Candidate match only. Ignore mutable calibration, sample three payload blocks."""
    with path.open('rb') as f:
        size=os.fstat(f.fileno()).st_size
        h=hashlib.sha256(str(size).encode())
        h.update(f.read(40))
        f.seek(52)
        h.update(f.read(972))
        for offset in (1024, max(1024,size//2), max(1024,size-4096)):
            f.seek(offset)
            h.update(f.read(4096))
        return h.hexdigest()


def preview(con,record,path):
    import base64
    token=stamp(path.stat())
    con.execute('CREATE TABLE IF NOT EXISTS thumbs (id TEXT PRIMARY KEY, version TEXT, pixels TEXT)')
    hit=con.execute('SELECT pixels FROM thumbs WHERE id=? AND version=?',(record['id'],token)).fetchone()
    if hit:
        return json.loads(hit[0])
    try:
        import remote
    except ImportError:
        return None
    with path.open('rb') as f:
        meta,raw=remote.render(f,dict(axis='XY',pos=None,radius=0,quality='tiny'))
    step=max(1,math.ceil(max(meta['w'],meta['h'])/88))
    pixels=remote.np.frombuffer(raw,dtype='u1').reshape(meta['h'],meta['w'])[::step,::step]
    image=dict(w=pixels.shape[1],h=pixels.shape[0],data=base64.b64encode(pixels.tobytes()).decode())
    con.execute('INSERT OR REPLACE INTO thumbs VALUES (?,?,?)',(record['id'],token,json.dumps(image)))
    con.execute('DELETE FROM thumbs WHERE rowid IN (SELECT rowid FROM thumbs ORDER BY rowid DESC LIMIT -1 OFFSET 2000)')
    return image


def reconnect_sources(server,base,root,con,lookup,items):
    if not isinstance(items,list) or not 1<=len(items)<=500:
        raise ValueError('Select up to 500 missing records.')
    planned=[]
    for item in items:
        row=lookup(item['id'])
        old=Path(row['path'])
        if 'index' in item:
            path=input_path(server,item['index'])
        else:
            import browser_files
            path=browser_files.resolve(server,item,item['file'])
        if old.exists() or old.is_symlink() or path.name!=old.name or not path.is_file() or path.suffix.lower() not in FORMATS:
            raise ValueError('Choose an offline source with the same filename.')
        if con.execute('SELECT 1 FROM volumes WHERE path=?',(str(path),)).fetchone():
            raise ValueError('Already indexed: '+path.name)
        key=json.loads(row['meta']).get('sample')
        if not key or signature(path)!=key:
            raise ValueError('Source sample unavailable or different: '+path.name)
        if any(path==p or row['id']==r['id'] for r,p in planned):
            raise ValueError('Ambiguous source: '+path.name)
        planned.append((row,path))
    created=[]
    try:
        for row,path in planned:
            if not authorized(base,path,True):raise ValueError('Unrecognized source')
            folder=safe_dir(safe_dir(root,row['project']),row['day'])
            uid=row['id']
            link=link_file(folder,path,uid,"_"+secrets.token_hex(6))
            created.append(link)
            con.execute('UPDATE volumes SET path=?,link=?,updated=? WHERE id=?',
                        (str(path),link.name,dt.datetime.now().isoformat(),uid))
            if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='thumbs'").fetchone():
                con.execute('DELETE FROM thumbs WHERE id=?',(uid,))
        con.commit()
    except Exception:
        for link in created:link.unlink(missing_ok=True)
        raise
    for row,path in planned:
        old=root/row['project']/row['day']/row['link']
        try:
            if old.is_symlink() and old.resolve()==Path(row['path']):old.unlink()
            elif old.suffix=='.tslink' and not old.is_symlink() and old.read_text(encoding='utf8')==row['path']:old.unlink()
        except OSError:pass
    return len(planned)


def mask_grid(path, expected):
    with path.open('rb') as f:
        info=os.fstat(f.fileno())
        if stamp(info)!=expected:raise ValueError('Source changed. Reopen mask and original.')
        head=f.read(1024)
    if len(head)!=1024:raise ValueError('Incomplete header')
    endian='>' if head[212]==17 else '<'
    dims=struct.unpack_from(endian+'3i',head)
    axes=struct.unpack_from(endian+'3i',head,64)
    if axes==(0,0,0):axes=(1,2,3)
    if sorted(axes)!=[1,2,3] or min(dims)<=0:raise ValueError('Invalid mask grid')
    grid=struct.unpack_from(endian+'3i',head,28)
    cell=struct.unpack_from(endian+'3f',head,40)
    spacing=[x/n if n>0 else 0 for x,n in zip(cell,grid)]
    return (dims,axes),spacing,identity(info)


def sync_mask_spacing(server,data,work):
    if data.get('confirmed') is not True:raise ValueError('Confirm mask header write')
    mask=input_path(server,data['index'])
    source=input_path(server,data['source'])
    if mask.samefile(source):raise ValueError('Mask must be separate from the original')
    a,spacing,version=mask_grid(source,data['sourceStamp'])
    b,_,observed=mask_grid(mask,data['stamp'])
    if a!=b:raise ValueError('Mask dimensions or axis order differ')
    if not all(math.isfinite(x) and x>0 for x in spacing):raise ValueError('Invalid original spacing')
    if identity(source.stat())!=version:raise ValueError('Original changed')
    result=write_spacing(mask,data['stamp'],spacing,work,False,observed)
    server.library_identity[data['index']]=identity(mask.stat())
    return result


def catalog(server,base,work,action,data):
    if getattr(server,'web_owner',False):
        if not server.guard(_library_parent(work),True) or not server.guard(work,True):
            raise ValueError('Outside work root')
        if action in ('spacing','restore','sync_mask_spacing'):
            raise ValueError('Source header writes are disabled on the web')
    elif server.guard:
        raise ValueError('Local desktop only')
    if not isinstance(data,dict):
        raise ValueError('Local desktop only')
    if action=='sync_mask_spacing':return sync_mask_spacing(server,data,work)
    if action=='pin':
        folder=safe_dir(base,'Project')
        marker=folder/'.workspace.json'
        tmp=folder/(secrets.token_hex(12)+'.tmp')
        with tmp.open('x',encoding='utf8') as out:
            json.dump(dict(path=str(work)),out)
        tmp.replace(marker)
        server.pinned=next(k for k,v in server.destinations.items() if v==work)
        return True
    if action in ('spacing','restore'):
        path=input_path(server,data['index'])
        observed=server.library_identity.get(data['index'])
        if not observed or read_path(server,data['index'])!=path:raise ValueError('Preview the original file first')
        info=write_spacing(path,data['stamp'],data.get('spacing'),work,action=='restore',observed)
        server.library_identity[data['index']]=identity(path.stat())
        return info
    root=safe_dir(_library_parent(work),'Library')
    db=root/'catalog.sqlite3'
    if db.is_symlink() or db.resolve()!=db:
        raise ValueError('Invalid catalog')
    with closing(sqlite3.connect(db,timeout=10)) as con, con:
        con.row_factory=sqlite3.Row
        con.execute('CREATE TABLE IF NOT EXISTS volumes (id TEXT PRIMARY KEY, path TEXT UNIQUE, project TEXT, day TEXT, link TEXT, meta TEXT, updated TEXT)')
        con.execute('CREATE TABLE IF NOT EXISTS collections (name TEXT PRIMARY KEY, query TEXT)')
        if action in ('folders','createFolder','renameFolder','renameDate','deleteDate'):
            return manage_groups(server,work,root,con,action,data)
        def describe(r,check=False):
            project,day=group(r['project'],r['day'])
            link=root/project/day/r['link']
            path=Path(r['path'])
            info=dict(id=r['id'],project=project,date=day,link=str(link),name=path.name,label=str(path),kind='Reference' if link.suffix=='.tslink' else 'Symlink',updated=r['updated'],**json.loads(r['meta']))
            if check:
                info['status']=('Offline' if not path.is_file() else 'Ready' if valid(link,path) else 'Repair')
            return info
        def valid(link,path):
            if link.parent.resolve()!=link.parent or path.resolve()!=path:
                return False
            if link.suffix=='.tslink':
                return not link.is_symlink() and link.is_file() and link.read_text(encoding='utf8')==str(path)
            return link.is_symlink() and link.resolve()==path
        def lookup(key):
            r=con.execute('SELECT * FROM volumes WHERE id=?',(key,)).fetchone()
            if not r:
                raise ValueError('Unknown record. Check working directory.')
            if Path(r['link']).name!=r['link'] or r['link'] in ('.','..'):
                raise ValueError('Invalid link')
            group(r['project'],r['day'])
            return r
        if action in ('collections','saveFilter','dropFilter'):
            if action!='collections':
                name=data['name'].strip()
                if not 1<=len(name)<=60:raise ValueError('Enter a collection name (1–60 characters).')
                if action=='saveFilter':
                    query=data['query']
                    if not isinstance(query,dict) or len(json.dumps(query))>32000:raise ValueError('Invalid filter')
                    con.execute('INSERT OR REPLACE INTO collections VALUES (?,?)',(name,json.dumps(query)))
                else:con.execute('DELETE FROM collections WHERE name=?',(name,))
            return [dict(name=r[0],query=json.loads(r[1])) for r in con.execute('SELECT name,query FROM collections ORDER BY name COLLATE NOCASE')]
        if action=='relink':
            return reconnect_sources(server,base,root,con,lookup,data['items'])
        if action in ('thumbnail','scan'):
            r=lookup(data['id'])
            path=Path(r['path'])
            if (server.guard and not server.guard(path)) or not authorized(base,path) or path.resolve()!=path or not path.is_file():raise ValueError('Source unavailable')
            if action=='thumbnail':return preview(con,r,path)
            meta=json.loads(r['meta'])
            key=signature(path)
            if meta.get('sample') and key!=meta['sample']:raise ValueError('Source changed: '+path.name)
            meta['sample']=key
            con.execute('UPDATE volumes SET meta=? WHERE id=?',(json.dumps(meta),r['id']))
            return key
        if action=='delete':
            ids=[str(x) for x in (data.get('ids') or []) if isinstance(x,str) and x]
            con.execute('CREATE TABLE IF NOT EXISTS thumbs (id TEXT PRIMARY KEY, version TEXT, pixels TEXT)')
            deleted=[]
            removed_rows=[]
            for uid in ids:
                r=con.execute('SELECT * FROM volumes WHERE id=?',(uid,)).fetchone()
                if not r:continue
                removed_rows.append(dict(id=r['id'],path=r['path'],project=r['project'],day=r['day'],link=r['link'],meta=r['meta'],updated=r['updated']))
                p_orig=Path(r['path']) if r['path'] else None
                try:
                    link_dir=safe_dir(safe_dir(root,r['project']),r['day'])
                    link_p=link_dir/r['link'] if r['link'] else None
                    if link_p and (link_p.is_symlink() or (p_orig and valid(link_p,p_orig))):
                        link_p.unlink(missing_ok=True)
                except (OSError,ValueError):
                    pass
                con.execute('DELETE FROM volumes WHERE id=?',(uid,))
                con.execute('DELETE FROM thumbs WHERE id=?',(uid,))
                deleted.append(uid)
            con.commit()
            return {'deleted':deleted,'count':len(deleted),'rows':removed_rows}
        if action=='restore_deleted':
            restored=0
            for item in (data.get('rows') or []):
                try:
                    project,day=group(item['project'],item['day'])
                    p_orig=Path(item['path'])
                    link_dir=safe_dir(safe_dir(root,project),day)
                    link_p=link_dir/item['link']
                    if not link_p.exists() and not link_p.is_symlink() and p_orig.is_file():
                        try:os.symlink(p_orig,link_p)
                        except OSError:link_p.write_text(str(p_orig),encoding='utf8')
                    con.execute('INSERT OR REPLACE INTO volumes VALUES (?,?,?,?,?,?,?)',(item['id'],item['path'],project,day,item['link'],item['meta'],item['updated']))
                    restored+=1
                except Exception:
                    pass
            con.commit()
            return {'restored':restored}
        if action=='list':
            return [describe(r,not data.get('lazy')) for r in con.execute('SELECT * FROM volumes ORDER BY day DESC, path')]
        result=[]
        retired=[]
        active={}
        for item in data['items']:
            now=dt.datetime.now().isoformat(timespec='seconds')
            if action=='register':
                index=item['index']
                path=input_path(server,index)
                if not authorized(base,path,True):
                    raise ValueError('Source authorization failed')
                row=con.execute('SELECT * FROM volumes WHERE path=?',(str(path),)).fetchone()
                uid=row['id'] if row else secrets.token_hex(16)
                if not row and isinstance(item.get('hint'),dict) and not item.get('project'):
                    hint=item['hint']
                    try:
                        item['project'],item['date']=group(hint.get('project'),hint.get('date'))
                    except ValueError:
                        pass
            else:
                uid=item['id']
                row=lookup(uid)
                path=Path(row['path'])
            if action in ('register','move','repair','open'):
                if (server.guard and not server.guard(path)) or not authorized(base,path) or path.suffix.lower() not in FORMATS or not path.is_file() or path.resolve()!=path:
                    raise ValueError('Offline or unrecognized source: '+path.name)
                def_proj=(work.parent.name if _is_date_dir(work) else 'Inbox')
                def_day=(work.name.replace('-','') if _is_date_dir(work) else infer_date(path))
                project,day=group(item.get('project') or (row['project'] if row else def_proj),item.get('date') or (row['day'] if row else def_day)) if action in ('register','move') else group(row['project'],row['day'])
                folder=safe_dir(safe_dir(root,project),day)
                current=folder/row['link'] if row and (project,day)==(row['project'],row['day']) else None
                link=current if current and valid(current,path) else link_file(folder,path,uid)
                if not valid(link,path):
                    raise ValueError('Link mismatch')
                if not row:
                    con.execute('INSERT INTO volumes VALUES (?,?,?,?,?,?,?)',(uid,str(path),project,day,link.name,json.dumps(dict(sample=signature(path))),now))
                elif (project,day,link.name)!=(row['project'],row['day'],row['link']):
                    old=root/row['project']/row['day']/row['link']
                    con.execute('UPDATE volumes SET project=?,day=?,link=?,updated=? WHERE id=?',(project,day,link.name,now,uid))
                    if old!=link and ('__'+uid[:12]+path.suffix) in old.name:
                        retired.append((old,path))
                with server.input_lock:
                    if path not in server.inputs:server.inputs+=(path,)
                    index=server.inputs.index(path)
                    active[path]=link
                result.append(dict(describe(lookup(uid)),index=index))
            elif action=='update':
                meta=json.loads(row['meta'])
                if 'position' in item:
                    point=item['position']
                    xyz=point['xyz']
                    if point['axis'] not in ('XY','XZ','YZ') or len(xyz)!=3 or not all(type(v)==int and 0<=v<65536 for v in xyz):
                        raise ValueError('Invalid slice position')
                    meta['position']=dict(axis=point['axis'],xyz=xyz,version=str(point['version'])[:200])
                if 'favorite' in item:meta['favorite']=bool(item['favorite'])
                if item.get('visit'):meta['visited']=dt.datetime.now().isoformat()
                if 'tags' in item:
                    tags=item['tags']
                    if not isinstance(tags,list) or len(tags)>200 or any(not isinstance(s,str) or not 0<len(s)<=100 for s in tags):
                        raise ValueError('Use up to 200 tags, 100 characters each')
                    meta['tags']=tags
                if 'review' in item:
                    meta['review']={k:v for k,v in item['review'].items() if k in QC}
                if 'alias' in item:meta['alias']=str(item['alias'])[:150]
                con.execute('UPDATE volumes SET meta=?,updated=? WHERE id=?',(json.dumps(meta),now,uid))
                result.append(describe(lookup(uid)))
            else:
                raise ValueError('Unknown operation')
        # Publish the new mapping only after all rows have been committed.
        con.commit()
        if active:
            with server.input_lock:
                for index,source in enumerate(server.inputs):
                    if source in active:server.library_links[index]=active[source]
            for old,path in retired:
                try:
                    if old!=active[path] and valid(old,path):
                        old.unlink()
                except OSError:
                    # An open Explorer window can delay cleanup of an old shortcut.
                    pass
        return result
