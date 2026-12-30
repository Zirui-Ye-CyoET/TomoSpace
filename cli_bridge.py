"""Private per-account command channel. Only the SSH client receives browser URLs."""
import fcntl
import json
import os
from pathlib import Path
import secrets
import socket
import threading

VERSION = "0.9.7g"
LIMIT = 4 * 1024 * 1024


def endpoint():
    root = Path.home() / ".local" / "state" / "tomospace"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.is_symlink() or root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077:
        raise SystemExit("Use a private ~/.local/state/tomospace directory (mode 700).")
    return root / "desktop.sock"


def submit(paths, slices, workspace):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(15)
        try:
            client.connect(str(endpoint()))
        except (FileNotFoundError, ConnectionRefusedError):
            return False
        # Old bridges reject a three-field request before launching a stale page.
        data = json.dumps([list(map(str, paths)), slices, VERSION, str(workspace)]).encode()
        if len(data) > LIMIT:
            raise SystemExit("Too many paths for one command.")
        client.sendall(data + b"\n")
        result = client.makefile("rb").readline(4096)
        if b"too many values to unpack" in result:
            raise SystemExit("Outdated Windows bridge. Disconnect and exit, then restart TomoSpace-Background.cmd.")
        if result != b"OK\n":
            raise SystemExit(result.decode(errors="replace").strip() or "Bridge disconnected.")
        print("Bridge accepted:", str(len(paths))+" volume(s)" if paths else "New / Import Project")
        return True


def listen(server, url):
    path = endpoint()
    lock = path.with_suffix(".lock").open("a")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit("A desktop bridge is already running for this account.")
    path.unlink(missing_ok=True)
    listener = socket.socket(socket.AF_UNIX)
    listener.bind(str(path))
    listener.listen(8)
    server.bridge_lock = lock
    server.launches = {}

    def handle():
        while True:
            conn, _ = listener.accept()
            with conn:
                conn.settimeout(10)
                try:
                    with conn.makefile("rb") as stream:
                        raw = stream.readline(LIMIT + 2)
                    if len(raw) > LIMIT + 1 or not raw.endswith(b"\n"):
                        raise ValueError("Invalid launch request")
                    request=json.loads(raw)
                    if len(request)!=4 or request[2]!=VERSION:
                        raise ValueError("CLI and bridge versions differ. Check your PATH and reconnect the Windows bridge.")
                    names,slices,_,workspace=request
                    work=Path(workspace)
                    if not work.is_absolute() or not work.is_dir() or work.resolve()!=work or work.stat().st_uid!=os.getuid():
                        raise ValueError("Invalid working directory")
                    files = [Path(n) for n in names]
                    if any(not f.is_absolute() or not f.is_file() or
                           f.suffix.lower() not in (".mrc", ".rec", ".map", ".st") for f in files):
                        raise ValueError("Check the volume paths.")
                    key = secrets.token_hex(16)
                    with server.input_lock:
                        indices = {p: i for i, p in enumerate(server.inputs)}
                        for f in files:
                            indices.setdefault(f, len(indices))
                        server.inputs = tuple(indices)
                        if len(server.launches) >= 512:
                            del server.launches[next(iter(server.launches))]
                        dest=next((k for k,v in server.destinations.items() if v==work),secrets.token_hex(16))
                        server.destinations[dest]=work
                        server.launches[key] = ([indices[f] for f in files], bool(slices),dest)
                    print(url + "&launch=" + key, flush=True)
                    conn.sendall(b"OK\n")
                except (TypeError, ValueError, OSError) as err:
                    try:
                        conn.sendall((str(err) + "\n").encode())
                    except OSError:
                        pass

    threading.Thread(target=handle, daemon=True).start()
    print("TomoSpace ready. Run tomospace in your SSH terminal. Keep this window open.", flush=True)
