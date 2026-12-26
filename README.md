# TomoSpace v0.9.6a

TomoSpace is a cryo-electron tomography workstation viewer for project management, multi-volume QC and 3D annotation. A Linux process serves data over a private SSH Bridge to the local Windows browser. The same modular client also runs with the desktop launcher.

## Install

- [Workstation ZIP](packages/TomoSpace-v0.9.6a-Workstation.zip) includes the Windows Bridge, server archive, quick start and Chinese upgrade guide.
- [Linux server only](packages/TomoSpace-v0.9.6a-Server.tar.gz) and [SHA-256 checksums](packages/SHA256SUMS-v0.9.6a.txt)
- [Installation steps](QUICKSTART.txt) · [Chinese guide](guides/TomoSpace-v0.9.6a-zh.md) · [Field guide](outputs/Manual.md)

Use a fresh directory on Ubuntu. Stop the old Windows Bridge after saving your project.

```sh
sudo apt-get install python3-numpy g++ ffmpeg
tar -xzf TomoSpace-v0.9.6a-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

Run TomoSpace-Bridge.cmd on Windows. In a regular SSH terminal, run `tomospace &` to create or import a project, `tomospace one.mrc` for View, or `tomospace *.mrc` for multiple volumes. Keep the Bridge connected and the session URL private. The shared install uses system Python. Check `type -a tomospace` if an older user command takes precedence.

## Independent STA checks

The optional [SciPy verifier](scripts/verify_sta.py) compares RELION 5 poses and physical centers by particle identity. It supports existing half maps or two runs of relion_tomo_reconstruct_particle from the RELION project root. Both map modes require matched rlnRandomSubset values including both halves. It never assigns half sets. Use an isolated Python environment.

```sh
python -m pip install -r scripts/sta-requirements.txt
python scripts/verify_sta.py particles.star patched.star
python scripts/verify_sta.py --help
```

New RELION 5 tables carry file-local IDs and bin-1 sampling. Confirming a crop cannot bypass the 0.5% spacing check. The export dialog warns before reducing imported metadata or dropping source rows. For Windows SSH diagnostics, run `TomoSpace-Bridge.cmd -Foreground`.

## Particle exchange in 0.9.6a

In Navigate → Model → RELION · STA, import a STAR, verify grid mapping and append matched rows. Use **Patch source STAR** and preview the excluded row count before writing. Keep the input file. Unselected rows are excluded. A new table has fewer columns.

- Display uses refined centers. Preserve keeps raw extraction coordinates. Bake combines the Origin correction into coordinates.
- Export RELION 3 by tomogram or a PEET +Z bundle. IMOD points now match XYZ by default. Select legacy XY +0.5 for older shifted inputs.
- Fix flipped preserves the pose decomposition. Mask spacing can be overridden in a project without writing the mask.
- Run `node --test tests/unit/scientific-io.test.mjs` for the anonymized 78-row reference. Optional TS_GOLDEN_DIR points to a local paired reference directory.

## Workstation features

- View and Navigate use bounded batches of ordered, source-grid slices. The default target is 20 fps. Adaptive transports 8-bit display values. Original in View requests float data. During playback, new side scans wait and Navigate redraws the active plane. Frame timing is visible in the playback tooltip.
- Model adds reversible particle review with score, mask and duplicate filters, trace inspection, and membrane measurements and interpolation. Segment adds six-connected island cleanup in a crop.
- The client, decoder worker, tests and packages use the same live sources. [Architecture](docs/ARCHITECTURE.md) · [Changes](CHANGELOG.md) · [Next milestones](ROADMAP.md)

Spatial registration still needs visual inspection. Check source data and calibrations before editing. Preserve project backups and all leveled transform files. Review the Origin and IMOD conventions below before exchanging annotations.

## Developer checks

Use Node.js 22.12+ and Python 3.9+ with NumPy. Run commands at the repository root on Linux. Use Chromium, FFmpeg, ffprobe and unzip for the end-to-end checks.

```sh
npm ci
python3 scripts/demo.py
npm run build
npm test
python3 -m unittest discover -s tests
export TOMO_CHROMIUM=/usr/bin/chromium
npm run e2e
TS_DENSE=1 TS_WIFI=1 node -r ./scripts/browser.cjs tests/cinema.cjs
python3 scripts/package.py
TS_SYSTEM=1 TS_TAR="$PWD/packages/TomoSpace-v0.9.6a-Server.tar.gz" node -r ./scripts/browser.cjs tests/cli.cjs
(cd packages && sha256sum -c SHA256SUMS-v0.9.6a.txt)
```

The demo generator creates synthetic local phantoms. The dense benchmark writes a temporary 2 GiB volume. Set TOMO_CHROMIUM to the installed browser path or install Playwright Chromium. See [handoff notes](HANDOFF.md) for the validation scope and open risks.
