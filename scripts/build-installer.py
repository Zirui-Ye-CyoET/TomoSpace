"""Deterministic tar payload. Run after scripts/package.py with an optional wheel directory."""
from pathlib import Path
import sys,tarfile,tempfile,hashlib,os
root=Path(__file__).resolve().parents[1]
os.chdir(root)
version=Path('VERSION').read_text().strip()
prefix='TomoSpace-v'+version
files=[(Path('packages')/(prefix+'-Server.tar.gz'),'server.tar.gz')]
kind='Online'
if len(sys.argv)>1:
    kind='Offline'
    wheels=Path(sys.argv[1])
    for line in Path('deploy/wheels.sha256').read_text().splitlines():
        digest,name=line.split()
        path=wheels/name
        if hashlib.sha256(path.read_bytes()).hexdigest()!=digest:sys.exit('Wheel mismatch: '+name)
        files.append((path,'wheels/'+name))
out=Path('packages')/(prefix+'-'+kind+'.run')
with tempfile.TemporaryFile() as tmp:
    with tarfile.open(fileobj=tmp,mode='w',format=tarfile.GNU_FORMAT) as tar:
        for file,name in files:
            info=tarfile.TarInfo(name)
            info.size=file.stat().st_size
            with file.open('rb') as src:tar.addfile(info,src)
    tmp.seek(0)
    payload=tmp.read()
header=Path('deploy/bootstrap.sh').read_bytes().replace(b'@HASH@',hashlib.sha256(payload).hexdigest().encode())
out.write_bytes(header+payload)
out.chmod(0o755)
print(hashlib.sha256(out.read_bytes()).hexdigest(),out.name)

if kind=="Offline":
    import gzip
    bundle=out.with_name(out.stem+"-run.tar.gz")
    with bundle.open("wb") as sink, gzip.GzipFile(filename="",fileobj=sink,mode="wb",mtime=0,compresslevel=0) as gz:
        with tarfile.open(fileobj=gz,mode="w|",format=tarfile.GNU_FORMAT) as archive:
            info=tarfile.TarInfo(out.name)
            info.mode=0o755
            info.size=out.stat().st_size
            with out.open("rb") as src:archive.addfile(info,src)
    print(hashlib.sha256(bundle.read_bytes()).hexdigest(),bundle.name)
