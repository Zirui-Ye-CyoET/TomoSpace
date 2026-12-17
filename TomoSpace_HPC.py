"""Single-user TomoSpace compute-node entry point. Python 3.8+; --stream requires NumPy."""
import argparse
import hashlib
import json
import os
import secrets
import socket
from urllib.parse import urlsplit
from pathlib import Path
import TomoSpace as app

HERE = Path(__file__).resolve().parent
UI = HERE / 'remote'
VOLUMES = {'.mrc', '.rec', '.st', '.map'}
TYPES = dict(volumes=VOLUMES, output=set(), mdoc={'.mdoc'}, maskFile=VOLUMES | {'.mrcs'},
             modelFile={'.star', '.mod', '.json'}, segFile={'.json'}, json={'.json'},
             measureFile={'.json'}, projectInput={'.tsp'})


def allowed(path, write=False):
    path = Path(path)
    if not path.is_absolute():
        return False
    try:
        real = path.resolve(strict=True)
        return real == path and ((real==app.ROOT or app.ROOT in real.parents) or
                                 (not write and (real==DATA or DATA in real.parents)))
    except (RuntimeError, OSError):
        return False


def checked(path, write=False):
    p = Path(path)
    if not allowed(p, write):
        raise ValueError('Choose an existing path inside the configured roots (no symlinks).')
    return p


def build_page(count,stream=False):
    page = (HERE / 'outputs' / 'TomoSpace.html').read_text(encoding='utf8')
    config = dict(key=app.TOKEN, remote=True,stream=stream, dataRoot=str(DATA), path=str(app.ROOT), inputCount=count)
    setup = 'window.localOutput=' + json.dumps(config).replace('<', r'\u003c') + ';'
    css, dialog, js = [(UI / name).read_text(encoding='utf8') for name in ('remote.css','picker.html','remote.js')]
    if stream:
        js+='\n'+(UI/'stream.js').read_text(encoding='utf8')
    page=page.replace('fetch(', 'window.tsFetch(')
    js=js.replace('fetch(', 'window.tsFetch(')
    return page.replace('<header>', '<style>'+css+'</style><header>', 1).replace(
        '<script>', dialog+'<script>'+setup, 1).replace(
        'const local=window.localOutput', 'const local=window.localOutput\n'+js, 1)


class Remote(app.Handler):
    def do_GET(self):
        if (not self.server.proxy and self.headers.get('Host') != self.server.host) or self.path != '/':
            return self.send_error(404)
        self.reply((UI / 'login.html').read_text(encoding='utf8'), 'text/html')

    def do_POST(self):
        host = self.server.host
        if ((not self.server.proxy and self.headers.get('Host') != host) or self.headers.get('Origin') != self.server.origin
                or not secrets.compare_digest(self.headers.get('X-TomoSpace','').encode(), app.TOKEN.encode())):
            return self.send_error(403)
        if self.server.proxy:
            self.headers.replace_header('Host',host)
            self.headers.replace_header('Origin','http://'+host)
        if self.server.stream and self.path.startswith('/input/') and self.path.split('/')[3:]!=['0','1024']:
            return self.send_error(403,'Stream mode only serves MRC headers')
        if self.path.startswith('/pick/'):
            return self.send_error(404)
        if not self.path.startswith('/remote/'):
            return super().do_POST()
        try:
            if self.path == '/remote/ui':
                return self.reply(self.server.page,'text/html')
            n = int(self.headers.get('Content-Length',0))
            if not 0 < n <= 2**20:
                raise ValueError('Invalid request size')
            spec = json.loads(self.rfile.read(n))
            if not isinstance(spec,dict):
                raise ValueError('Invalid selection')
            if self.path == '/remote/stream' and self.server.stream:
                import streaming
                index=int(spec['index'])
                if not 0<=index<len(self.server.inputs):
                    raise ValueError('Invalid input')
                return streaming.respond(self,checked(self.server.inputs[index]),spec)
            if self.path == '/remote/digest':
                index = int(spec['index'])
                if not 0 <= index < len(self.server.inputs):
                    raise ValueError('Unknown volume')
                path = checked(self.server.inputs[index])
                digest = hashlib.sha256()
                with path.open('rb') as f:
                    info = os.fstat(f.fileno())
                    if not self.server.stream and info.st_size > 3*2**30:
                        raise ValueError('Volume exceeds 3 GiB')
                    while True:
                        part = f.read(8*2**20)
                        if not part:
                            break
                        digest.update(hashlib.sha256(part).digest())
                    if os.fstat(f.fileno()).st_mtime_ns != info.st_mtime_ns:
                        raise ValueError('Volume changed while hashing')
                return self.reply(json.dumps(dict(hash=digest.hexdigest(),stamp=f'{info.st_size},{info.st_mtime_ns//1000000}')))
            kind = spec['kind']
            suffixes = TYPES[kind]
            if self.path == '/remote/list':
                folder = checked(spec['path'], kind=='output')
                rows = []
                for item in folder.iterdir():
                    if item.name.startswith('.') or item.is_symlink():
                        continue
                    try:
                        directory = item.is_dir()
                        if not directory and (item.suffix.lower() not in suffixes or not item.is_file()):
                            continue
                        rows.append(dict(name=item.name,path=str(item),directory=directory,
                                         size=0 if directory else item.stat().st_size))
                    except OSError:
                        continue
                rows.sort(key=lambda r:(not r['directory'],r['name'].casefold()))
                parent = str(folder.parent) if allowed(folder.parent,kind=='output') else None
                return self.reply(json.dumps(dict(path=str(folder),parent=parent,entries=rows)),'application/json')
            if self.path != '/remote/open' or not isinstance(spec['files'],list):
                raise ValueError('Invalid request')
            paths = [checked(p) for p in spec['files']]
            if not paths or any(not p.is_file() or p.suffix.lower() not in suffixes for p in paths):
                raise ValueError('Invalid file type')
            if kind == 'volumes':
                with self.server.input_lock:
                    start = len(self.server.inputs)
                    self.server.inputs += tuple(paths)
                return self.reply(json.dumps([dict(index=start+i,name=p.name,label=str(p)) for i,p in enumerate(paths)]),'application/json')
            if len(paths)!=1 or kind=='mdoc' or paths[0].stat().st_size>3*2**30:
                raise ValueError('Invalid file selection')
            with paths[0].open('rb') as src:
                self.send_response(200)
                self.send_header('Content-Type','application/octet-stream')
                self.send_header('Content-Length',str(os.fstat(src.fileno()).st_size))
                self.send_header('Cache-Control','no-store')
                self.end_headers()
                app.shutil.copyfileobj(src,self.wfile,1024*1024)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (OSError,ValueError,KeyError,TypeError,RuntimeError,IndexError,OverflowError) as err:
            self.reply(str(err), code=400)


def main():
    global DATA
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-root', required=True, type=Path)
    parser.add_argument('--work-root', required=True, type=Path)
    parser.add_argument('--port',type=int,default=0)
    parser.add_argument('--local-port',type=int,default=8765)
    parser.add_argument('--session-file',type=Path)
    parser.add_argument('volumes',nargs='*',help='Optional absolute MRC paths or quoted glob')
    parser.add_argument('--stream',action='store_true',help='Node-side slicing (NumPy)')
    parser.add_argument('--jupyter-base',help='External JupyterLab URL up to /lab, without token')
    args=parser.parse_args()
    if args.stream:
        try:
            import streaming
        except ImportError:
            parser.error('Stream mode requires NumPy in the Python environment.')
    if args.jupyter_base:
        url=urlsplit(args.jupyter_base)
        if url.scheme not in ('http','https') or not url.hostname or url.username or url.query or url.fragment:
            parser.error('Supply the Jupyter base URL without credentials, query or fragment.')
        prefix=url.path.rstrip('/')
        if prefix.endswith('/lab'):
            prefix=prefix[:-4]
    os.umask(0o077)
    if not 0 <= args.port <= 65535 or not 1024 <= args.local_port <= 65535:
        parser.error('Invalid port')
    DATA=args.data_root.expanduser().resolve(strict=True)
    app.ROOT=args.work_root.expanduser().resolve()
    if not DATA.is_dir() or DATA==Path(DATA.anchor) or app.ROOT==Path(app.ROOT.anchor) or app.ROOT==DATA:
        parser.error('Use a data directory and a separate private output directory')
    app.ROOT.mkdir(parents=True,exist_ok=True)
    if not os.access(app.ROOT,os.W_OK) or (os.name=='posix' and (app.ROOT.stat().st_uid!=os.getuid() or app.ROOT.stat().st_mode & 0o077)):
        parser.error('Work root must be writable, owned by you and private (mode 700)')
    inputs=[checked(p) for p in app.input_files(args.volumes)]
    with app.serve(inputs,port=args.port,handler=Remote,guard=allowed) as server:
        server.host='127.0.0.1:'+str(args.local_port)
        server.stream=args.stream
        server.proxy=bool(args.jupyter_base)
        server.origin=url.scheme+'://'+url.netloc if server.proxy else 'http://'+server.host
        base=server.origin+(prefix+'/proxy/'+str(server.server_port) if server.proxy else '')
        server.page=build_page(len(inputs),args.stream)
        info=dict(node=socket.gethostname(),port=server.server_port,localPort=args.local_port,
                  url=base+'/#session='+app.TOKEN)
        if args.session_file:
            with args.session_file.open('x',encoding='utf8') as f:
                json.dump(info,f)
                f.write('\n')
            print('Private connection file:',args.session_file,flush=True)
        else:
            if server.proxy:
                print('Open privately in your signed-in browser:',info['url'],flush=True)
            else:
                print(json.dumps(info),flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__=='__main__':
    main()
