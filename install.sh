#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
app="$HOME/.local/lib/tomospace"
bin="$HOME/.local/bin/tomospace"
menu="${XDG_DATA_HOME:-$HOME/.local/share}/applications/tomospace.desktop"
files="outputs/modules/*.js outputs/modules/*.css tomospace cli_bridge.py volume_source.py mask_distance.py leveling.py cinema.py volume_ray.cpp build-ray.sh browser_files.py remote.py remote.html TomoSpace.py library_store.py session_store.py scientific_files.py README.md outputs/TomoSpace.html outputs/Manual.md install.sh"
if [ "${1:-}" = --uninstall ]; then
    [ -f "$app/.tomospace-linux" ] || { echo "No managed installation."; exit 1; }
    if [ "$(readlink "$bin" || :)" = "$app/tomospace" ]; then rm "$bin"; fi
    if grep -qs '^X-TomoSpace-Managed=true$' "$menu"; then rm "$menu"; fi
    for f in $files .tomospace-linux; do rm -f "$app/$f"; done
    rmdir "$app/outputs/modules" "$app/outputs" "$app" 2>/dev/null || :
    echo "Uninstalled. Workspaces and projects retained."
    exit
fi
[ "$#" = 0 ] || { echo "Usage: sh install.sh [--uninstall]"; exit 1; }
python3 -B tomospace --check
if [ -L "$app" ] || { [ -e "$app" ] && [ ! -f "$app/.tomospace-linux" ]; }; then
    echo "Unmanaged directory: $app"; exit 1
fi
if { [ -e "$bin" ] || [ -L "$bin" ]; } && [ "$(readlink "$bin" || :)" != "$app/tomospace" ]; then
    echo "Existing command: $bin"; exit 1
fi
mkdir -p "$app/outputs/modules" "$(dirname "$bin")"
touch "$app/.tomospace-linux"
for f in $files; do
    if [ ! "$f" -ef "$app/$f" ]; then install -m 600 "$f" "$app/$f"; fi
done
sh build-ray.sh "$app"
chmod 700 "$app/tomospace"
if [ ! -L "$bin" ]; then ln -s "$app/tomospace" "$bin"; fi
if [ ! -L "$menu" ] && { [ ! -e "$menu" ] || grep -qs '^X-TomoSpace-Managed=true$' "$menu"; }; then
    mkdir -p "$(dirname "$menu")"
    cat > "$menu" <<'EOF'
[Desktop Entry]
Type=Application
Name=TomoSpace
Comment=View and review tomograms
Exec=sh -c "exec \\"\\$HOME/.local/bin/tomospace\\""
Terminal=true
Icon=applications-science
Categories=Science;Biology;
X-TomoSpace-Managed=true
EOF
fi
echo "Start: $bin"
