#!/bin/sh
set -eu
cd "$(dirname "$0")"
tar -czf TomoSpace-Server.tar.gz --transform='s|^|app/|;s|^app/setup.sh$|setup.sh|;s|^app/install-cli.sh$|install-cli.sh|;s|^app/install-system.sh$|install-system.sh|' setup.sh install-system.sh install-cli.sh cli_bridge.py tomospace volume-api.js volume_source.py leveling.py remote.py remote.html browser_files.py library_store.py TomoSpace.py outputs
