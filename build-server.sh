#!/bin/sh
set -eu
cd "$(dirname "$0")"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u+rwX,go+rX,go-w' -czf TomoSpace-Server.tar.gz --transform='s|^|app/|;s|^app/setup.sh$|setup.sh|;s|^app/install-cli.sh$|install-cli.sh|;s|^app/install-system.sh$|install-system.sh|' scripts/verify_sta.py scripts/sta-requirements.txt setup.sh install-system.sh install-cli.sh cli_bridge.py tomospace volume_source.py mask_distance.py leveling.py cinema.py volume_ray.cpp build-ray.sh remote.py remote.html browser_files.py library_store.py TomoSpace.py outputs/TomoSpace.html outputs/Manual.md outputs/modules/*.css outputs/modules/*.js
