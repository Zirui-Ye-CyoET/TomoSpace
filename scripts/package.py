"""Build deterministic archives using only the tracked application files."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import hashlib, subprocess, sys, tarfile
root=Path(__file__).resolve().parents[1]
version=(root/'VERSION').read_text().strip()
target=root/'packages'
target.mkdir(exist_ok=True)
prefix='TomoSpace-v'+version
subprocess.run(['node','scripts/build.mjs'],cwd=root,check=True)
subprocess.run(['sh','build-server.sh'],cwd=root,check=True)
server=target/(prefix+'-Server.tar.gz')
(root/'TomoSpace-Server.tar.gz').replace(server)
with tarfile.open(server) as tar:
    for p in (root/'outputs').rglob('*'):
        if p.is_file() and p.name!='README.md' and tar.extractfile('app/'+p.relative_to(root).as_posix()).read()!=p.read_bytes():
            sys.exit('Archive differs from source: '+str(p))
workstation=target/(prefix+'-Workstation.zip')
def add(z,p,name=None):
    info=ZipInfo(name or p.name)
    info.external_attr=0o100644<<16
    z.writestr(info,p.read_bytes(),compress_type=ZIP_DEFLATED)
with ZipFile(workstation,'w') as z:
    add(z,server)
    for name in ['verify_sta.py','sta-requirements.txt']:
        add(z,root/'scripts'/name)
    for name in ['TomoSpace-Background.cmd','TomoSpace-Bridge.cmd','TomoSpace-Bridge.ps1','QUICKSTART.txt']:
        add(z,root/name)
    add(z,root/'guides'/(prefix+'-zh.md'))
with ZipFile(workstation) as z:
    assert z.testzip() is None and z.read(server.name)==server.read_bytes()
out=''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  '+f.name+'\n' for f in (server,workstation))
(target/('SHA256SUMS-v'+version+'.txt')).write_text(out)
print(out)
