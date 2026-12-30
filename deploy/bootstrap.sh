#!/usr/bin/env bash
# Self-contained launcher. The payload follows the end of this script.
set -Eeuo pipefail
umask 077
die(){ echo "ERROR: $*" >&2; exit 1; }
[[ $EUID != 0 ]] || die "Use a personal login, without sudo."
here=$(cd "$(dirname "$0")" && pwd)
base="$HOME/.local/share/tomospace-097e"
cli="$HOME/.local/bin/tomospace"
mkdir -p "$base"
[[ -O $base && ! -L $base ]] || die 'Unsafe installation directory'
chmod 700 "$base"
exec 9>"$base/installer.lock"
flock -n 9 || die 'Installation in progress'
user=$(id -un)
gpu=()
if [[ ${1:-} == --gpu ]]; then
    gpu=(--gpu)
    shift
fi
upgrade=0
if [[ ${1:-} == --upgrade ]]; then
    shift
    upgrade=1
    if [[ $# == 0 && -f "$base/site" ]]; then
        mapfile -t saved <"$base/site"
        set -- "${saved[@]}"
    fi
fi
# A site file is plain data, never sourced. User rows override the default.
if [[ $# == 0 && -f "$here/TomoSpace.site" ]]; then
    line=$(awk -v who="$user" '$1==who {print; found=1; exit} $1=="*" {fallback=$0} END{if(!found)print fallback}' "$here/TomoSpace.site")
    [[ -n "$line" ]] || die "Ask the lab manager to assign a host and port to $user."
    read -r owner bind host partition node port py shared <<<"$line"
    set -- "$bind" "$host" "$partition" "$node" "$port" "$py" "$shared"
elif [[ $# == 0 && -f "$base/site" ]]; then
    mapfile -t params <"$base/site"
    set -- "${params[@]}"
fi
[[ $# == 7 ]] || die "Place TomoSpace.site beside this file, or supply BIND HOST PARTITION NODE PORT PYTHON SHARED_ROOT."
bind=$1 host=$2 partition=$3 node=$4 port=$5 py=$6 shared=$7
[[ "$partition" =~ ^[a-zA-Z0-9_.-]+$ && "$node" =~ ^[a-zA-Z0-9_.-]+$ && "$port" =~ ^[0-9]+$ ]] || die 'Check the site settings.'
[[ "$py" == /* && -x "$py" && "$shared" == /* && -d "$shared" && -x "$shared" ]] || die 'Check the site Python and shared folder.'
for name in sbatch squeue openssl sha256sum tar; do command -v "$name" >/dev/null || die "Missing $name"; done
unset PYTHONHOME PYTHONPATH
echo 'TomoSpace 0.11.1 | Personal Web'
echo "[1/4] Verifying installation files"
tmp=$(mktemp -d "$base/unpack.XXXXXX")
trap '"$py" -I -c "import sys,shutil;shutil.rmtree(sys.argv[1],ignore_errors=True)" "$tmp"' EXIT
line=$(awk '/^__PAYLOAD__$/ {print NR+1;exit}' "$0")
tail -n +"$line" "$0" >"$tmp/bundle.tar"
echo "@HASH@  $tmp/bundle.tar" | sha256sum -c -
tar xf "$tmp/bundle.tar" -C "$tmp"
tar xzf "$tmp/server.tar.gz" -C "$tmp"
echo "[2/4] Preparing Python"
venv="$base/venv-0111"
export TOMOSPACE_PYTHON="$venv/bin/python"
if [[ -d "$tmp/wheels" ]]; then
    "$py" -I -c 'import sys,platform;sys.exit(sys.version_info[:2]!=(3,12) or platform.machine()!="x86_64")' || die "Offline bundle requires x86-64 Python 3.12. Try the online installer."
    [[ -x "$TOMOSPACE_PYTHON" ]] || "$py" -I -m venv "$venv"
    "$TOMOSPACE_PYTHON" -I -m pip --isolated install --no-index --disable-pip-version-check --find-links "$tmp/wheels" numpy scipy aiohttp nodejs-wheel-binaries==24.19.0
else
    [[ -x "$TOMOSPACE_PYTHON" ]] || "$py" -I -m venv --system-site-packages "$venv"
    "$TOMOSPACE_PYTHON" -I -m pip --isolated install --disable-pip-version-check --only-binary=:all: --timeout 20 --retries 1 numpy scipy 'aiohttp>=3.12,<4' nodejs-wheel-binaries==24.19.0
fi
echo "[3/4] Installing and configuring HTTPS"
dest="$HOME/.local/lib/tomospace-web-0.11.1"
active=$(squeue -h -u "$user" -n tomospace -o '%i %T %N')
if [[ -n "$active" ]]; then
    if [[ $upgrade == 1 && -s "$base/job.id" ]]; then
        jid=$(cat "$base/job.id")
        [[ "$jid" =~ ^[0-9]+$ && "$active" != *$'\n'* && "${active%% *}" == "$jid" ]] || die "Unmanaged job. Check squeue before upgrading."
        echo "Stopping managed job $jid"
        "$cli" stop
    elif [[ "$active" != *COMPLETING* ]]; then
        die "Save your work and use --upgrade, or stop your own job first: $active"
    fi
    for i in {1..60}; do
        active=$(squeue -h -u "$user" -n tomospace -o '%i %T %N')
        [[ -n "$active" ]] || break
        sleep 2
    done
    [[ -z "$active" ]] || die "Job is still stopping. Retry after it finishes."
fi
conf="$HOME/.config/tomospace-web/service.json"
files=("$cli" "$base/manage" "$base/job.sbatch" "$base/site" "$conf")
for i in "${!files[@]}"; do
    if [[ -f "${files[i]}" && ! -L "${files[i]}" ]]; then cp -p "${files[i]}" "$tmp/save-$i"; fi
done
rollback(){
    local i target
    for i in "${!files[@]}"; do
        target=${files[i]}
        if [[ -f "$tmp/save-$i" ]]; then
            cp -p "$tmp/save-$i" "$target.restore.$$" && mv -f "$target.restore.$$" "$target"
        fi
    done
    echo "Upgrade failed. Existing launcher and settings restored. Check job status before restarting." >&2
}
trap 'code=$?; if ((code)); then rollback; fi; "$py" -I -c "import sys,shutil;shutil.rmtree(sys.argv[1],ignore_errors=True)" "$tmp"; exit "$code"' EXIT
bash "$tmp/install-web.sh"
grep -Fq "$dest." "$cli" || die "Unexpected launcher. Existing installation retained."
"$cli" serve --help >/dev/null
conf="$HOME/.config/tomospace-web/service.json"
if [[ ! -e $conf ]]; then
    echo "Create an independent password (8-256 characters; 12+ recommended)."
    "$cli" configure --user "$user" --host "$host" --bind "$bind" --port "$port" --work "$HOME/TomoProjects" --data "$HOME" --data "$shared"
else
    "$TOMOSPACE_PYTHON" -I - "$conf" "$bind" "$host" "$port" "$HOME" "$shared" <<'PY'
import sys,os,json,tempfile,ssl
from pathlib import Path
f,bind,host,port,home,shared=sys.argv[1:]
f=Path(f)
if any(p.is_symlink() or p.stat().st_uid!=os.getuid() or p.stat().st_mode&0o077 for p in (f,f.parent)):
    sys.exit('Use private settings (mode 600) in a private folder (700).')
cfg=json.loads(f.read_text())
if (cfg['bind'],cfg['host'],cfg['port'])!=(bind,host.lower(),int(port)):
    sys.exit('Address differs from previous deployment. Reconfigure explicitly with tomospace configure.')
ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(cfg['cert'],cfg['key'])
for root in [home,shared]:
    name=str(Path(root).resolve(strict=True))
    if name=='/':sys.exit('Root filesystem is not a valid share')
    if name not in cfg['data']:cfg['data'].append(name)
backup=f.with_name('pre-0111.json')
if not backup.exists():
    with backup.open('x') as out:out.write(f.read_text())
with tempfile.NamedTemporaryFile(mode='w',dir=f.parent,delete=False) as out:json.dump(cfg,out)
os.replace(out.name,f)
print('Existing credentials kept. Username:',cfg['user'])
PY
fi
cert=$("$py" -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["cert"])' "$conf")
openssl x509 -in "$cert" -noout -enddate -fingerprint -sha256 -checkend 28800
printf '%s\n' "$@" >"$base/site.new"
mv "$base/site.new" "$base/site"
echo "Verify the certificate over SSH before signing in. Use trusted TLS for production."
echo "[4/4] Scheduling on $node"
"$cli" start "${gpu[@]}"
echo "Next time: ~/.local/bin/tomospace start ${gpu[*]}"
exit 0
__PAYLOAD__
