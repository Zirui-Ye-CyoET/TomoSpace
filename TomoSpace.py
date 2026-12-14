from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import argparse, glob
import json, secrets, webbrowser, os, threading, re
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
FEATURES={'Image','Measure','ROI','Volume','Model','Summary'}
folders={}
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

class Handler(BaseHTTPRequestHandler):
    def log_message(self,format,*args):
        # A closed or redirected console must not interrupt the HTTP response.
        pass
    def reply(self,text,mime='text/plain',code=200):
        data=text.encode('utf8')
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path!='/' or self.headers.get('Host')!=self.server.host:
            return self.send_error(404)
        html=(ROOT/'outputs/TomoSpace.html').read_text(encoding='utf8')
        setup='window.localOutput='+json.dumps(dict(key=TOKEN,path=str(ROOT),inputCount=len(self.server.inputs)))+';'
        self.reply(html.replace('<script>','<script>'+setup,1),'text/html')
    def do_POST(self):
        if (self.headers.get('Origin')!='http://'+self.server.host or self.headers.get('Host')!=self.server.host
            or self.headers.get('X-TomoSpace')!=TOKEN):
            return self.send_error(403)
        try:
            if self.path=='/inputs':
                return self.reply(json.dumps([dict(name=p.name,label=str(p)) for p in self.server.inputs]),'application/json')
            match=re.fullmatch(r'/input/([0-9]+)(?:/([0-9]+)/([0-9]+))?',self.path)
            if match:
                index=int(match[1])
                if index>=len(self.server.inputs):
                    return self.send_error(404)
                path=self.server.inputs[index]
                with path.open('rb') as stream:
                    stat=os.fstat(stream.fileno())
                    if stat.st_size>3*2**30:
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
                    while remaining:
                        data=stream.read(min(remaining,2**20))
                        if not data: break
                        self.wfile.write(data)
                        remaining-=len(data)
                return
            if self.path.startswith('/next-slice/'):
                minimum=int(self.path.split('/')[-1])
                if not 1<=minimum<2**53:
                    return self.send_error(400)
                return self.reply(str(next_slice(self.server,minimum)))
            if self.path=='/working-directory':
                length=int(self.headers['Content-Length'])
                if not 0<length<=32768:
                    raise ValueError('Invalid directory')
                path=Path(self.rfile.read(length).decode('utf8')).expanduser()
                if not path.is_absolute() or not path.is_dir() or not os.access(path,os.W_OK):
                    raise ValueError('Select an existing writable absolute path')
                key=secrets.token_hex(16)
                self.server.destinations[key]=path.resolve()
                return self.reply(json.dumps(dict(key=key,path=str(path.resolve()))),'application/json')
            root=self.server.destinations[self.headers.get('X-Directory','')]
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
                or Path(name).suffix.lower() not in {'.mrc','.map','.rec','.st','.json','.zip','.png','.mod','.star','.docx'}
                or base.resolve()!=base or not 0<size<2**34):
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
                    if directory=='Image' and re.fullmatch(r'Slice_\d+[.]png',name):
                        target=base/f'Slice_{next_slice(self.server):03}.png'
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
            self.reply(target.name)
        except (ValueError,KeyError,OSError,TypeError) as err:
            self.reply(str(err),code=400)
def serve(inputs=()):
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    server.inputs=tuple(inputs)
    server.destinations={'':ROOT}
    server.last_slice=0
    server.slice_lock=threading.Lock()
    server.host='127.0.0.1:'+str(server.server_port)
    return server
if __name__=='__main__':
    parser=argparse.ArgumentParser(description='Open one or more TomoSpace volumes')
    parser.add_argument('volumes',nargs='*',help='MRC paths or wildcard patterns, including **/*.mrc')
    args=parser.parse_args()
    try:
        inputs=input_files(args.volumes)
    except (ValueError,OSError) as err:
        parser.error(str(err))
    with serve(inputs) as server:
        url='http://'+server.host+'/'
        print('TomoSpace:',url,'\nOutput:',ROOT,'\nKeep this window open. Ctrl+C to stop.')
        webbrowser.open(url)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
