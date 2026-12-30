"""Single-owner HTTPS listener. The application speaks HTTP only on a private Unix socket."""
import argparse
import asyncio
from collections import deque
import getpass
import hashlib
import hmac
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import ssl
import subprocess
import tempfile
import threading
import time
from urllib.parse import parse_qs

import aiohttp
from aiohttp import web

STATE = Path.home() / '.config' / 'tomospace-web'
CONFIG = STATE / 'service.json'
COOKIE = '__Host-TomoSpace'
HERE = Path(__file__).resolve().parent


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=32768,
                          r=8, p=3, maxmem=128 << 20).hex()


def private(path):
    if path.is_symlink() or path.stat().st_uid != os.getuid() or path.stat().st_mode & 0o077:
        raise ValueError(f'Expected a private, owner-only path: {path}')


def configure(args):
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    private(STATE)
    bind = ipaddress.IPv4Address(args.bind)
    if bind.is_unspecified or bind.is_multicast:
        raise ValueError('Choose a specific local IPv4 address')
    host = args.host.lower()
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]{0,252}', host) or not 1024 <= args.port <= 65535:
        raise ValueError('Use the proxy host without scheme or port, and a port above 1023')
    work = args.work.expanduser().resolve()
    data = [str(p.expanduser().resolve(strict=True)) for p in args.data]
    work.mkdir(mode=0o700, parents=True, exist_ok=True)
    validate_roots(work, data)
    if bool(args.cert) != bool(args.key):
        raise ValueError('Provide both --cert and --key')
    if args.cert:
        cert, key = args.cert.absolute(), args.key.absolute()
    else:
        cert, key = STATE/'server.crt', STATE/'server.key'
        if not cert.exists() and not key.exists():
            try:
                ipaddress.IPv4Address(host)
                kind = 'IP'
            except ValueError:
                kind = 'DNS'
            subprocess.run(['openssl','req','-x509','-newkey','rsa:3072','-nodes',
                            '-days','90','-subj','/CN='+host,'-addext','subjectAltName='+kind+':'+host,
                            '-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage=serverAuth',
                            '-keyout',str(key),'-out',str(cert)], check=True)
        print('Self-signed test certificate. Verify the fingerprint over SSH before login.')
    tls(cert, key)
    check = '-verify_ip' if re.fullmatch(r'[0-9.]+',host) else '-verify_hostname'
    if subprocess.run(['openssl','verify','-partial_chain','-trusted',str(cert),check,host,str(cert)]).returncode:
        raise ValueError('Certificate does not match the browser host. Supply a matching --cert and --key.')
    subprocess.run(['openssl','x509','-in',str(cert),'-noout','-fingerprint','-sha256',
                    '-enddate','-ext','subjectAltName'],check=True)
    pw = getpass.getpass('New TomoSpace password (not your SSH password): ')
    if not 8 <= len(pw) <= 256 or pw != getpass.getpass('Confirm password: '):
        raise ValueError('Passwords must match and contain 8 to 256 characters')
    salt = secrets.token_hex(16)
    cfg = dict(host=host, bind=str(bind), port=args.port, user=args.user, work=str(work),
               data=data, cert=str(cert), key=str(key), salt=salt, verifier=derive(pw,salt))
    with tempfile.NamedTemporaryFile('w', dir=STATE, delete=False) as f:
        json.dump(cfg,f)
    os.replace(f.name,CONFIG)
    print('Configured. Start or restart the service with tomospace serve.')


def tls(cert, key):
    private(Path(key))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(str(cert),str(key))
    return ctx


def validate_roots(work, data):
    for root in [work, *map(Path,data)]:
        if (not root.is_dir() or root.resolve()!=root or root.parent==root or
                root.is_relative_to(STATE) or (root!=Path.home() and STATE.is_relative_to(root))
                or (root==work and root==Path.home())):
            raise ValueError('Use dedicated project/data directories, outside the configuration directory')
    if any(Path(root).is_relative_to(work) for root in data):
        raise ValueError('Keep original data outside the writable project tree')
    if work.stat().st_uid!=os.getuid() or not os.access(work, os.W_OK|os.X_OK):
        raise ValueError('The project root must be writable and owned by you')


class Roots:
    def __init__(self, work, data):
        self.work = work
        self.all = [work, *map(Path,data)]

    def __call__(self, path, write=False):
        p = Path(path)
        if not p.is_absolute() or p.resolve()!=p:
            return False
        if write:
            return p.is_relative_to(self.work)
        if p.is_relative_to(STATE) or p.is_relative_to(Path.home()/'.local'):
            return False
        return any(p.is_relative_to(root) and not any(c.startswith('.') for c in
                   p.relative_to(root).parts) for root in self.all)



def queue_files(cfg, paths):
    guard = Roots(Path(cfg['work']), cfg['data'])
    groups = {}
    for path in paths:
        if not guard(path):
            raise ValueError('Choose files inside a configured data directory')
        groups.setdefault(str(path.parent),[]).append(path.name)
    batches = [dict(root=0,directPath=k,files=v) for k,v in groups.items()]
    if len(paths)>1000 or any(len(json.dumps(x))>480000 for x in batches):
        raise ValueError('Split large selections into smaller batches')
    with tempfile.NamedTemporaryFile('w',dir=STATE,delete=False) as f:
        json.dump(batches,f)
    os.replace(f.name,STATE/f'batch-{time.time_ns()}-{secrets.token_hex(8)}.json')
    print(f"Queued {len(paths)} volume(s). Open Web in the target project to accept.")


def inbox():
    for path in sorted(STATE.glob('batch-*.json')):
        try:
            modified=path.stat().st_mtime
        except FileNotFoundError:
            continue
        if modified < time.time()-86400:
            path.unlink(missing_ok=True)
            continue
        try:
            groups=json.loads(path.read_text())
        except FileNotFoundError:
            continue
        return dict(id=path.name,count=sum(len(g['files']) for g in groups),groups=groups)
    return {}


class Gateway:
    def __init__(self, cfg):
        self.cfg = cfg
        self.host = f"{cfg['host']}:{cfg['port']}"
        self.origin = 'https://' + self.host
        self.cookie = COOKIE+'-'+str(cfg['port'])
        self.sessions = {}
        self.attempts = deque()
        self.lock = asyncio.Lock()
        self.generation = secrets.token_hex(12)

    async def login(self, request):
        if request.content_type != 'application/x-www-form-urlencoded' or not 0 < (request.content_length or 0) <= 4096:
            return web.Response(status=400)
        try:
            fields = parse_qs((await request.read()).decode(),max_num_fields=4)
        except ValueError:
            return web.Response(status=400)
        name = fields.get('user',[''])[0]
        pw = fields.get('password',[''])[0]
        now = time.monotonic()
        while self.attempts and self.attempts[0] < now-60:
            self.attempts.popleft()
        if len(self.attempts)>=8:
            return web.Response(status=429,text='Please wait one minute before trying again.')
        self.attempts.append(now)
        async with self.lock:
            value = await asyncio.to_thread(derive,pw,self.cfg['salt'])
            if not hmac.compare_digest(value,self.cfg['verifier']) or name!=self.cfg['user']:
                return self.form('Sign-in failed. Check your username and password.',401)
        self.sessions.pop(request.cookies.get(self.cookie),None)
        if len(self.sessions)>=8:
            del self.sessions[next(iter(self.sessions))]
        token = secrets.token_urlsafe(32)
        self.sessions[token] = time.monotonic()+12*3600
        response = web.HTTPSeeOther('/?web=1')
        response.set_cookie(self.cookie,token,secure=True,httponly=True,samesite='Strict',path='/')
        return response

    def form(self,message='',status=200):
        return web.Response(text=(HERE/'web-login.html').read_text().replace('<!--MESSAGE-->',message),
                            content_type='text/html',status=status)

    async def handle(self, request):
        if request.headers.getall('Host',[]) != [self.host]:
            return web.Response(status=403)
        if request.method not in ('GET','POST'):
            return web.Response(status=405)
        if request.method=='POST' and request.headers.getall('Origin',[]) != [self.origin]:
            return web.Response(status=403)
        if request.path=='/login' and request.method=='POST':
            return await self.login(request)
        token = request.cookies.get(self.cookie)
        if request.path=='/logout' and request.method=='POST':
            self.sessions.pop(token,None)
            response = web.HTTPSeeOther('/')
            response.set_cookie(self.cookie,'',max_age=0,secure=True,httponly=True,samesite='Strict')
            return response
        if self.sessions.get(token,0)<=time.monotonic():
            self.sessions.pop(token,None)
            if request.path=='/' and request.method=='GET':
                return self.form()
            return web.Response(status=401,text='Sign in again')
        if request.path=='/web-status':
            item=await asyncio.to_thread(inbox)
            if item:
                item['sample']=str(Path(item['groups'][0]['directPath']) / item['groups'][0]['files'][0])
                del item['groups']
            return web.json_response(dict(generation=self.generation,batch=item))
        if request.path=='/web-pending':
            return web.json_response(await asyncio.to_thread(inbox))
        if request.method=='POST' and re.fullmatch(r'/web-ack/batch-[0-9]+-[a-f0-9]{16}\.json',request.path):
            (STATE / request.path.split('/')[-1]).unlink(missing_ok=True)
            return web.Response(status=204)
        if request.raw_path=='/':
            return web.HTTPSeeOther('/?web=1')
        if not request.raw_path.startswith('/') or request.raw_path.startswith('//'):
            return web.Response(status=400)
        if request.path.startswith('/pick/') or request.path in ('/library/spacing','/library/restore','/library/sync_mask_spacing'):
            return web.Response(status=403,text='Source header writes and desktop pickers are disabled on the web')
        try:
            return await self.forward(request)
        except (aiohttp.ClientError,ConnectionError,asyncio.TimeoutError):
            return web.Response(status=502,text='Connection interrupted')

    async def forward(self, request):
        length = request.content_length or 0
        if 'Transfer-Encoding' in request.headers or length>9*1024**3:
            return web.Response(status=413)
        headers = {k:v for k,v in request.headers.items() if k.lower() in
                   ('x-tomospace','x-directory','x-project','x-revision','content-type','accept-encoding')}
        headers.update(Host='localhost',Origin='http://localhost')
        body = None
        if request.method=='POST':
            headers['Content-Length']=str(length)
            if length:
                body = request.content.iter_chunked(128*1024)
        async with self.client.request(request.method,'http://localhost'+request.raw_path,
                                       headers=headers,data=body,allow_redirects=False) as upstream:
            allowed = {'content-type','content-encoding','content-length','content-disposition','vary'}
            outgoing = {k:v for k,v in upstream.headers.items() if k.lower() in allowed or k.lower().startswith('x-')}
            response = web.StreamResponse(status=upstream.status,headers=outgoing)
            await response.prepare(request)
            async for block in upstream.content.iter_chunked(128*1024):
                await response.write(block)
            await response.write_eof()
            return response


async def secure_headers(request,response):
    response.headers.update({'Cache-Control':'no-store','Referrer-Policy':'same-origin',
                             'X-Content-Type-Options':'nosniff'})
    response.headers.setdefault('X-Frame-Options','DENY')


def run(cfg, handler, app, cache):
    for var in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS'):
        os.environ[var]='1'
    import remote
    work = Path(cfg['work'])
    validate_roots(work,cfg['data'])
    guard = Roots(work,cfg['data'])
    ctx = tls(cfg['cert'],cfg['key'])
    gateway = Gateway(cfg)
    app.ROOT = work
    site = web.Application()
    site.router.add_route('*','/{tail:.*}',gateway.handle)
    site.on_response_prepare.append(secure_headers)

    async def backend(site):
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp:
            sock = tmp+'/engine'
            with app.serve(handler=handler,guard=guard,unix=sock) as engine:
                engine.web_owner=True
                engine.assets=HERE
                engine.entry='/?web=1'
                engine.direct=([],False)
                engine.desktop=False
                engine.roots=guard.all
                engine.remote=remote
                engine.stream=remote.Stream(cache)
                worker=threading.Thread(target=engine.serve_forever,daemon=True)
                worker.start()
                try:
                    async with aiohttp.ClientSession(connector=aiohttp.UnixConnector(path=sock,limit=24),
                            auto_decompress=False,skip_auto_headers={'Accept-Encoding'},
                            timeout=aiohttp.ClientTimeout(total=None,sock_connect=10,sock_read=600)) as client:
                        gateway.client=client
                        yield
                finally:
                    engine.shutdown()
                    worker.join()

    site.cleanup_ctx.append(backend)
    print('Open '+gateway.origin+' in your browser. Stop with Ctrl+C.',flush=True)
    web.run_app(site,host=cfg['bind'],port=cfg['port'],ssl_context=ctx,access_log=None,
                print=None,handler_cancellation=True,shutdown_timeout=15)


def main(handler, app):
    parser=argparse.ArgumentParser(prog='tomospace')
    sub=parser.add_subparsers(required=True,dest='command')
    setup=sub.add_parser('configure')
    setup.add_argument('--bind',required=True)
    setup.add_argument('--host',required=True)
    setup.add_argument('--port',type=int,default=8765)
    setup.add_argument('--user',default=getpass.getuser())
    setup.add_argument('--work',type=Path,required=True)
    setup.add_argument('--data',type=Path,action='append',default=[])
    setup.add_argument('--cert',type=Path)
    setup.add_argument('--key',type=Path)
    sub.add_parser('passwd')
    sub.add_parser('send').add_argument('files',nargs='+')
    serve=sub.add_parser('serve')
    serve.add_argument('--cache-mb',type=int,default=1024,choices=range(0,4097),metavar='0..4096')
    args=parser.parse_args()
    try:
        if os.geteuid()==0:
            parser.error('Run as your personal account')
        if args.command=='configure':
            return configure(args)
        private(STATE)
        private(CONFIG)
        cfg=json.loads(CONFIG.read_text())
        if args.command=='passwd':
            pw=getpass.getpass('New TomoSpace password: ')
            if not 8<=len(pw)<=256 or pw!=getpass.getpass('Confirm password: '):
                raise ValueError('Passwords must match and contain 8 to 256 characters')
            cfg['salt']=secrets.token_hex(16)
            cfg['verifier']=derive(pw,cfg['salt'])
            with tempfile.NamedTemporaryFile('w',dir=STATE,delete=False) as out:
                json.dump(cfg,out)
            os.replace(out.name,CONFIG)
            print('Password changed. Restart the service to revoke sessions and use the new password.')
            return
        if args.command=='send':
            return queue_files(cfg,app.input_files(args.files))
        run(cfg,handler,app,args.cache_mb)
    except (ValueError,OSError,subprocess.CalledProcessError) as e:
        parser.error(str(e))
