"""Print a local SSH command from a job's private connection file."""
import argparse
import json
import shlex
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('session',type=Path)
p.add_argument('--jump',help='SSH login node or local SSH alias')
p.add_argument('--user',required=True)
p.add_argument('--node',help='Override node hostname with a reachable SSH alias')
args=p.parse_args()
data=json.loads(args.session.read_text(encoding='utf8'))
if args.session.stat().st_mode & 0o077:
    p.error('Connection file must be private (chmod 600)')
cmd=['ssh','-N','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30']
if args.jump:
    cmd+=['-J',args.jump]
cmd+=['-L',f"127.0.0.1:{int(data['localPort'])}:127.0.0.1:{int(data['port'])}",args.user+'@'+(args.node or data['node'])]
print('Run on your laptop and keep open:\n',shlex.join(cmd))
print('Private browser URL (do not share):\n',data['url'])
