#!/usr/bin/env bash
# Install read-only application files. User configuration is created on first use.
set -euo pipefail
umask 022
cd "$(dirname "$0")"
prefix=${1:-/usr/local}
if [[ "$prefix" != /* || "$prefix" == *"'"* || "$prefix" == *$'\n'* ]]; then
 echo 'Use an absolute installation prefix.' >&2; exit 1
fi
if [[ "$prefix" = /usr/local && $EUID != 0 ]]; then
 echo 'For shared installation run sudo bash install-system.sh' >&2; exit 1
fi
/usr/bin/python3 -I -B -c 'import sys, sqlite3, numpy; assert sys.version_info >= (3,9)' || {
 echo 'Install Python 3.9+ and python3-numpy with the system package manager.' >&2; exit 1; }
dest="$prefix/lib/tomospace/0.9.9d"
bin="$prefix/bin/tomospace"
if [[ -L "$bin" || -e "$bin" && ! -f "$bin" ]] || { [[ -f "$bin" ]] && ! grep -qx '# TomoSpace system command' "$bin"; }; then
 echo "Existing command left unchanged: $bin" >&2; exit 1
fi
if [[ -e "$dest" || -L "$dest" ]];then echo "Version already installed: $dest" >&2; exit 1; fi
mkdir -p "$prefix/bin" "$prefix/lib/tomospace"
stage=$(mktemp -d "$prefix/lib/tomospace/.stage.XXXXXXXX")
mkdir -p "$stage/outputs/modules"
for file in tomospace cli_bridge.py TomoSpace.py remote.py browser_files.py library_store.py session_store.py scientific_files.py remote.html volume_source.py mask_distance.py leveling.py cinema.py volume_ray.cpp build-ray.sh outputs/TomoSpace.html outputs/Manual.md; do
 install -m 644 "app/$file" "$stage/$file"
done
for mfile in app/outputs/modules/*; do
 install -m 644 "$mfile" "$stage/outputs/modules/$(basename "$mfile")"
done
sh app/build-ray.sh "$stage"
chmod 755 "$stage"
mv -T "$stage" "$dest"
tmp=$(mktemp "$prefix/bin/.tomospace.XXXXXXXX")
printf '%s\n' '#!/bin/sh' '# TomoSpace system command' "exec /usr/bin/python3 -I -B '$dest/tomospace' --system --cli \"\$@\"" > "$tmp"
chmod 755 "$tmp"
mv -T "$tmp" "$bin"
echo "Installed $bin. Run tomospace --check as your own user."
