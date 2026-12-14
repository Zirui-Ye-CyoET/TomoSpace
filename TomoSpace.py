from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import json, secrets, webbrowser, os, threading, re
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
FEATURES={'Image','Measure','ROI','Volume','Model'}
folders={}
def feature_folder(feature):
    if feature not in FEATURES:
        raise ValueError('Unknown feature')
    path=ROOT/feature
    path.mkdir(exist_ok=True)
    if path.resolve()!=path:
        raise ValueError('Invalid output directory')
    return path
def next_slice(server, minimum=1):
    with server.slice_lock:
        server.last_slice=max(server.last_slice+1,minimum)
        return server.last_slice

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
        setup='window.localOutput='+json.dumps(dict(key=TOKEN,path=str(ROOT)))+';'
        self.reply(html.replace('<script>','<script>'+setup,1),'text/html')
    def do_POST(self):
        if (self.headers.get('Origin')!='http://'+self.server.host or self.headers.get('Host')!=self.server.host
            or self.headers.get('X-TomoSpace')!=TOKEN):
            return self.send_error(403)
        try:
            if self.path.startswith('/next-slice/'):
                minimum=int(self.path.split('/')[-1])
                if not 1<=minimum<2**53:
                    return self.send_error(400)
                return self.reply(str(next_slice(self.server,minimum)))
            if self.path=='/batch':
                i=1
                while True:
                    folder=feature_folder('ROI')/f'Batch_{i:03}'
                    try:
                        folder.mkdir()
                        break
                    except FileExistsError:
                        i+=1
                folders[folder.name]=folder
                return self.reply(folder.name)
            _,action,directory,raw=self.path.split('/')
            base=feature_folder(directory) if directory in FEATURES else folders[directory]
            name=unquote(raw)
            size=int(self.headers['Content-Length'])
            if (action not in ('save','autosave') or Path(name).name!=name or (os.path.isreserved(name) if hasattr(os.path,'isreserved') else
                   (Path(name).is_reserved() or ':' in name or name.endswith((' ','.'))))
                or Path(name).suffix.lower() not in {'.mrc','.map','.rec','.st','.json','.zip','.png','.mod'}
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
def serve():
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    server.last_slice=0
    server.slice_lock=threading.Lock()
    server.host='127.0.0.1:'+str(server.server_port)
    return server
if __name__=='__main__':
    with serve() as server:
        url='http://'+server.host+'/'
        print('TomoSpace:',url,'\nOutput:',ROOT,'\nKeep this window open. Ctrl+C to stop.')
        webbrowser.open(url)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
