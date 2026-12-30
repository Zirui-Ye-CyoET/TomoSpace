import os,sys,pexpect,subprocess,secrets,tempfile,pathlib,shutil
from pathlib import Path
base=Path(tempfile.mkdtemp())
home=base/'home'
data=base/'shared'
home.mkdir()
data.mkdir()
os.environ['HOME']=str(home)
os.environ['PATH']=str(base)+':'+os.environ['PATH']
for name,body in [('sbatch','echo "$TOMOSPACE_JOB_GPU $*" >"$HOME/request";echo 123 >"$HOME/job";echo 123'),('squeue','if [[ -s "$HOME/job" ]];then echo "123 PENDING";fi'),('scancel',': >"$HOME/job"')]:
 p=base/name
 p.write_text('#!/bin/bash\n'+body+'\n')
 p.chmod(0o700)
src=base/'test.run'
shutil.copyfile(sys.argv[2] if len(sys.argv)>2 else sys.argv[1],src)
(base/'TomoSpace.site').write_text(f'* 127.0.0.1 127.0.0.1 lab node 9876 {sys.executable} {data}\n')
pw=secrets.token_hex(4)
cli=home/'.local/bin/tomospace'
for cmd in (['bash',str(src)],[str(cli),'passwd']):
 child=pexpect.spawn(cmd[0],cmd[1:],encoding='utf8',timeout=360)
 try:
  for text in ['New TomoSpace password','Confirm password']:
   child.expect(text);child.sendline(pw)
  child.expect(pexpect.EOF);print(child.before[-500:]);child.close()
  assert child.exitstatus==0
 except Exception:
  print(child.before[-1000:].replace(pw,'REDACTED')); raise
for cmd in ['status','start','restart','stop','start']:
 subprocess.run([cli,cmd],check=True)
assert (home/'request').read_text().startswith('0 ') and '--gres' not in (home/'request').read_text()
subprocess.run([cli,'restart','--gpu'],check=True)
assert (home/'request').read_text().startswith('1 ') and '--gres=gpu:1' in (home/'request').read_text()
print('PASS offline installation, 8 chars, private runtime, status, duplicate job, stop and restart')
(base/'TomoSpace.site').unlink()
if len(sys.argv)>2:shutil.copyfile(sys.argv[1],src)
for i in range(2):
 subprocess.run(['bash',src,*(['--gpu'] if i else []),'--upgrade'],check=True)
 assert (home/'request').read_text().startswith(str(i)+' ')
 assert 'previous' not in cli.read_text()
 assert '0.10.0' in subprocess.check_output([cli,'--check'],text=True)
before=cli.read_bytes()
(base/'sbatch').write_text('#!/bin/bash\nexit 1\n')
assert subprocess.run(['bash',src,'--upgrade']).returncode!=0
assert cli.read_bytes()==before
print('PASS repeated offline upgrades, preserved site settings and failed-submit rollback')
