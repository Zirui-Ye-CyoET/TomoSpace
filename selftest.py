"""Headless smoke test. Only temporary, synthetic files. Python standard library."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time

base=Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as tmp:
    tmp=Path(tmp).resolve()
    data=tmp/'data'
    data.mkdir()
    work=tmp/'work'
    session=tmp/'session.json'
    raw=bytearray(1024)
    struct.pack_into('<4i',raw,0,64,64,64,0)
    struct.pack_into('<3i3f',raw,28,64,64,64,128,128,128)
    struct.pack_into('<3i',raw,64,1,2,3)
    raw[208:212]=b'MAP '
    raw+=bytes(range(256))*1024
    (data/'example.mrc').write_bytes(raw)
    (data/'a.mdoc').write_text('PixelSpacing = 2\n',encoding='utf8')
    if os.name=='posix':
        (data/'escape.mrc').symlink_to(tmp/'secret.mrc')
        (tmp/'secret.mrc').write_bytes(raw)
    proc=subprocess.Popen([sys.executable,str(base/'TomoSpace_HPC.py'),'--work-root',str(work),
                           '--data-root',str(data),'--session-file',str(session)])
    try:
        for i in range(200):
            if session.exists() and session.stat().st_size:break
            if proc.poll() is not None:raise RuntimeError('Launcher failed')
            time.sleep(.05)
        cfg=json.loads(session.read_text(encoding='utf8'))
        host='127.0.0.1:'+str(cfg['localPort'])
        token=cfg['url'].split('session=')[1]
        def request(url,body=b'',status=200,key=token):
            c=http.client.HTTPConnection('127.0.0.1',cfg['port'],timeout=10)
            if isinstance(body,dict):body=json.dumps(body).encode()
            c.request('POST',url,body,{'Host':host,'Origin':'http://'+host,'X-TomoSpace':key})
            r=c.getresponse()
            value=r.read()
            c.close()
            if r.status!=status:raise RuntimeError((url,r.status,status))
            return value
        request('/remote/ui',status=403,key='invalid')
        if b'Open MRC' not in request('/remote/ui'):raise RuntimeError('UI missing')
        request('/remote/list',dict(kind='volumes',path=str(tmp)),400)
        request('/working-directory',str(data).encode(),400)
        if os.name=='posix':
            request('/remote/open',dict(kind='volumes',files=[str(data/'escape.mrc')]),400)
        listing=json.loads(request('/remote/list',dict(kind='volumes',path=str(data))))
        if len(listing['entries'])!=1:raise RuntimeError('Listing mismatch')
        request('/remote/open',dict(kind='volumes',files=[str(data/'example.mrc')]))
        if request('/input/0/0/1024')!=raw[:1024] or request('/input/0')!=raw:raise RuntimeError('Read mismatch')
        digest=hashlib.sha256(hashlib.sha256(raw).digest()).hexdigest()
        if json.loads(request('/remote/digest',dict(index=0)))['hash']!=digest:raise RuntimeError('Hash mismatch')
        request('/mdocs',str(data).encode())
        request('/save/Summary/sample.json',b'{}')
        if (work/'Summary/sample.json').read_bytes()!=b'{}':raise RuntimeError('Save mismatch')
        print('PASS: auth, UI, directory policy, volume, range, digest, MDOC and export')
    finally:
        proc.terminate()
        proc.wait(timeout=10)
