#!/usr/bin/env bash
# Install into this account. Never change system Conda, shell profiles or shared code.
set -eu
umask 077
if [ "$(id -u)" = 0 ]; then echo 'Run as your regular account, without sudo.' >&2; exit 1; fi
src=$(cd "$(dirname "$0")" && pwd)
python=$(python3 -c 'import sys;print(sys.executable)')
"$python" -B "$src/app/tomospace" --remote --check
dest="$HOME/.local/lib/tomospace-0.9.1a"
bin="$HOME/.local/bin/tomospace"
work="$HOME/.local/state/tomospace/profile"
if [ -L "$bin" ] || { [ -e "$bin" ] && ! grep -qx '# TomoSpace managed command' "$bin"; }; then
 echo "Existing command left unchanged: $bin" >&2; exit 1
fi
if [ -L "$dest" ] || { [ -e "$dest" ] && [ ! -f "$dest/.managed" ]; }; then
 echo "Unmanaged directory: $dest" >&2; exit 1
fi
mkdir -p "$dest" "$(dirname "$bin")" "$work"
work=$(cd "$work" && pwd -P)
test "$work" != /
touch "$dest/.managed"
cp -R "$src/app" "$dest/"
sh "$dest/app/build-ray.sh" "$dest/app"
"$python" - "$bin" "$work" "$dest" "$@" <<'PY'
from pathlib import Path
import sys,json,shlex,secrets
bin,work,dest=map(Path,sys.argv[1:4])
config=work/'workspace.json'
if config.is_symlink():raise SystemExit("Refusing a symlinked workspace.json")
def save(path,text):
    temp=path.with_name(secrets.token_hex(16))
    with temp.open('x') as f:f.write(text)
    temp.replace(path)
roots=json.loads(config.read_text())['roots'] if config.exists() else []
for name in sys.argv[4:] or ([] if roots else [str(Path.home())]):
    root=Path(name).expanduser().resolve(strict=True)
    if not root.is_dir() or root==Path('/'):raise SystemExit("Choose a data directory other than /")
    if str(root) not in roots:roots.append(str(root))
save(config,json.dumps(dict(roots=roots),indent=2))
cmd=shlex.join([sys.executable,'-B',str(dest/'app'/'tomospace'),'--profile',str(work)])
save(bin,'#!/bin/sh\n# TomoSpace managed command\nexec '+cmd+' --cli "$@"\n')
bin.chmod(0o700)
print("Installed:",bin,"\nWorkspace:",work,"\nBrowse:",*roots)
PY
"$bin" --check
echo 'Start TomoSpace-Bridge.cmd on Windows, then run tomospace in SSH.'
