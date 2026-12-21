#!/usr/bin/env bash
set -eu
umask 077
cd "$(dirname "$0")"
python3 -B app/tomospace --remote --check
if [ "$#" = 0 ]; then
  printf 'Data folder (absolute path, Enter for %s): ' "$HOME"
  read -r folder
  set -- "${folder:-$HOME}"
fi
python3 - "$@" <<'PY'
import json, pathlib, shlex, sys, secrets
from pathlib import Path
base=Path.cwd()
roots=[]
for path in sys.argv[1:]:
    p=Path(path).expanduser().resolve(strict=True)
    if not p.is_dir() or p==Path('/'):sys.exit(f'Choose a data folder: {p}')
    if str(p) not in roots: roots.append(str(p))
def save(name,content):
    tmp=base/secrets.token_hex(16)
    with tmp.open('x',encoding='utf8') as f:f.write(content)
    tmp.replace(base/name)
save('workspace.json',json.dumps(dict(roots=roots),ensure_ascii=False,indent=2))
save('start.sh','#!/bin/sh\nset -eu\ncd "$(dirname "$0")"\nport=${1:-8765}\nif [ "$#" -gt 0 ]; then shift; fi\nexec '+shlex.quote(sys.executable)+' -B app/tomospace --remote --profile "$PWD" --port "$port" "$@"\n')
print('Ready:',base,'\nData:',*roots,sep='\n')
print('Open TomoSpace.cmd on Windows. No need to start the server manually.')
PY
