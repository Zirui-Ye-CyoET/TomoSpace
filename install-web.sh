#!/usr/bin/env bash
set -eu
umask 077
cd "$(dirname "$0")"
PYTHON="${TOMOSPACE_PYTHON:-python3}"
"$PYTHON" -I -c 'import sys,numpy,scipy,aiohttp; assert sys.version_info >= (3,10); print("Web runtime:",sys.executable,numpy.__version__,scipy.__version__,aiohttp.__version__)' || {
  echo 'Select Python 3.10+ with numpy, scipy and current aiohttp using TOMOSPACE_PYTHON.' >&2
  exit 1
}
command -v openssl >/dev/null
if [ "$(id -u)" = 0 ]; then echo "Install as your personal account." >&2; exit 1; fi
prefix="$HOME/.local/lib/tomospace-web-0.11.1"
cmd="$HOME/.local/bin/tomospace"
mkdir -p "$HOME/.local/bin" "$HOME/.local/lib"
mkdir -p "$HOME/.local/share/tomospace-097e"
install -m 700 app/deploy/manage "$HOME/.local/share/tomospace-097e/manage"
install -m 600 tomospace-web.sbatch "$HOME/.local/share/tomospace-097e/job.sbatch"
if [ -L "$cmd" ] || { [ -e "$cmd" ] && ! grep -qx '# TomoSpace managed command' "$cmd"; }; then
  echo "Existing command left unchanged: $cmd" >&2; exit 1
fi
dest=$(mktemp -d "$prefix.XXXXXXXX")
cp -R app "$dest/"
sh "$dest/app/build-ray.sh" "$dest/app"
"$PYTHON" -I - "$dest" "$cmd" <<'PY'
from pathlib import Path
import sys,shlex,os
dest,cmd=map(Path,sys.argv[1:])
base=shlex.join([sys.executable,'-I','-B',str(dest/'app'/'tomospace')])
fallback=base+' --cli'
if cmd.exists() and 'tomospace-web-' not in cmd.read_text():
    old=dest/'previous'
    old.write_bytes(cmd.read_bytes())
    old.chmod(0o700)
    fallback=shlex.quote(str(old))
script=dest/'launcher'
script.write_text(f'''#!/bin/sh
# TomoSpace managed command
export TOMOSPACE_APP={shlex.quote(str(dest/'app'))}
if [ "$1" = serve ] && [ "$TOMOSPACE_BUILD_GPU" = 1 ]; then
    sh "$TOMOSPACE_APP/build-ray.sh" "$TOMOSPACE_APP" --cuda-only
fi
case "$1" in
  convert|serve|configure|passwd|send|benchmark|--check) exec {base} "$@" ;;
  start|stop|status|restart|update) exec "$HOME/.local/share/tomospace-097e/manage" "$@" ;;
  *) exec {fallback} "$@" ;;
esac
''')
script.chmod(0o700)
import subprocess
subprocess.run([sys.executable,'-I','-B',str(dest/'app'/'tomospace'),'--check'],check=True)
os.replace(script,cmd)
PY
"$cmd" --check
echo "Next: $cmd configure --help"
