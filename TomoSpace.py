import library_store, sqlite3, volume_source
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import argparse, datetime as dt, glob, gzip, hashlib, shutil
import tempfile, json, gzip, secrets, webbrowser, os, threading, re
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
FEATURES={'Export','Project','Image','Measure','ROI','Volume','Movie','Model','Summary','Selection'}
folders={}

def _prefs_path():
    p = Path.home() / '.tomospace' / 'prefs.json'
    p.parent.mkdir(parents=True, exist_ok=True)
    return p
def read_prefs():
    try:
        p = _prefs_path()
        if p.is_file():
            d = json.loads(p.read_text('utf-8'))
            if isinstance(d, dict): return d
    except Exception:
        pass
    return {}
def write_prefs(patch):
    try:
        cur = read_prefs()
        if isinstance(patch, dict):
            for k, v in patch.items():
                if k in ('theme',) and isinstance(v, str) and len(v) <= 32:
                    cur[k] = v
        _prefs_path().write_text(json.dumps(cur), 'utf-8')
        return cur
    except Exception:
        return {}

def feature_folder(feature,root=None):
    if feature not in FEATURES:
        raise ValueError('Unknown feature')
    path=(root or ROOT)/feature
    path.mkdir(exist_ok=True)
    if path.resolve()!=path:
        raise ValueError('Invalid output directory')
    return path
def next_slice(server, minimum=1):
    with server.slice_lock:
        server.last_slice=max(server.last_slice+1,minimum)
        return server.last_slice

def input_files(patterns):
    paths={}
    for pattern in patterns:
        pattern=os.path.expanduser(pattern)
        matches=[pattern] if os.path.isfile(pattern) else sorted(glob.glob(pattern,recursive=True))
        if not matches:
            raise ValueError('No files matched '+pattern)
        for name in matches:
            path=Path(name).resolve()
            if path.suffix.lower() not in {'.mrc','.map','.rec','.st'} or not path.is_file():
                continue
            paths.setdefault(path,None)
    if patterns and not paths:
        raise ValueError('No MRC volumes found')
    return tuple(paths)

def pick_local(kind):
    # A desktop picker supplies paths that browser File handles deliberately omit.
    import tkinter as tk
    from tkinter import filedialog
    app=tk.Tk()
    try:
        app.withdraw()
        app.attributes('-topmost',True)
        if kind=='volumes':
            return filedialog.askopenfilenames(parent=app,title='Open tomograms',
                filetypes=[('Tomograms','*.mrc *.rec *.map *.st')])
        return filedialog.askdirectory(parent=app,mustexist=True,
            title='MDOC directory' if kind=='mdoc' else 'Working Directory')
    finally:
        app.destroy()

def read_mdocs(path,guard=None):
    if not path.is_absolute():
        raise ValueError('Enter an absolute MDOC path')
    paths=path.iterdir() if path.is_dir() else [path]
    records=[]
    for item in paths:
        if item.suffix.lower()!='.mdoc' or not item.is_file() or item.stat().st_size>16*2**20:
            continue
        if guard and not guard(item):continue
        fields={}
        with item.open(encoding='utf-8-sig',errors='replace') as f:
            for line in f:
                key,_,value=line.partition('=')
                key=key.strip().lower()
                if key in ('imagefile','imagesize','pixelspacing','binning'):
                    fields.setdefault(key,value.strip())
        records.append(dict(name=item.name,**fields))
    if not records:
        raise ValueError('No MDOC files found')
    return records

def link_volume(root,source,stem,factor):
    if not isinstance(factor,int) or not 1<=factor<=10**6 or not source.is_file():
        raise ValueError('Invalid source or bin factor')
    if not isinstance(stem,str) or not stem or re.search(r'[<>:"/\\|?*\x00-\x1f]',stem):
        raise ValueError('Invalid volume name')
    folder=feature_folder('Volume',root)/f'bin{factor}'
    folder.mkdir(exist_ok=True)
    if folder.resolve()!=folder:
        raise ValueError('Invalid bin folder')
    for n in range(1,10000):
        suffix='' if n==1 else f'_{n:03}'
        target=folder/f'{stem}{suffix}_bin{factor}.mrc'
        if target.exists() and target.samefile(source):
            return 'symlink' if target.is_symlink() else 'hardlink'
        try:
            try:
                target.symlink_to(source)
                return 'symlink'
            except OSError as exc:
                if getattr(exc,'winerror',0)!=1314:
                    raise
                # Same-volume fallback only. Never copy or overwrite a volume.
                target.hardlink_to(source)
                return 'hardlink'
        except FileExistsError:
            continue
    raise ValueError('Too many conflicting volume names')

class Handler(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(self,format,*args):
        # A closed or redirected console must not interrupt the HTTP response.
        pass
    def reply(self,text,mime='text/plain',code=200):
        data=text.encode('utf8')
        use_gzip=len(data)>=4096 and 'gzip' in self.headers.get('Accept-Encoding','').lower()
        if use_gzip:
            data=gzip.compress(data,compresslevel=5)
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        if use_gzip:
            self.send_header('Content-Encoding','gzip')
            self.send_header('Vary','Accept-Encoding')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','SAMEORIGIN' if getattr(self,'analysis',False) else 'DENY')
        self.end_headers()
        self.wfile.write(data)
    def handle_one_request(self):
        try:
            return super().handle_one_request()
        except (ConnectionResetError, BrokenPipeError):
            self.close_connection = True

    def do_GET(self):
        if self.headers.get('Host')!=self.server.host:
            return self.send_error(404)
        clean_path=self.path.split('?',1)[0]
        if clean_path=='/prefs':
            return self.reply(json.dumps(read_prefs()),'application/json')
        if clean_path.startswith('/modules/'):
            fname=clean_path[len('/modules/'):]
            if not fname or '/' in fname or '\\' in fname or '..' in fname:
                return self.send_error(404)
            mod_file=(getattr(self.server,'assets',ROOT)/'outputs'/'modules'/fname)
            if not mod_file.is_file():
                return self.send_error(404)
            ctype='text/css; charset=utf-8' if fname.endswith('.css') else 'application/javascript; charset=utf-8' if fname.endswith('.js') else 'text/plain; charset=utf-8'
            return self.reply(mod_file.read_text(encoding='utf8'),ctype)
        if clean_path!='/':
            return self.send_error(404)
        html_path=getattr(self.server,'assets',ROOT)/'outputs/TomoSpace.html'
        st=html_path.stat()
        ckey=(str(html_path),st.st_mtime_ns,st.st_size)
        cache=getattr(self.server,'_html_cache',None)
        if cache and cache[0]==ckey:
            html=cache[1]
        else:
            html=html_path.read_text(encoding='utf8')
            self.server._html_cache=(ckey,html)
        pinned=self.server.pinned if not self.server.guard else ''
        setup='window.localOutput='+json.dumps(dict(key=TOKEN,streaming=hasattr(self.server,'stream'),desktop=getattr(self.server,'desktop',True),path=str(self.server.destinations[pinned]),defaultPath=str(ROOT),directory=pinned,inputCount=0 if hasattr(self.server,'stream') else self.server.initial_count)).replace('<',r'\u003c')+';'
        self.reply(html.replace('<script>','<script>'+setup,1),'text/html')
    def project_request(self):
        from urllib.parse import quote
        import session_store as sessions
        # Never resolve an arbitrary path supplied by a project document.
        root=self.server.destinations[self.headers.get('X-Directory','')]
        folder=feature_folder('Project',root)
        archive=library_store.safe_dir(folder,'.recovery')
        action=self.path.split('/')[-1]
        size=int(self.headers.get('Content-Length','0'))
        if not 0<=size<=512*1024*1024:
            raise ValueError('Invalid project size')
        def valid(name):
            return isinstance(name,str) and re.fullmatch(r'[\w .()-]{1,144}\.tsp',name) and (folder/name).resolve()==folder/name
        with self.server.project_lock:
            if action=='layout':
                file=feature_folder('Project',ROOT)/'.layout.json'
                if file.resolve()!=file:raise ValueError('Invalid layout path')
                if size==0:return self.reply(file.read_text(encoding='utf8') if file.is_file() else '{}')
                if size>16384:raise ValueError('Invalid layout size')
                body=json.loads(self.rfile.read(size))
                tmp=file.with_name(secrets.token_hex(16)+'.tmp')
                try:
                    with tmp.open('x',encoding='utf8') as out:json.dump(body,out)
                    tmp.replace(file)
                finally:tmp.unlink(missing_ok=True)
                return self.reply('OK')
            if action=='list':
                items=[dict(name=f.name,time=f.stat().st_mtime_ns//1000000,archived=base==archive)
                       for base in (folder,archive) for f in base.glob('*.tsp')
                       if valid(f.name) and f.is_file() and not f.is_symlink()]
                return self.reply(json.dumps(sorted(items,key=lambda x:-x['time'])[:80]))
            if action in ('ref','resolve'):
                if not 0<size<4096: raise ValueError('Invalid source')
                key=self.rfile.read(size).decode()
                # Only files previously authorized through the launcher are remembered.
                links=feature_folder('Project',ROOT)/'.links'
                links.mkdir(exist_ok=True)
                if links.resolve()!=links: raise ValueError('Invalid links directory')
                if action=='ref':
                    if key.startswith('saved:'):
                        source=self.server.saved_volumes[self.headers.get('X-Directory',''),key[6:]]
                        if not source.is_file() or source.resolve()!=source:raise ValueError('Missing saved volume')
                        with self.server.input_lock:
                            if source not in self.server.inputs:self.server.inputs+=(source,)
                            index=self.server.inputs.index(source)
                    else:index=int(key)
                    if not 0<=index<len(self.server.inputs):raise ValueError('Missing input')
                    path=str(self.server.inputs[index].resolve())
                    tag=hashlib.sha256(path.encode()).hexdigest()
                    dest=links/tag
                    if not dest.exists():
                        with dest.open('x',encoding='utf8') as out: out.write(path)
                    return self.reply(tag)
                if not re.fullmatch('[a-f0-9]{64}',key):raise ValueError('Invalid source reference')
                dest=links/key
                if not dest.exists() and ROOT==Path.home()/'.local'/'state'/'tomospace'/'profile':
                    dest=Path.home()/'TomoSpace'/'Project'/'.links'/key
                if dest.resolve()!=dest or not dest.is_file():return self.reply('null')
                raw=dest.read_text(encoding='utf8')
                path=Path(raw)
                if self.server.guard and not self.server.guard(path):return self.reply('null')
                if hashlib.sha256(raw.encode()).hexdigest()!=key or path.suffix.lower() not in ('.mrc','.st','.map','.rec') or not path.is_file():
                    return self.reply('null')
                with self.server.input_lock:
                    if path not in self.server.inputs:self.server.inputs+=(path,)
                    index=self.server.inputs.index(path)
                return self.reply(json.dumps(dict(index=index,name=path.name,label=str(path))))
            if action=='open':
                if not 0<size<=1024:raise ValueError('Invalid project')
                name=self.rfile.read(size).decode()
                if name.startswith('archive:'):
                    folder=archive
                    name=name[8:]
                if not valid(name):raise ValueError('Invalid project name')
                with (folder/name).open('rb') as src:
                    stat=os.fstat(src.fileno())
                    newer=sessions.newer_copy(archive,folder/name,stat) if folder!=archive else ''
                    self.send_response(200)
                    self.send_header('X-Revision',sessions.revision(stat))
                    if folder!=archive and (root/sessions.MARK).is_file():
                        self.send_header('X-Managed-Session','1')
                    if newer:
                        self.send_header('X-Recovery',quote(newer))
                    self.send_header('Content-Type','application/octet-stream')
                    self.send_header('Content-Length',str(os.fstat(src.fileno()).st_size))
                    self.send_header('Cache-Control','no-store')
                    self.end_headers()
                    shutil.copyfileobj(src,self.wfile)
                return
            if action not in ('save','auto') or size<40:raise ValueError('Invalid project')
            name=unquote(self.headers.get('X-Project',''))
            if not valid(name):raise ValueError('Invalid project name')
            try:
                result=sessions.commit(folder, archive, name, self.rfile, size,
                                       self.headers.get('X-Revision','new'), action=='auto')
            except sessions.Conflict as exc:
                return self.reply(str(exc),code=409)
            return self.reply(json.dumps(result),'application/json')

    def browse_projects(self):
        # Read-only navigation. Never prepare or pin a folder while browsing.
        size=int(self.headers['Content-Length'])
        if not 0<size<=32768:raise ValueError('Invalid directory')
        raw=json.loads(self.rfile.read(size))['path']
        path=Path(raw).expanduser()
        if not path.is_absolute():raise ValueError('Enter an absolute server path')
        path=path.resolve(strict=True)
        if path.name=='.recovery' and path.parent.name=='Project':path=path.parent
        if path.name=='Project' and not (path/'Project').is_dir():path=path.parent
        roots=list(dict.fromkeys([*getattr(self.server,'roots',()),*self.server.destinations.values()]))
        def allowed(p):
            return any(p.is_relative_to(root) for root in roots) and (
                not self.server.guard or self.server.guard(p,True))
        if self.server.guard and not allowed(path):raise ValueError('Choose a configured location or use Browse to select a workspace first.')
        folders=[]
        with os.scandir(path) as items:
            for item in items:
                if item.name.startswith('.') or item.name=='Project':continue
                if item.is_dir(follow_symlinks=False):folders.append(item.name)
        files=[]
        seen_tsp = set()
        for folder in (path, path/'Project', path/'Project'/'.recovery'):
            if not folder.is_dir() or folder.resolve()!=folder:continue
            for f in folder.glob('*.tsp'):
                if not f.is_symlink() and f.is_file() and re.fullmatch(r'[\w .()-]{1,144}\.tsp',f.name):
                    key_tsp = (folder==path, folder.name=='.recovery', f.name)
                    if key_tsp in seen_tsp: continue
                    seen_tsp.add(key_tsp)
                    files.append(dict(name=f.name,direct=(folder==path),archive=(folder.name=='.recovery'),time=f.stat().st_mtime_ns//1000000))
        files.sort(key=lambda r:(r['archive'],-r['time']))
        return self.reply(json.dumps(dict(path=str(path),roots=[str(p) for p in roots if allowed(p)],
            up=str(path.parent) if path.parent!=path and allowed(path.parent) else None,
            folders=sorted(folders,key=str.casefold),files=files)),'application/json')

    def session_dates(self):
        size=int(self.headers['Content-Length'])
        if not 0<size<=32768:raise ValueError('Invalid request')
        data=json.loads(self.rfile.read(size))
        raw_path=data.get('path') or str(self.server.work_root or ROOT)
        base=Path(raw_path).expanduser()
        if not base.is_absolute() or not base.is_dir():
            raise ValueError('Select an existing workspace folder.')
        base=base.resolve(strict=True)
        if self.server.guard and not self.server.guard(base,True):
            raise ValueError('Outside work root')
        name=(data.get('name') or '').strip()
        # If base itself is a date dir, step up to its parent session root or work root
        sessions=[]
        try:
            with os.scandir(base) as it:
                for item in it:
                    if item.name.startswith('.') or item.name in ('Export','Project','Library','Volume','Image','Measure','ROI','Model','Selection','Summary'):
                        continue
                    if item.is_dir(follow_symlinks=False):
                        sessions.append(item.name)
        except OSError:
            pass
        sessions.sort(key=str.casefold)
        dates=[]
        legacy=[]
        session_dir=None
        if name:
            if not re.fullmatch(r'[\w .()-]{1,64}',name) or name.startswith('.') or name.endswith('.'):
                raise ValueError('Invalid session name.')
            cand=base/name
            if cand.is_dir() and cand.resolve()==cand:
                session_dir=cand
        elif re.fullmatch(r'\d{4}-\d{2}-\d{2}', base.name):
            session_dir=base.parent
            if self.server.guard and not self.server.guard(session_dir,True):session_dir=None
            if session_dir:name=session_dir.name
        if session_dir and session_dir.is_dir():
            try:
                with os.scandir(session_dir) as it:
                    for item in it:
                        if item.is_dir(follow_symlinks=False) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', item.name):
                            dpath=session_dir/item.name
                            tsps=[]
                            for folder in (dpath/'Project', dpath, dpath/'Project'/'.recovery'):
                                if not folder.is_dir() or folder.resolve()!=folder:continue
                                for f in folder.glob('*.tsp'):
                                    if not f.is_symlink() and f.is_file() and re.fullmatch(r'[\w .()-]{1,144}\.tsp',f.name):
                                        tsps.append((folder.name=='.recovery', -(f.stat().st_mtime_ns//1000000), f.name, folder==dpath, folder.name=='.recovery', f.stat().st_mtime_ns//1000000))
                            tsps.sort()
                            best=tsps[0] if tsps else None
                            dates.append(dict(
                                date=item.name,
                                path=str(dpath),
                                hasTsp=bool(best),
                                file=best[2] if best else None,
                                direct=best[3] if best else False,
                                archive=best[4] if best else False,
                                time=best[5] if best else (dpath.stat().st_mtime_ns//1000000),
                            ))
            except OSError:
                pass
            dates.sort(key=lambda r: r['date'], reverse=True)
            for folder in (session_dir/'Project', session_dir):
                if not folder.is_dir() or folder.resolve()!=folder:continue
                for f in folder.glob('*.tsp'):
                    if not f.is_symlink() and f.is_file() and re.fullmatch(r'[\w .()-]{1,144}\.tsp',f.name):
                        legacy.append(dict(name=f.name,path=str(session_dir),direct=(folder==session_dir),archive=False,time=f.stat().st_mtime_ns//1000000))
            legacy.sort(key=lambda r: -r['time'])
        return self.reply(json.dumps(dict(
            path=str(base),
            session=name,
            sessionDir=str(session_dir) if session_dir else '',
            sessions=sessions,
            dates=dates,
            legacy=legacy,
        )),'application/json')

    def prepare_workspace(self):
        size=int(self.headers['Content-Length'])
        if not 0<size<=32768:raise ValueError('Invalid directory')
        data=json.loads(self.rfile.read(size))
        path=Path(data['path']).expanduser()
        name=(data.get('name') or '').strip()
        date_str=(data.get('date') or '').strip()
        allow_existing=bool(data.get('allowExistingSession'))
        if date_str and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date_str):
            raise ValueError('Enter a valid date in YYYY-MM-DD format.')
        if not path.is_absolute() or not path.is_dir():
            raise ValueError('Select an existing folder or enter an absolute path.')
        path=path.resolve(strict=True)
        if self.server.guard and not self.server.guard(path,True):
            raise ValueError('Outside work root')
        if name:
            if (not re.fullmatch(r'[\w .()-]{1,64}',name) or name!=name.strip()
                or name.startswith('.') or name.endswith('.') or re.match(r'(?i)^(con|prn|aux|nul|com\d|lpt\d)(\.|$)',name)):
                raise ValueError('Use letters, numbers, spaces, underscores, parentheses, periods or hyphens.')
            session_dir=path/name
            target_dir=(session_dir/date_str) if date_str else session_dir
        else:
            session_dir=path
            target_dir=path
        with self.server.project_lock:
            created=[]
            try:
                if self.server.guard and not self.server.guard(session_dir,True):raise ValueError('Invalid session directory')
                if name:
                    if not session_dir.exists():
                        session_dir.mkdir(mode=0o700)
                        created.append(session_dir)
                    elif not allow_existing and not date_str:
                        raise ValueError('Session folder already exists. Choose another name or use Open Session.')
                    elif not session_dir.is_dir():
                        raise ValueError('Invalid session path.')
                    if date_str:
                        shared_lib=session_dir/'Library'
                        if not shared_lib.exists():
                            shared_lib.mkdir(mode=0o700)
                            created.append(shared_lib)
                        if target_dir.exists():
                            if not allow_existing:
                                raise ValueError(f'Date workspace {date_str} already exists. Choose another date or use Open Session.')
                        else:
                            target_dir.mkdir(mode=0o700)
                            created.append(target_dir)
                if self.server.guard and not self.server.guard(target_dir,True):raise ValueError('Invalid project path')
                path=target_dir
                subdirs=sorted(FEATURES) if ((name and date_str) or (path/'.tomospace-session.json').is_file()) else sorted(FEATURES|{'Library'})
                for sub in subdirs:
                    folder=path/sub
                    if folder.is_symlink() or folder.resolve()!=folder:
                        raise ValueError('Invalid workspace folder: '+sub)
                    if not folder.exists():
                        folder.mkdir(mode=0o700)
                        created.append(folder)
                    if not folder.is_dir() or not os.access(folder,os.W_OK|os.X_OK):
                        raise ValueError('Cannot write to folder '+str(folder))
                with tempfile.TemporaryFile(dir=path/'Project'):pass
                if name:
                    tsp_label=f'{name}_{date_str}' if date_str else name
                    doc_name=f'{name} · {date_str}' if date_str else name
                    tsp_file = path / 'Project' / f'{tsp_label}.tsp'
                    if not tsp_file.exists():
                        pid = secrets.token_hex(16)
                        init_doc = json.dumps({'format': 'tomospace-project', 'version': 2, 'name': doc_name, 'entries': [], 'ui': {'page': 'start'}}).encode('utf-8')
                        tsp_file.write_bytes(b'TSP2' + pid.encode('ascii') + b'\n' + gzip.compress(init_doc))
                key=next((k for k,v in self.server.destinations.items() if v==path),secrets.token_hex(16))
                self.server.destinations[key]=path
                if data.get('remember') and not self.server.guard:
                    library_store.catalog(self.server,ROOT,path,'pin',{})
                return self.reply(json.dumps(dict(key=key,path=str(path),sessionName=name,sessionDate=date_str)), 'application/json')
            except Exception:
                for folder in reversed(created):
                    try:folder.rmdir()
                    except OSError:pass
                raise

    def do_POST(self):
        if (self.headers.get('Origin')!='http://'+self.server.host or self.headers.get('Host')!=self.server.host
            or self.headers.get('X-TomoSpace')!=TOKEN):
            return self.send_error(403)
        try:
            if self.server.guard:
                dest=self.server.destinations[self.headers.get('X-Directory','')]
                if not self.server.guard(dest,True):raise ValueError('Outside work root')
            if self.path=="/status/ping":return self.reply("OK","text/plain")
            if self.path=="/level":
                length=int(self.headers["Content-Length"])
                if not 0<length<=32768:raise ValueError("Invalid leveling request")
                try:
                    import leveling
                except ImportError:
                    raise ValueError("Install NumPy in the launcher Python environment")
                root=self.server.destinations[self.headers.get("X-Directory","")]
                result=leveling.handle(self.server,root,json.loads(self.rfile.read(length)))
                return self.reply(json.dumps(result),"application/json")
            if self.path=='/workspace/sessions':
                import session_store
                n=int(self.headers['Content-Length'])
                if not 0<n<32768:raise ValueError('Invalid session request')
                body=json.loads(self.rfile.read(n))
                with self.server.project_lock:
                    return self.reply(json.dumps(session_store.operate(self.server,body)),'application/json')
            if self.path=='/workspace/projects':return self.browse_projects()
            if self.path=='/workspace/session-dates':return self.session_dates()
            if self.path=='/workspace/prepare':
                return self.prepare_workspace()
            if self.path.startswith('/library/'):
                length=int(self.headers['Content-Length'])
                if (self.server.guard and not getattr(self.server,'web_owner',False)) or not 0<length<=8*1024*1024:raise ValueError('Invalid library request')
                data=json.loads(self.rfile.read(length))
                root=self.server.destinations[self.headers.get('X-Directory','')]
                import session_store
                from contextlib import nullcontext
                rename=self.path.split('/')[-1] in ('renameFolder','renameDate')
                with self.server.project_lock, (session_store.writer(feature_folder('Project',root)) if rename else nullcontext()):
                    active=data.get('activeFile') if rename else None
                    tracked=None
                    if active and active.get('directory')==self.headers.get('X-Directory',''):
                        filename=active['file']
                        if re.fullmatch(r'[\w .()-]{1,144}\.tsp',filename):
                            tracked=session_store.check(root/'Project',root/'Project'/filename)
                            if not tracked.exists() or session_store.revision(tracked.stat())!=active['token']:
                                raise session_store.Conflict('Session changed on disk. Reopen before renaming.')
                    value=library_store.catalog(self.server,ROOT,root,self.path.split('/')[-1],data)
                    if tracked:
                        if not tracked.exists() and 'name' in data:
                            tracked=session_store.check(root/'Project',root/'Project'/(data['name']+'.tsp'))
                        if tracked.exists():
                            value.update(file=tracked.name,revision=session_store.revision(tracked.stat()))
                return self.reply(json.dumps(value,allow_nan=False),'application/json')
            if self.path.startswith('/project/'):
                return self.project_request()
            if self.path in ('/pick/volumes','/pick/output','/pick/mdoc'):
                if getattr(self.server,'web_owner',False):return self.send_error(403)
                kind=self.path.split('/')[-1]
                try:
                    picked=pick_local(kind)
                except Exception:
                    return self.reply('Desktop picker unavailable',code=400)
                if kind!='volumes':
                    return self.reply(picked or '')
                files=input_files(picked)
                with self.server.input_lock:
                    start=len(self.server.inputs)
                    self.server.inputs+=files
                return self.reply(json.dumps([dict(name=p.name,label=str(p),index=start+i)
                                              for i,p in enumerate(files)]),'application/json')
            if self.path=='/inputs':
                return self.reply(json.dumps([dict(name=p.name,label=str(p)) for p in self.server.inputs[:self.server.initial_count]]),'application/json')
            match=re.fullmatch(r'/input/([0-9]+)(?:/([0-9]+)/([0-9]+))?',self.path)
            if match:
                index=int(match[1])
                if index>=len(self.server.inputs):
                    return self.send_error(404)
                path=library_store.read_path(self.server,index)
                if self.server.guard and not self.server.guard(path):raise ValueError('Permission denied')
                with volume_source.open_volume(self.server,index) as (stream,stat,version):
                    if not match[2] and stat.st_size>9*2**30:
                        return self.send_error(413)
                    start,end=0,stat.st_size
                    if match[2]:
                        start,end=int(match[2]),min(int(match[3]),stat.st_size)
                        if not 0<=start<end or end-start>32*2**20:
                            return self.send_error(416)
                        stream.seek(start)
                    self.send_response(200)
                    self.send_header('X-File-Size',str(stat.st_size))
                    self.send_header('Content-Type','application/octet-stream')
                    self.send_header('Content-Length',str(end-start))
                    self.send_header('X-Modified',str(stat.st_mtime_ns//1000000))
                    self.send_header('Cache-Control','no-store')
                    self.end_headers()
                    remaining=end-start
                    if remaining>=8*2**20 and hasattr(self.connection,'sendfile') and os.name=='posix':
                        try:
                            self.wfile.flush()
                            self.connection.sendfile(stream,offset=start,count=remaining)
                        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):
                            self.close_connection=True
                        return
                    while remaining:
                        data=stream.read(min(remaining,2**20))
                        if not data: break
                        try:
                            self.wfile.write(data)
                        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                            # A view change can cancel an in-flight volume read.
                            self.close_connection = True
                            return
                        remaining-=len(data)
                return
            if self.path.startswith('/next-slice/'):
                minimum=int(self.path.split('/')[-1])
                if not 1<=minimum<2**53:
                    return self.send_error(400)
                return self.reply(str(next_slice(self.server,minimum)))
            if self.path=='/prefs':
                length=int(self.headers.get('Content-Length','0') or 0)
                patch=json.loads(self.rfile.read(length).decode('utf-8')) if 0<length<=4096 else {}
                return self.reply(json.dumps(write_prefs(patch)),'application/json')
            if self.path=='/working-directory':
                length=int(self.headers['Content-Length'])
                if not 0<length<=32768:
                    raise ValueError('Invalid directory')
                path=Path(self.rfile.read(length).decode('utf8')).expanduser()
                if self.server.guard and not self.server.guard(path,True):raise ValueError('Outside work root')
                if not path.is_absolute() or not path.is_dir() or not os.access(path,os.W_OK):
                    raise ValueError('Select an existing writable absolute path')
                key=secrets.token_hex(16)
                self.server.destinations[key]=path.resolve()
                return self.reply(json.dumps(dict(key=key,path=str(path.resolve()))),'application/json')
            root=self.server.destinations[self.headers.get('X-Directory','')]
            if self.path in ('/mdocs','/volume-link'):
                size=int(self.headers['Content-Length'])
                if not 0<size<=32768:
                    raise ValueError('Invalid request')
                body=self.rfile.read(size).decode('utf8')
                if self.path=='/mdocs':
                    if self.server.guard and not self.server.guard(Path(body).expanduser()):raise ValueError('Permission denied')
                    return self.reply(json.dumps(read_mdocs(Path(body).expanduser(),self.server.guard)),'application/json')
                spec=json.loads(body)
                if not isinstance(spec,dict):
                    raise ValueError('Invalid link')
                if 'index' in spec:
                    index=spec['index']
                    if not isinstance(index,int) or not 0<=index<len(self.server.inputs):
                        raise ValueError('Invalid input')
                    source=self.server.inputs[index]
                else:
                    source=self.server.saved_volumes[spec['key'],spec['saved']]
                if self.server.guard and not self.server.guard(source):raise ValueError('Permission denied')
                return self.reply(link_volume(root,source,spec['stem'],spec['factor']))
            match=re.fullmatch(r'/particle-export/(relion3|relion5|peet|split)',self.path)
            if match:
                parent=feature_folder('Export',root)
                for n in range(1,1000000):
                    folder=parent/f'job{n:03}_{match[1]}'
                    try:
                        folder.mkdir(mode=0o700)
                    except FileExistsError:
                        continue
                    folders[root,folder.name]=folder
                    return self.reply(folder.name)
                raise ValueError('Too many export jobs')
            if self.path=='/batch':
                i=1
                while True:
                    folder=feature_folder('ROI',root)/f'Batch_{i:03}'
                    try:
                        folder.mkdir()
                        break
                    except FileExistsError:
                        i+=1
                folders[root,folder.name]=folder
                return self.reply(folder.name)
            _,action,directory,raw=self.path.split('/')
            base=feature_folder(directory,root) if directory in FEATURES else folders[root,directory]
            name=unquote(raw)
            size=int(self.headers['Content-Length'])
            if (action not in ('save','autosave') or Path(name).name!=name or (os.path.isreserved(name) if hasattr(os.path,'isreserved') else
                   (Path(name).is_reserved() or ':' in name or name.endswith((' ','.'))))
                or (not (directory.startswith('job') and Path(name).suffix.lower() in {'.csv','.xyz'}) and not (directory=='Movie' and name.lower().endswith('.webm')) and Path(name).suffix.lower() not in {'.mrc','.map','.rec','.st','.json','.zip','.png','.jpeg','.tiff','.webp','.mod','.star','.docx'})
                or base.resolve()!=base or not 0<size<2**34):
                return self.send_error(400)
            if directory=='Image':
                suffix=Path(name).suffix.lower()
                fmt={'.png':'PNG','.tiff':'TIFF','.jpeg':'JPEG','.webp':'WebP'}.get(suffix)
                if not fmt:
                    return self.send_error(400)
                base=base/fmt
                base.mkdir(exist_ok=True)
                if base.resolve()!=base:
                    return self.send_error(400)
            target=base/name
            if action=='autosave':
                if directory!='Model' or not re.fullmatch(r'.+\.[a-f0-9-]{12}\.autosave\.json',name) or size>2**30:
                    return self.send_error(400)
                tmp=base/(secrets.token_hex(16)+'.tmp')
                try:
                    with tmp.open('xb') as out:
                        while size:
                            block=self.rfile.read(min(size,2**20))
                            if not block: raise IOError('Incomplete model')
                            out.write(block)
                            size-=len(block)
                        out.flush()
                        os.fsync(out.fileno())
                    tmp.replace(target)
                finally:
                    tmp.unlink(missing_ok=True)
                return self.reply(name)
            i=1
            while True:
                try:
                    out=target.open('xb')
                    break
                except FileExistsError:
                    if directory=='Image' and re.fullmatch(r'Slice_\d+[.](?:png|jpeg|tiff|webp)',name):
                        target=base/f'Slice_{next_slice(self.server):03}{suffix}'
                        continue
                    if directory not in FEATURES: raise
                    i+=1
                    target=base/(Path(name).stem+f'_{i:03}'+Path(name).suffix)
            try:
                with out:
                    while size:
                        block=self.rfile.read(min(size,2**20))
                        if not block: raise IOError('Incomplete export')
                        out.write(block)
                        size-=len(block)
            except Exception:
                target.unlink(missing_ok=True)
                raise
            if directory=='Volume' and target.suffix.lower()=='.mrc':
                self.server.saved_volumes[self.headers.get('X-Directory',''),target.name]=target
            self.reply(target.name)
        except (ValueError,KeyError,OSError,TypeError,sqlite3.Error,OverflowError,AttributeError,EOFError) as err:
            self.reply(str(err),code=400)
def serve(inputs=(),*,port=0,handler=Handler,guard=None,unix=None):
    if unix:
        from socketserver import ThreadingUnixStreamServer
        server=ThreadingUnixStreamServer(unix,handler)
        server.daemon_threads=True
        server.work_root=ROOT
    else:
        server=ThreadingHTTPServer(('127.0.0.1',port),handler)
    server.guard=guard
    server.inputs=tuple(inputs)
    server.initial_count=len(server.inputs)
    server.input_lock=threading.Lock()
    server.library_links={}
    server.library_identity={}
    server.pinned=''
    if not guard:
        try:
            marker=ROOT/'Project'/'.workspace.json'
            if marker.resolve()==marker and marker.is_file():
                pinned=Path(json.loads(marker.read_text(encoding='utf8'))['path'])
                if pinned.is_absolute() and pinned.is_dir() and pinned.resolve()==pinned and os.access(pinned,os.W_OK):
                    server.pinned=secrets.token_hex(16)
        except (OSError, ValueError, KeyError, TypeError):
            pass
    server.saved_volumes={}
    server.destinations={'':ROOT}
    if server.pinned:server.destinations[server.pinned]=pinned
    server.last_slice=0
    server.project_lock=threading.Lock()
    server.slice_lock=threading.Lock()
    server.host='localhost' if unix else '127.0.0.1:'+str(server.server_port)
    return server
if __name__=='__main__':
    import runpy
    runpy.run_path(str(ROOT / 'tomospace'), run_name='__main__')
