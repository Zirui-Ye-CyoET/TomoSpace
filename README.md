# TomoSpace v0.11.1

## TomoSpace v0.11.1 · Unified particle exchange

- Model Manager and Particles share a verified STAR writer. Relion5 star and Relion3 star retain available orientations. New tables separate unposed centers. Axes need an explicit roll convention.
- Use + Import for STAR or PEET, review grid matches and handle duplicates. Particle sets and Inspector support editing, comparison and geometry restoration.
- Review read-back errors before writing. Managed exports use Export/jobNNN_format and export.json. Save reusable browser presets without carrying a reference grid into another project.
- Open Particle Converter without a volume, or run tomospace convert. Standalone conversions create new tables with refined centers. Use source patching in a project to preserve source-specific metadata.
- TSP2 compatibility and rendering are unchanged. No private validation data included.

### Session reliability

- Shared workspace status and serialized writes. Edits made during a save remain pending.
- Managed sessions use revision checks, a writer lock, validation, backup and atomic replacement. Use Save As after a conflict.
- Automatic recovery after 8 seconds of inactivity with a 30-second fallback when eligible. Reopening a managed session offers a newer checkpoint. Review before saving.
- The server retains up to five new automatic points and five preceding versions per session name. Legacy backups stay available. Browser-only recovery stays in IndexedDB.
- TSP2 schema 1 remains supported. Fixed empty session loading and duplicate session identity. The renderer is unchanged.

### Workspace controls

- Start applies voxel spacing to the session on Enter. Confirm disk writes and header restoration separately. Turn on Resample only for a new grid. Renaming changes project labels.
- Library clears multi-date and tag logic together. Save and restore date sets in smart filters. Gallery uses one order for selection, View, Rapid QC and Send to Summary. Review progress is independent of decision.
- Choose Linked Mask, Score map or Tomogram + Mask for thumbnail inspection. Overlay requires a matched original grid. Missing maps show an explanation. Highest contrast is a heuristic. XZ cross-section is a preview.
- View and Navigate share filter inputs and estimates. Choose calibrated resolution or cycles per pixel. Apply commits pending edits. Reset clears filtering. The View scale panel is hidden in 3D.
- Summary identifies source dimensions for captures. Automatic scale controls apply to center slices only. TIFF, JPEG and WebP exports keep PNG previews. Legacy TomoSpace RGB TIFF captures have a compatibility reader.

- The selected object determines the inspector. Particle sets show diameter in nm and radius in voxels. X spacing is identified for anisotropic grids. A missing calibration leaves voxel editing available. Line width belongs to filaments and membranes. The 3D overview retains its existing 3 px limit.
- Naming is under More. Use Generate Particles for a versioned handoff or Standalone samples for independent filament picks. Empty objects can change type. Existing geometry retains its type.
- Spatial selection matches the reference kind. Cleaning Pro and crop review hide unrelated fields. Invalid filament thresholds stop the action. Segment follows brush shape, slab depth and refinement operation. Thumbnail opacity updates without rereading the mask.

- Scale bars use the early transparent style with white lettering and no background panel. Thin outlines remain optional.
- Use Settings for recovery, layout, theme, cache, shortcuts and Web sign-out. The idle Web Online badge is gone. Pending terminal imports, offline warnings and expired sessions still surface.
- Use Tasks to monitor background work. Library groups tags, maintenance and import/export. View uses the same capture settings for S and Rapid QC Space.
- Use one Particle Gallery for review and one instance analysis tool for extracting centers. Full orientation is available in guided picking. Cleaning Pro groups score, mask and filament controls. Selection highlight color editing was removed. Class, Score and review colors remain.
- Local linked masks feed the existing overlay path. The 3D surface remains sampled. No changes to volume rendering kernels, scientific conversions or the project schema.
- Browser recovery upgrades either legacy single-store database. Save a separate .tsp before upgrading. Recovery is browser-local and cannot restore records that were never saved.


[Offline Linux installer](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/TomoSpace-v0.11.1-Offline.run) · [Online installer](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/TomoSpace-v0.11.1-Online.run) · [Lab setup](guides/TomoSpace-v0.11.1-zh.md)

Use a trusted, read-only TomoSpace.site beside the installer for password-only personal Slurm setup. Each owner needs a dedicated endpoint and a separate browser hostname. The offline bundle targets Linux x86-64 and CPython 3.12.

[Offline tar wrapper](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/TomoSpace-v0.11.1-Offline-run.tar.gz) contains the same .run file. Verify SHA-256 before installation. Save work before using `bash TomoSpace-v0.11.1-Offline.run --upgrade` to replace a managed job. Supply an OpenMP C++ compiler for the native Slicer and CPU ray backend.

[Annotation control audit (Chinese)](guides/controls-v0.9.9d-zh.md)

## Guided annotation

- Navigate now groups Segment, Model and Particles around a shared Objects tree and task panel. Use Tasks to choose a goal, Focus for fewer controls and Advanced for the existing tools.
- Pick centers or tail/head pairs, preview filament samples in XY and generate a versioned particle set. Check the source before updating a derived set.
- Extract label centers, choose connected components, pick near a surface, orient eligible centers or sample face centroids. Check winding, offsets and ambiguous normals. Surface candidates require review.
- Review one set in Particle Gallery. Expand filters when needed. Cleaning Pro still covers all active unlocked sets in the current tomogram. The quick export panel targets the current set.

## Model, Particles and Segment

In Navigate, choose Particles → Particle Gallery to review the active tomogram. Select cards across pages, use Z/X/C to reject, defer or accept, and save explicit IDs or live filters. Review grades and export inclusion are independent. Use Exclude to omit picks. Hidden and locked sets still count. Versions shows changes to source traces, active sets and archived revisions. Save a project to persist workspace history, surfaces and selection groups.

In Segment, use Labels & instances to import an aligned mask, select a label value or threshold and analyze 6-connected instances over the active crop and Z range. Isolate components, transfer their centroids for manual review or convert a component to a versioned triangle surface. Review physical area, inspect winding and export local-nm OBJ or vertex CSV. Projection is sampled on large meshes. Smoothing and simplification may change topology. Check before using normals.

Select a Model filament and open Filament → Straighten to inspect a nearest-neighbor longitudinal strip and normal sections. PNG contains display values. The companion JSON records voxel coordinates, physical axes and sampling. New workbench tools use local grids. They do not modify the source volume or the existing 3D renderer.

## Interactive 3D

Open **Studio** in Navigate or View 3D. Full R8 streams native-grid display bricks into WebGL2, with a default 768 MiB resident cache target. Once Full appears, orbit and settle locally. Try 1.5 GiB for Float16, separate mask sampling or optional WebGPU with a second copy. Large volumes can load the current crop. During motion the renderer limits depth samples. Adaptive and Server only remain available. Use Original or server frames for raw precision. The HD path option renders a clean video without overlays. In View particles use left drag for orbit, Shift drag to extend a box selection or choose Box select. Check thin structures on original slices. Use Surface for shaded inspection and Clip & focus to isolate a region. Save named cameras with the project. Add two keyframes in the same view to play or record a path. WebM captures the displayed canvas in real time for up to two minutes, including annotations. Recording requires browser MediaRecorder support.

Use Performance to compare orbit responsiveness. Run `tomospace benchmark --size 256 --frames 5` in an allocation to profile synthetic backend frames separately from network and browser time. Reports go under Benchmark. Only add `--gpu` inside a GPU allocation.


The default personal Slurm job requests **no GPU**. View and Navigate cache up to two display grids when memory permits. Software browsers use server previews. Motion is approximate. Check fine detail on the settled image or orthoslices.

For a GPU job, load the site CUDA toolkit first. Use `tomospace start --gpu` for a stopped service or save work and use `tomospace restart --gpu` for a running job. One GPU stays allocated for the job lifetime. Check View for CUDA, CPU or NumPy. Use `tomospace restart` to return to the default. The managed installer supports `--gpu --upgrade` in one step. Use `TS_MOTION=1 node -r ./scripts/browser.cjs tests/server-frames.cjs` to test delayed refinement and local orbit on synthetic data.

## Native HTTPS for Linux

[Chinese deployment guide](guides/TomoSpace-v0.11.1-zh.md) · [Release downloads](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/tag/v0.11.1)

For a personal Linux job behind an authorized private TCP proxy, extract the server archive and run `bash install-web.sh` as yourself. Use Python 3.10+ with NumPy, SciPy and current aiohttp. Set TOMOSPACE_PYTHON to the interpreter path before installation. Configure with `~/.local/bin/tomospace configure --help`, then run `~/.local/bin/tomospace serve` on your allocated node or submit tomospace-web.sbatch. Use a trusted certificate for the browser host. Self-signed certificates are for verified testing only. Use a dedicated hostname, a restricted network and one owner per service. Save before job expiry. Web mode disables source header writes. Use `tomospace send *.mrc` to queue files for acceptance in the current browser project.

Hold **H** in Navigate or Slicer for the current slice without overlays. Release to restore the previous display. **Ctrl+T** remains independent. [Chinese overlay guide](guides/TomoSpace-v0.9.7b-zh.md).

TomoSpace is a cryo-electron tomography workstation viewer for project management, multi-volume QC and 3D annotation. A Linux process serves data over a private SSH Bridge to the local Windows browser. The same modular client also runs with the desktop launcher.

## Workstation installation with SSH Bridge

- [Workstation ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/TomoSpace-v0.11.1-Workstation.zip) includes the Windows Bridge, server archive, quick start and Chinese upgrade guide.
- [Linux server only](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/TomoSpace-v0.11.1-Server.tar.gz) and [SHA-256 checksums](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.11.1/SHA256SUMS-v0.11.1.txt)
- [Installation steps](QUICKSTART.txt) · [Chinese guide](guides/TomoSpace-v0.11.1-zh.md) · [Field guide](outputs/Manual.md)

Use a fresh directory on Ubuntu. Stop the old Windows Bridge after saving your project.

```sh
sudo apt-get install python3-numpy python3-scipy g++ ffmpeg
tar -xzf TomoSpace-v0.11.1-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

Run TomoSpace-Bridge.cmd on Windows. In a regular SSH terminal, run `tomospace &` to create or import a project, `tomospace one.mrc` for View, or `tomospace *.mrc` for multiple volumes. Keep the Bridge connected and the session URL private. The shared install uses system Python. Check `type -a tomospace` if an older user command takes precedence.

## Cleaning Pro

In Navigate, calibrate masks in Segment, sample in Model and use **Generate Particles →**. In Particles, inspect class and score overlays, preview spatial duplicates, orientation consensus, mask distances and score filters. Apply exclusions and flips separately. Save the project to retain exclusions. Recipes store settings only. Re-select a mask after loading a recipe.

Server mask distance requires SciPy. The signed EDT uses opposite-class voxel centers (negative inside) and can require tens of GiB of temporary RAM. Preview on the current tomogram only. Split Export keeps each patched source and its manifest separate from new picks.

```sh
python scripts/verify_sta.py original.star source_1_patched.star --mode cleaning --manifest source_1_manifest.json
```

## Independent STA checks

The optional [SciPy verifier](scripts/verify_sta.py) compares RELION 5 poses and physical centers by particle identity. It supports existing half maps or two runs of relion_tomo_reconstruct_particle from the RELION project root. Both map modes require matched rlnRandomSubset values including both halves. It never assigns half sets. Use an isolated Python environment.

```sh
python -m pip install -r scripts/sta-requirements.txt
python scripts/verify_sta.py particles.star patched.star
python scripts/verify_sta.py --help
```

New RELION 5 tables carry file-local IDs and bin-1 sampling. Confirming a crop cannot bypass the 0.5% spacing check. The export dialog warns before reducing imported metadata or dropping source rows. For Windows SSH diagnostics, run `TomoSpace-Bridge.cmd -Foreground`.

## Particle exchange in 0.9.7

In Navigate → Particles → Particle exchange, import a STAR, verify grid mapping and append matched rows. Use **Patch source STAR** and preview the excluded row count before writing. Keep the input file. Unselected rows are excluded. A new table has fewer columns.

- Display uses refined centers. Preserve keeps raw extraction coordinates. Bake combines the Origin correction into coordinates.
- Export RELION 3 by tomogram or a PEET +Z bundle. IMOD points now match XYZ by default. Select legacy XY +0.5 for older shifted inputs.
- Fix flipped preserves the pose decomposition. Mask spacing can be overridden in a project without writing the mask.
- Run `node --test tests/unit/scientific-io.test.mjs` for the anonymized 78-row reference. Optional TS_GOLDEN_DIR points to a local paired reference directory.

## Workstation features

- View and Navigate use bounded batches of ordered, source-grid slices. The default target is 20 fps. Adaptive transports 8-bit display values. Original in View requests float data. During playback, new side scans wait and Navigate redraws the active plane. Frame timing is visible in the playback tooltip.
- Model provides trace inspection, membrane measurements and interpolation. Send picks to Particles for review. Segment adds six-connected island cleanup in a crop.
- The client, decoder worker, tests and packages use the same live sources. [Architecture](docs/ARCHITECTURE.md) · [Changes](CHANGELOG.md) · [Next milestones](ROADMAP.md)

Spatial registration still needs visual inspection. Check source data and calibrations before editing. Preserve project backups and all leveled transform files. Review the Origin and IMOD conventions below before exchanging annotations.

## Developer checks

Use Node.js 22.12+ and Python 3.9+ with NumPy. Run commands at the repository root on Linux. Use Chromium, FFmpeg, ffprobe and unzip for the end-to-end checks.

```sh
npm ci
python3 scripts/demo.py
npm run build
npm test
# Optional local benchmark, without committing source data
# TS_GOLDEN_STAR=/private/particles.star node -r ./scripts/browser.cjs tests/cleaning-benchmark.cjs
python3 -m unittest discover -s tests
export TOMO_CHROMIUM=/usr/bin/chromium
npm run e2e
sh build-server.sh && bash tests/web-smoke.sh
TS_DENSE=1 TS_WIFI=1 node -r ./scripts/browser.cjs tests/cinema.cjs
python3 scripts/package.py
TS_SYSTEM=1 TS_TAR="$PWD/packages/TomoSpace-v0.11.1-Server.tar.gz" node -r ./scripts/browser.cjs tests/cli.cjs
(cd packages && sha256sum -c SHA256SUMS-v0.11.1.txt)
```

The demo generator creates synthetic local phantoms. The dense benchmark writes a temporary 2 GiB volume. Set TOMO_CHROMIUM to the installed browser path or install Playwright Chromium. See [handoff notes](HANDOFF.md) for the validation scope and open risks.

### Standalone conversion

Managed offline installs include Node.js. For manual installs use Node.js 22+ for the optional CLI. Verify input binning and reference names, then remove --dry-run to write a new job.

```sh
tomospace convert particles.star --tomograms tomograms.star --bin 4 --to peet --output ./PEET --dry-run
```
