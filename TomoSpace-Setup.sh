#!/usr/bin/env bash
# TomoSpace 0.9.7d | single-owner Linux + Slurm bootstrap.
# bash TomoSpace-Setup.sh BIND_IP BROWSER_HOST PARTITION NODE DATA_DIR [PYTHON]
# Later: bash ~/.local/share/tomospace-097d/start.sh
set -Eeuo pipefail
umask 077
fail() { echo "ERROR: $*" >&2; exit 1; }
trap 'echo "Stopped at line $LINENO. Review the message above before retrying." >&2' ERR
[[ $EUID != 0 ]] || fail "Run from your own Linux login, without sudo."
unset PYTHONHOME PYTHONPATH
base="$HOME/.local/share/tomospace-097d"
cfg="$HOME/.config/tomospace-web/service.json"
cli="$HOME/.local/bin/tomospace"
dest="$HOME/.local/lib/tomospace-web-0.9.7d"
file=TomoSpace-v0.9.7d-Server.tar.gz
digest=63e217bc3a0dab5efe1714c4f9baadf13d13bf1ec5d8cfc24a90b4a5e63ddec1
url="https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.9.7d/$file"
for bin in sbatch squeue openssl curl tar sha256sum flock; do
    command -v "$bin" >/dev/null || fail "Missing $bin. Use a Slurm login shell."
done
mkdir -p "$base"
[[ -O "$base" && ! -L "$base" ]] || fail "Unsafe installation directory."
chmod 700 "$base"
exec 9>"$base/lock"
flock -n 9 || fail "Another installation is active."
if (( $# == 0 )) && [[ -s "$base/settings" ]]; then
    mapfile -t params < "$base/settings"
    set -- "${params[@]}"
fi
(( $#==5 || $#==6 )) || fail "Usage: bash $0 BIND_IP BROWSER_HOST PARTITION NODE DATA_DIR [PYTHON]"
bind=$1 host=$2 partition=$3 node=$4 data=$5 python=${6:-python3}
[[ $bind =~ ^[0-9.]+$ && $host =~ ^[a-zA-Z0-9.-]+$ && $partition =~ ^[a-zA-Z0-9_.-]+$ && $node =~ ^[a-zA-Z0-9_.-]+$ ]] || fail "Invalid address, node or partition."
[[ $data == /* && -d "$data" && -r "$data" && -x "$data" ]] || fail "Data directory unavailable: $data"
python=$(command -v "$python") || fail "Select an available Python 3.10+ executable."
"$python" -I -c 'import sys,ssl,sqlite3;sys.exit(sys.version_info < (3,10))' || fail "Python 3.10+ with SSL and SQLite required."
user=$(id -un)
echo "[1/5] Checking the current Slurm queue"
tomospace_jobs() {
    squeue -h -u "$user" -n tomospace -o '%i %T %N'
}
existing=$(tomospace_jobs) || fail "Cannot query Slurm. No job submitted."
if [[ -n "$existing" ]]; then
    printf 'Existing TomoSpace job (no duplicate submitted):\n%s\n' "$existing"
    if [[ -s "$cfg" ]]; then
        "$python" -I - "$cfg" <<'PY'
import json,sys,subprocess
c=json.load(open(sys.argv[1]))
print("When running: https://%s:%s  Username: %s"%(c['host'],c['port'],c['user']),flush=True)
subprocess.run(['openssl','x509','-in',c['cert'],'-noout','-fingerprint','-sha256','-enddate'],check=True)
PY
    fi
    exit 0
fi
if [[ ! "$0" -ef "$base/start.sh" ]]; then
    install -m 700 "$0" "$base/start.sh"
fi
echo "[2/5] Preparing a private Python environment"
if [[ ! -d "$dest" ]]; then
    venv="$base/venv"
    if [[ ! -x "$venv/bin/python" ]]; then
        "$python" -I -m venv --system-site-packages "$venv"
    fi
    export TOMOSPACE_PYTHON="$venv/bin/python"
    check_runtime() {
        "$TOMOSPACE_PYTHON" -I -c 'import numpy,scipy,aiohttp; v=tuple(map(int,aiohttp.__version__.split(".")[:2])); assert (3,12)<=v<(4,0)'
    }
    if ! check_runtime 2>/dev/null; then
        get_deps() {
            "$TOMOSPACE_PYTHON" -I -m pip --isolated install --disable-pip-version-check --only-binary=:all: \
              --timeout 20 --retries 1 -i "$1" numpy scipy 'aiohttp>=3.12,<4'
        }
        get_deps https://pypi.tuna.tsinghua.edu.cn/simple || get_deps https://pypi.org/simple
        check_runtime
    fi
fi
echo "[3/5] Checking the signed-in user's installation and release checksum"
valid() { [[ -f "$1" ]] && echo "$digest  $1" | sha256sum -c - >/dev/null 2>&1; }
if ! valid "$base/$file"; then
    if valid "$PWD/$file"; then
        cp "$PWD/$file" "$base/$file.part"
    else
        curl -fSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 12 --max-time 120 \
             "$url" -o "$base/$file.part" || fail "Download $file manually into $PWD and retry."
    fi
    valid "$base/$file.part" || fail "SHA-256 mismatch. Installation stopped."
    mv "$base/$file.part" "$base/$file"
fi
cd "$base"
tmp=$(mktemp -d "$base/unpack.XXXXXX")
trap '"$python" -I -c "import shutil,sys;shutil.rmtree(sys.argv[1],ignore_errors=True)" "$tmp"' EXIT
tar -xzf "$file" -C "$tmp"
if [[ ! -d "$dest" ]]; then
    bash "$tmp/install-web.sh"
fi
[[ -x "$cli" ]] && grep -Fq "$dest/app/tomospace" "$cli" || fail "Existing launcher differs. It was left unchanged."
"$cli" --check | grep -F 'TomoSpace 0.9.7d' || fail "The existing runtime needs attention."
"$cli" serve --help >/dev/null
install -m 600 "$tmp/tomospace-web.sbatch" "$base/job.sbatch"
echo "[4/5] Checking private HTTPS configuration"
if [[ ! -e "$cfg" ]]; then
    [[ -t 0 ]] || fail "Run interactively to set a private password."
    echo "Enter a NEW TomoSpace password twice (14-256 characters). Do not use your SSH password."
    "$cli" configure --user "$user" --bind "$bind" --host "$host" --port 8765 \
        --work "$HOME/TomoProjects" --data "$data"
fi
"$python" -I - "$cfg" "$bind" "$host" "$data" <<'PY'
import json,sys,os,ssl,subprocess
from pathlib import Path
path,bind,host,data=sys.argv[1:]
c=json.loads(Path(path).read_text())
if (c['bind'],c['host'],c['port'])!=(bind,host.lower(),8765) or str(Path(data).resolve()) not in c['data']:
    sys.exit("Existing configuration differs. No settings overwritten or job submitted.")
for f in (Path(path),Path(path).parent,Path(c['key'])):
    if f.is_symlink() or f.stat().st_uid!=os.getuid() or f.stat().st_mode & 0o077:
        sys.exit("Expected a private owner-only file or directory: "+str(f))
ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(c['cert'],c['key'])
print("Username:",c['user'],"\nProject root:",c['work'],flush=True)
subprocess.run(['openssl','x509','-noout','-in',c['cert'],'-fingerprint','-sha256','-enddate','-checkend','28800'],check=True)
PY
printf '%s\n' "$bind" "$host" "$partition" "$node" "$data" "$python" > settings.tmp
mv settings.tmp settings
echo "Verify the certificate fingerprint before signing in. Use a trusted certificate for real work."
echo "[5/5] Submitting one job (8 CPUs, 32 GiB, 8 hours, no GPU)"
echo "Next time: bash ~/.local/share/tomospace-097d/start.sh"
existing=$(tomospace_jobs) || fail "Cannot query Slurm."
[[ -z "$existing" ]] || { echo "$existing"; exit 0; }
submitted=$(sbatch --parsable -p "$partition" -w "$node" "$base/job.sbatch")
job=${submitted%%;*}
[[ $job =~ ^[0-9]+$ ]] || fail "Unexpected Slurm response: $submitted. Run squeue -u $user."
log="$base/tomospace-$job.log"
echo "Job: $job | Log: $log"
echo "Browser URL when ready: https://$host:8765"
for ((i=0;i<20;i++)); do
    sleep 2
    status=$(squeue -h -j "$job" -o '%T' 2>/dev/null || true)
    if [[ $status == PENDING ]]; then
        echo "Queued. Check squeue -j $job. Open the URL once running."
        exit 0
    fi
    if [[ -s "$log" ]] && grep -q '^Open https://' "$log"; then
        sleep 2
        if [[ $(squeue -h -j "$job" -o '%T' 2>/dev/null || true) == RUNNING ]]; then
            echo "Server process running. Open https://$host:8765 in the authorized network."
            exit 0
        fi
    fi
    if [[ -z "$status" && -s "$log" ]]; then
        tail -n 15 "$log"
        fail "Job ended. Check the node, Python runtime and port availability."
    fi
done
echo "Startup not yet confirmed. Check squeue -j $job and $log."
