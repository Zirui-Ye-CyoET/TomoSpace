#!/bin/sh
set -eu
cd "$(dirname "$0")"
tar -czf TomoSpace-Server.tar.gz --transform='s|^|app/|;s|^app/setup.sh$|setup.sh|' setup.sh tomospace volume-api.js volume_source.py remote.py remote.html browser_files.py library_store.py TomoSpace.py outputs
