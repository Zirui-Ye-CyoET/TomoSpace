from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
import json, secrets, webbrowser, os
ROOT=Path(__file__).resolve().parent
TOKEN=secrets.token_urlsafe(32)
folders={}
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
            if self.path=='/batch':
                i=1
                while True:
                    folder=ROOT/('ROI' if i==1 else f'ROI_{i:03}')
                    try:
                        folder.mkdir()
                        break
                    except FileExistsError:
                        i+=1
                folders[folder.name]=folder
                return self.reply(folder.name)
            _,action,directory,raw=self.path.split('/')
            base=ROOT if directory=='root' else folders[directory]
            name=unquote(raw)
            size=int(self.headers['Content-Length'])
            if (action!='save' or Path(name).name!=name or (os.path.isreserved(name) if hasattr(os.path,'isreserved') else
                   (Path(name).is_reserved() or ':' in name or name.endswith((' ','.'))))
                or Path(name).suffix.lower() not in {'.mrc','.map','.rec','.st','.json','.zip'}
                or base.resolve()!=base or not 0<size<2**34):
                return self.send_error(400)
            target=base/name
            i=1
            while True:
                try:
                    out=target.open('xb')
                    break
                except FileExistsError:
                    if base!=ROOT: raise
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
    server.host='127.0.0.1:'+str(server.server_port)
    return server
if __name__=='__main__':
    with serve() as server:
        url='http://'+server.host+'/'
        print('TomoSpace:',url,'\nOutput:',ROOT,'\nKeep this window open. Ctrl+C to stop.')
        webbrowser.open(url)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
