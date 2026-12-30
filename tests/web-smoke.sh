#!/usr/bin/env bash
set -eu
umask 077
cd "$(dirname "$0")/.."
export TEST_DIR=$(mktemp -d)
export TEST_PORT=$(python -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
export HOME="$TEST_DIR"
tar xzf "${TS_TAR:-TomoSpace-Server.tar.gz}" -C "$HOME"
mkdir "$HOME/data"
bash "$HOME/install-web.sh"
python - <<'PY'
import secrets,struct
from pathlib import Path
root=Path.home()
for name in ("particles.star","tomo.mod","motl.csv"):(root/"data"/name).write_bytes(b"fixture")
(root/"data/outside").symlink_to(root)
pw=secrets.token_urlsafe()
(root/"pw").write_text((pw+"\n")*2)
header=bytearray(1024)
struct.pack_into('<4i',header,0,64,48,32,2)
struct.pack_into('<3i3f3f3i',header,28,64,48,32,64,48,32,90,90,90,1,2,3)
header[208:214]=b'MAP DA'
(root/"data/demo.mrc").write_bytes(header+struct.pack('<64f',*range(64))*48*32)
struct.pack_into('<4i',header,0,1024,1024,512,2)
struct.pack_into('<3i3f',header,28,1024,1024,512,1024,1024,512)
with (root/'data/large.mrc').open('wb') as f:
    f.write(header)
    f.truncate(1024+2**31)
PY
cli="$HOME/.local/bin/tomospace"
"$cli" configure --user demo --bind 127.0.0.1 --host 127.0.0.1 --port "$TEST_PORT" --work "$HOME/projects" --data "$HOME/data" <"$HOME/pw"
"$cli" send "$HOME/data/demo.mrc"
"$cli" serve &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for i in {1..60}; do
  if curl --cacert "$HOME/.config/tomospace-web/server.crt" -fs "https://127.0.0.1:$TEST_PORT/" >/dev/null; then break; fi
  sleep .25
done
curl --cacert "$HOME/.config/tomospace-web/server.crt" -fs "https://127.0.0.1:$TEST_PORT/" >/dev/null
node -r ./scripts/browser.cjs tests/web.cjs
