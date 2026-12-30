"""Project library shared by named date sessions and project-wide sessions."""
from pathlib import Path
from contextlib import contextmanager
import datetime
import zlib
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
    try:
        with tmp.open('x') as out:
            json.dump(data,out)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp,path/MARK)
        sync_dir(path)
    finally:
        tmp.unlink(missing_ok=True)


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
    uid=secrets.token_hex(16)
    payload=None
    if action=='duplicate':
        original=latest(path)
        _,doc=read_doc(original)
        if doc.get('format')=='tomospace-project' and doc.get('entries')==[]:
            payload=original.read_bytes()[37:]
        else:
            doc.update(id=uid,name=title)
    else:
        doc=dict(format='tomospace-project',version=2,name=title,entries=[],ui={'page':'start'})
    new.mkdir(mode=0o700)
    folder=safe_dir(new,'Project')
    target=folder/(title+'.tsp')
    with target.open('xb') as out:
        out.write(b'TSP2'+uid.encode()+b'\n')
        out.write(payload or gzip.compress(json.dumps(doc).encode()))
        out.flush()
        os.fsync(out.fileno())
    sync_dir(folder)
    store(new,dict(label=title,project=project,date=date))
    return dict(path=str(new),name=target.name,label=title,uid=uid,revision=revision(target.stat()))

# Project storage is independent of the UI and of the volume cache.

LIMIT = 512 * 1024**2


class Conflict(ValueError):
    pass


@contextmanager
def writer(folder):
    """Serialize compare/replace across local processes and Slurm jobs."""
    if os.name == 'nt':
        import msvcrt
        with check(folder, folder/'.writer.lock').open('a+b') as handle:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
            try:
                yield
            finally:
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
    else:
        import fcntl
        fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            os.close(fd)


def sync_dir(folder):
    if os.name != 'nt':
        fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def revision(stat):
    return f'{stat.st_ino:x}-{stat.st_mtime_ns:x}-{stat.st_size:x}'


def read_doc(path):
    try:
        with path.open('rb') as src:
            marker = src.read(37)
            if not re.fullmatch(rb'TSP2[a-f0-9]{32}\n', marker):
                raise ValueError('Invalid project header')
            with gzip.GzipFile(fileobj=src) as stream:
                raw = stream.read(LIMIT+1)
            if len(raw)>LIMIT:
                raise ValueError('Project too large')
            doc = json.loads(raw)
            if not isinstance(doc, dict):
                raise ValueError('Invalid project body')
            return marker[4:36].decode(), doc
    except (EOFError, gzip.BadGzipFile, zlib.error, RecursionError) as exc:
        raise ValueError('Damaged project. Try a recovery point.') from exc


def snapshots(archive, stem, kind):
    pattern = re.compile(re.escape(stem)+r'-\d{8}-\d{6}-'+kind+r'-[0-9a-f]{12}\.tsp')
    return sorted((p for p in archive.iterdir() if pattern.fullmatch(p.name)
                   and not p.is_symlink() and p.is_file()),key=lambda p:p.stat().st_mtime_ns,reverse=True)


def snapshot_path(archive, stem, kind):
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    return archive/f'{stem}-{stamp}-{kind}-{secrets.token_hex(6)}.tsp'


def newer_copy(archive, target, stat):
    for p in snapshots(archive,target.stem,'auto'):
        if p.stat().st_mtime_ns <= stat.st_mtime_ns:
            break
        return p.name
    return ''


def validate_graph(nodes):
    """Check node boundaries and links without materializing annotation arrays."""
    def link(value):
        if isinstance(value,dict) or (isinstance(value,list) and
                (len(value)!=1 or type(value[0]) is not int or not 0<=value[0]<len(nodes))):
            raise ValueError('Invalid project link')
    if len(nodes)>5000000:
        raise ValueError('Too many project nodes')
    for i,node in enumerate(nodes):
        if not isinstance(node,list) or len(node)!=2:
            raise ValueError('Invalid project node')
        kind,fields=node
        if not i and kind!='obj':
            raise ValueError('Invalid project root')
        if kind=='obj':
            if not isinstance(fields,list):
                raise ValueError('Invalid project fields')
            for pair in fields:
                if (not isinstance(pair,list) or len(pair)!=2 or not isinstance(pair[0],str)
                        or pair[0] in ('constructor','prototype','__proto__')):
                    raise ValueError('Invalid project field')
                link(pair[1])
        elif kind in ('set','list') and isinstance(fields,list):
            for value in fields:
                link(value)
        elif kind=='plane' and type(fields) is int:
            continue
        elif kind not in ('Uint8Array','Uint8ClampedArray','Uint16Array','Uint32Array','Float32Array',
                          'Float64Array','Int8Array','Int16Array','Int32Array') or not isinstance(fields,str):
            raise ValueError('Unknown project node')
    entries=dict(nodes[0][1]).get('entries')
    if not isinstance(entries,list) or nodes[entries[0]][0]!='list':
        raise ValueError('Missing project entries')


def commit(folder, archive, name, stream, size, expected, auto=False):
    """Validate before taking the writer lock. Never truncate a live project."""
    tmp = archive/(secrets.token_hex(16)+'.tmp')
    try:
        with tmp.open('xb') as out:
            while size:
                block = stream.read(min(size, 2**20))
                if not block:
                    raise ValueError('Incomplete project')
                out.write(block)
                size -= len(block)
            out.flush()
            os.fsync(out.fileno())
        uid, doc = read_doc(tmp)
        if (doc.get('format')!='TomoSpace/2' or doc.get('schema',1)!=1 or
                doc.get('id')!=uid or not isinstance(doc.get('data'),list) or not doc['data']
                or doc.get('name')!=name[:-4]):
            raise ValueError('Project header, format or name mismatch')
        validate_graph(doc["data"])
        del doc
        stem = name[:-4]
        with writer(folder):
            main = check(folder,folder/name)
            target = snapshot_path(archive,stem,'auto') if auto else main
            if not auto:
                current = revision(main.stat()) if main.exists() else 'new'
                if current != expected:
                    raise Conflict('Session changed on disk. Use Save As to keep your edits or reopen the latest session.')
                if current!='new':
                    backup = snapshot_path(archive,stem,'prev')
                    stage = tmp.with_suffix('.bak')
                    try:
                        with main.open('rb') as src, stage.open('xb') as out:
                            shutil.copyfileobj(src,out)
                            out.flush()
                            os.fsync(out.fileno())
                        stage.replace(backup)
                        sync_dir(archive)
                    finally:
                        stage.unlink(missing_ok=True)
            # Assign commit time under lock, even for overlapping uploads.
            os.utime(tmp,None)
            tmp.replace(target)
            sync_dir(target.parent)
            try:
                for stale in snapshots(archive,stem,'auto' if auto else 'prev')[5:]:
                    stale.unlink(missing_ok=True)
            except OSError:
                pass  # Retention failure must not invalidate an acknowledged save.
            return dict(file=target.name, revision=revision(target.stat()))
    finally:
        tmp.unlink(missing_ok=True)
