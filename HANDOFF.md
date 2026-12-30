## TomoSpace v0.11.1 · Unified particle exchange

Start with 02d-exchange.js for planning and verification, 02e-convert.js for the worker and CLI, 07-relion.js for source projection, 16-exchange.js for export jobs and 16-particle-sets.js for set operations and inspection. Model and Particles use the same writer. Keep automatic source patching separate from standalone conversion, which bakes shifts and writes reduced tables. Read-back verification runs before filesystem writes. Check export.json after a transfer. Set operations stay within one active tomogram.

Validated 92 Node and 48 Python tests, plus browser cases model_io, relion, converter0111, annotation99b, linked, session99 and recovery010. Tested the previous release project and a managed offline upgrade with simulated scheduler commands. Private round trips included byte-preserved full-source STAR patching after native session reopen and independent SciPy comparisons, with no private fixtures committed. No live scheduler, Windows hardware or external reconstruction was tested. Recheck site permissions and real client downloads on deployment. Keep validation inputs outside this repository.

## TomoSpace v0.11.0 · Particle exchange

Start with outputs/modules/02-scientific-io.js and 07-relion.js. Imported records keep sourcePose in centered Angstroms with a column-basis rotation or null. Current voxel controls are authoritative after edits. relGrid carries reviewed reference settings. Source and destination sampling are distinct. TSP2 schema 1 and Model v1/v2 readers remain. Do not change the rendering pipeline for file transport.

Run npm test, Python unittest discovery with the optional STA packages and the Chromium workflows relion, model_io, session99, recovery010 and annotation99b. Point TOMO_BASELINE to a previous HTML with adjacent modules for upgrade checks. Private full-table validation used the session codec, STAR patching, MOD and XYZ with MOTL, both directions through pixel STAR and SciPy passive ZYZ comparison. Keep local validation inputs and derived files out of the repository. Coordinate round trips do not establish external image registration. Confirm landmarks, binning and offset sign on site. No live cluster or external STA execution was part of this release.

## TomoSpace v0.10.0 · Session reliability

The session coordinator lives in Runtime.ProjectState. The read-only Workspace snapshot drives the project UI and task monitor. Volume caches, domain-specific undo histories and scientific calculations stay with their existing owners. Session saves use one queue. The managed server validates TSP2 graphs, compares revisions under a filesystem lock and retains separate automatic and previous snapshots. See docs/ARCHITECTURE.md for boundaries. Existing ordered scripts and the read-only projectBusy adapter remain for compatibility.

Validation included 83 Node tests, 48 Python tests and Chromium workflows recovery010, session99, workflow99e, library, start-desktop and review. Use TOMO_BASELINE with the v0.9.9e HTML and its adjacent modules for cross-version tests. The managed offline upgrade was checked with simulated Slurm, including rollback on an installer mismatch before the launcher fix. Verify real filesystem locking, recovery on a large label set and scheduler behavior at the deployment site. Recovery is best effort, not a substitute for independent backups. No claims of multiuser merge or full historical browser coverage.

## TomoSpace v0.9.9e · Workflow controls

The workflow changes are in 04/05 (filter controls and opacity binding), 06/09 (Start, View, Library, report previews), 10 (Gallery and Compare) and shell styling. No renderer kernels, scientific conversion modules or server algorithms changed. Old section indices and thumbnail aliases are migrated. A prior smart filter that omitted its date array must be saved again. Use the managed --upgrade path after saving a .tsp backup. The installer uses a new per-version runtime with the same wheel manifest and existing site configuration.

Checks passed for 81 Node and 44 Python tests, the 25 checks in tests/workflow99e.cjs, library, start-desktop, tomograms, review, display, properties99d, annotation99b and session99 with TOMO_BASELINE pointing at the previous outputs/TomoSpace.html. Use TOMO_PAGE over local HTTP and TOMO_CHROMIUM for synthetic browser tests. The installer harness accepts the previous offline installer as an optional second argument. Legacy UI scripts are being migrated from hidden controls to the current routes. Do not assume every historical browser script has passed. Verify real HPC source links, date collections and display density after rollout.

## TomoSpace v0.9.9d · Contextual properties

[Chinese guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.9d/guides/TomoSpace-v0.9.9d-zh.md)

- The selected object determines the inspector. Particle sets show diameter in nm and radius in voxels. X spacing is identified for anisotropic grids. A missing calibration leaves voxel editing available. Line width belongs to filaments and membranes. The 3D overview retains its existing 3 px limit.
- Naming is under More. Use Generate Particles for a versioned handoff or Standalone samples for independent filament picks. Empty objects can change type. Existing geometry retains its type.
- Spatial selection matches the reference kind. Cleaning Pro and crop review hide unrelated fields. Invalid filament thresholds stop the action. Segment follows brush shape, slab depth and refinement operation. Thumbnail opacity updates without rereading the mask.
- The project format, model radius storage, renderer, coordinate conversions and server GPU defaults are unchanged. Back up your .tsp before upgrading. Verify the offline installer, then run `bash TomoSpace-v0.9.9d-Offline.run --upgrade` for a managed installation. Check the result on your own cluster.

Checks for v0.9.9d covered the module build, 81 Node tests, 44 Python tests, Chromium with synthetic annotations and v0.9.9c project round trip. See guides/controls-v0.9.9d-zh.md for control coverage. Verify real cluster permissions and physical displays separately. The installer test uses simulated scheduling.

## TomoSpace v0.9.9c · Simplified workspace

[Chinese deployment and workflow guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.9c/guides/TomoSpace-v0.9.9c-zh.md)

- Scale bars use the early transparent style with white lettering and no background panel. Thin outlines remain optional.
- Use Settings for recovery, layout, theme, cache, shortcuts and Web sign-out. The idle Web Online badge is gone. Pending terminal imports, offline warnings and expired sessions still surface.
- Use Tasks to monitor background work. Library groups tags, maintenance and import/export. View uses the same capture settings for S and Rapid QC Space.
- Use one Particle Gallery for review and one instance analysis tool for extracting centers. Full orientation is available in guided picking. Cleaning Pro groups score, mask and filament controls. Selection highlight color editing was removed. Class, Score and review colors remain.
- Local linked masks feed the existing overlay path. The 3D surface remains sampled. No changes to volume rendering kernels, scientific conversions or the project schema.
- Browser recovery upgrades either legacy single-store database. Save a separate .tsp before upgrading. Recovery is browser-local and cannot restore records that were never saved.

For managed Linux x86-64 / Python 3.12 installations, verify the offline bundle and run `bash TomoSpace-v0.9.9c-Offline.run --upgrade`. Save work first. The installer replaces the registered job and keeps the previous installation for rollback. Server GPU allocation remains opt-in. Validate on your cluster before lab-wide deployment.

## TomoSpace v0.9.9b

[Chinese deployment and workflow guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.9b/guides/TomoSpace-v0.9.9b-zh.md)

- Navigate now groups Segment, Model and Particles around a shared Objects tree and task panel. Use Tasks to choose a goal, Focus for fewer controls and Advanced for the existing tools.
- Pick centers or tail/head pairs, preview filament samples in XY and generate a versioned particle set. Check the source before updating a derived set.
- Extract label centers, choose connected components, pick near a surface, orient eligible centers or sample face centroids. Check winding, offsets and ambiguous normals. Surface candidates require review.
- Review one set in Particle Gallery. Expand filters when needed. Cleaning Pro still covers all active unlocked sets in the current tomogram. The quick export panel targets the current set.
- Save all sessions first. Use the offline Linux x86-64 CPython 3.12 bundle and run **bash TomoSpace-v0.9.9b-Offline.run --upgrade**. A managed upgrade replaces the registered Slurm job. CPU remains the default. Rendering and coordinate conversions are unchanged.
- Tested with synthetic data and a local deployment harness. No live HPC or independent reconstruction validation is claimed.

## TomoSpace v0.9.9

[Chinese upgrade and operation guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.9/guides/TomoSpace-v0.9.9-zh.md)

- Model, Particles and Segment now share inclusion rules, object identity, workspace history and versioned handoffs. Original volumes are unchanged.
- Inspect orthogonal and pose-aligned particle galleries, save sets and live filters, compare scores, review across pages and locate picks. Rejected is a review grade. Exclude omits a particle from standard exports.
- Separate ordinary and helical picks in new RELION-5 tables. Guard duplicate source rows. Preserve the source patch workflow.
- Import aligned positive, label-ID or threshold masks. Inspect six-connected instances in slabs, isolate a component or review its centroid. Create surface versions, inspect normals, export local-nm OBJ and trace sections.
- Save work first. Use Linux x86-64 CPython 3.12 and run **bash TomoSpace-v0.9.9-Offline.run --upgrade** for a managed installation. The default Slurm request remains CPU only. Existing 3D rendering paths are unchanged.
- Review experimental mesh edits, winding and derived picks before scientific use. Gallery, mesh and trace tools operate on the active grid. See the guide for budgets. No live-cluster or external reconstruction validation is claimed.

Verification and follow-up

- Build, Node (78) and Python (44) passed. The Chromium workbench, model, model_io, modal-link, segmentation, cleaning, relion and advanced tests passed. Session99 opened an actual synthetic TSP saved using 0856787, verified QC and geometry and reopened a saved selection. Set TOMO_BASELINE to the old HTML beside its modules directory. Serve the test page over HTTP for tests that use TOMO_PAGE.
- The old projects.cjs and review.cjs still depend on a single-file app and retired toolbar selectors. Do not count them as passing. Check the dedicated session, web and CLI tests. Test on representative large labeled masks and real hardware before scaling to lab-wide production.
- The workspace shares record identity and inclusion rules with existing modules. It does not replace all legacy internal stores. Surface editing is bounded and manual. No automatic topology repair, full-volume mesh guarantee or cross-tomogram background pipeline.

## TomoSpace v0.9.8b

[Chinese upgrade and operation guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.8b/guides/TomoSpace-v0.9.8b-zh.md)

- Orbit with the left button in View particles. Click to select, Shift-drag to extend a selection or choose Box select.
- Stream native-grid R8 or Float16 bricks after the preview. Full grids support local orbit, refinement and display reslicing in WebGL2. Load a cropped area for oversized volumes. Use Studio to control resident texture memory and next-volume prefetch.
- Optional WebGPU with pixel validation, dual-texture mask clipping, an orbit recommendation and clean HD path recording. WebGPU is experimental and requires extra memory. WebGL2 remains the default.
- Full indicates spatial sampling. Motion uses fewer depth samples. Normalized display values and 8-bit slice previews are for inspection. Keep Original or server rendering for precision. No hardware frame-rate guarantee.
- Save all sessions before updating. The offline installer targets CPython 3.12 on Linux x86-64. Run `bash TomoSpace-v0.9.8b-Offline.run --upgrade` to reuse managed settings without a Slurm GPU. CUDA remains opt-in with `--gpu --upgrade`.

The synthetic 2 GiB test loaded a 1024 × 1024 × 512 R8 texture and checked native-grid orbit without projection calls. Run TS_CLIENT=1 for this path and TS_MOTION=1 for adaptive fallback in separate server-frames.cjs runs. Node 73 and Python 43 passed. Validate Intel Arc latency, driver allocation limits, HD throughput and optional WebGPU on physical hardware. A software WebGPU test produced a black pixel, so require the per-device readback probe before use. Default rendering uses WebGL2.

## 0.9.8

[Chinese guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.8/guides/TomoSpace-v0.9.8-zh.md)

- Progressive local refinement and interactive request priority reduce the visible pause before native rendering. Optional texture tiers and server-only mode support different clients.
- Studio adds surface lighting, transfer curves, clipping, registered layers, tone sharing, camera bookmarks, keyframes, WebM recording and performance reports.
- Save all sessions before upgrading. Use `bash TomoSpace-v0.9.8-Offline.run --upgrade` for CPU or `bash TomoSpace-v0.9.8-Offline.run --gpu --upgrade` with site CUDA tooling and permission to allocate a GPU. Offline installation requires Linux x86-64 and CPython 3.12.
- Local textures are sampled display data. WebM is real-time capture. Verify on target hardware before relying on frame rates.

Rebuild the native library for project98. Retain the existing site config directory. Node and Python suites passed. Synthetic Chromium checks cover Studio and WebM. Recheck GPU builds, real display latency, memory and orbit quality on site.

## v0.9.7h

Personal Slurm defaults to no GPUs. Opt in with start --gpu, restart --gpu or installer --gpu --upgrade. Keep the legacy settings directory for existing site data. The CUDA build targets Ada and forward-compatible PTX. Motion3D caches two sampled, display-only textures and shares projection scheduling across streamed View and Navigate. CUDA uses native rendering after initial backend detection. Do not use motion samples for measurements.

Verified 73 Node and 39 Python tests with optional STA dependencies. Chromium testing included TS_MOTION=1 tests/server-frames.cjs, navigation, density, workspace-g, advanced, modal-link, visual-overlay and HTTPS smoke. The offline installer passed simulated Slurm submission, CPU/GPU flags and rollback. The synthetic 2 GiB motion check forces software GL to validate camera updates while a refinement is delayed. Do not infer production FPS from it. Validate actual L40, browser hardware acceleration, proxy latency and thin mask boundaries on site. Future work includes multi-user isolation and shared GPU scheduling.

## v0.9.7g

Imported the supplied 0.9.7f client. Session and Gallery removals share history, Library remains project scoped. Mask overrides are project-only for Apply all. The server shader and oblique ABI require a fresh build. Use bash build-ray.sh before testing the checkout. Run tests/workspace-g.cjs, tests/server-frames.cjs with TS_BENCH=1 and tests/install-lab.py with the offline installer in addition to the standard suite. Offline upgrades reuse the existing personal site path for compatibility. Live Slurm, TLS, GPU and dense laboratory volumes still need site validation.

## v0.9.7e · Personal lab deployment

Per-owner HTTPS installers, scoped home and share browsing, Linux annotation picker, project and date sessions, mask overlay and boundary review. Test locally with tests/web-smoke.sh, tests/cleaning.cjs, tests/cli.cjs and tests/test_workspace_e.py. Validated via synthetic inputs and simulated Slurm. Live scheduler, proxy routes, individual certificates and large real masks still need site checks. Keep each account on a separate trusted hostname.

## v0.9.7d · Native HTTPS

Single-owner HTTPS mode for personal Linux jobs with an explicit bind IP, public host validation, password sign-in, a private Unix socket, per-session logout, restricted data roots and a writable project tree. Web mode disables original header writes. Use install-web.sh and the optional Slurm template, then tomospace configure / serve / send. Existing Bridge launchers remain available.

Verified 65 Node and 32 Python tests, 10 browser suites (picking needed a retry after navigation timeout) and the HTTPS installation smoke test including a synthetic sparse 2 GiB volume, cookie revocation and reconnect. Run tests/web-smoke.sh against the built tarball. Check site TLS trust, Slurm scheduling, real storage and frame timing on target hardware. A new job requires sign-in and reopening saved work. This is a single-owner intranet pilot.

## v0.9.7c

Fix cropped HiDPI picking, curve hits and label bounds. Isolate modal camera and selection, draw visible contours, prioritize foreground hits and skip locked deletions. Respect hidden and excluded particles, guard handoff and scale filament offsets per axis. See tests/modal-link.cjs and guides/TomoSpace-v0.9.7c-zh.md. Server stays at 0.9.7. Physical Windows display validation remains pending.

## v0.9.7b · visual branch

The client revision suffix is independent of the frozen v0.9.7 server version. SliceHUD uses CSS coordinates and a DPR-scaled drawing buffer. RawPeek keeps the exact source image and drawing rectangle used before display overlays. The dense path uses strongest coverage where cached glyphs overlap, to limit occlusion. Class visibility still applies during preview. The preview color takes precedence over the base class or score color.

Run the standard regression suite and the two browser checks below with the same TOMO_PAGE and TOMO_CHROMIUM settings. Use TS_REQUIRE_60=1 for a hard performance check. The normal benchmark logs timings and checks population, classes and preview state without a hardware-dependent assertion.

```sh
node -r ./scripts/browser.cjs tests/visual-overlay.cjs
node -r ./scripts/browser.cjs tests/bench-ink.cjs
```

Cloud Chromium, 625 × 676 CSS pixel XY pane, DPR 1, 512 × 384 × 8 synthetic volume, 3,367 directed particles, five classes and live cleaning: one run measured 18.1 ms median overlay, 35.6 ms median render and 19.5 fps over 60 measured frames. This is a single-pane redraw benchmark, not an SSH throughput test. The 60 Hz target is unmet. Recheck on Windows with hardware acceleration at actual display scale and profile base slice drawing separately. Visual tests also cover DPR 2. Do not attribute cloud timing to the workstation.

## v0.9.7

The scientific I/O core is unchanged. Geometry is a DOM-free module and worker. Segment manages linked masks, Model hands off sampled objects and Particles hosts review and exchange. Cleaning Pro uses reversible exclusions. Presets contain no volume identifiers and run no batch operations. Keep historical packages intact and upload new binaries and checksums as Release assets only.

Verification on Linux used 65 Node tests, 32 Python tests (including independent SciPy comparisons), eight Chromium scenarios and an installed server archive with the CLI and TSP resume checks. The mixed-export browser test now chooses the three explicit actions in place of the old binary prompt. The signed EDT kernel also passed an anisotropic 257 × 256 × 256 synthetic check.

Local-only TS_GOLDEN_STAR benchmark: 3,367 records grouped by 58 tomogram names, assumed common 1024 × 1024 × 500 grid, source sampling, 180 Å spacing cutoff, k=8. Geometry.preview took 140.5, 65.8, 84.8, 73.8 and 23.1 ms in one final Chromium run. These timings exclude parsing, transfer, DOM, EDT and debounce. No latency guarantee under contention. The split source was byte-identical to the direct patch. Independent cleaning validation confirmed 3,345 retained, 22 omitted, 7 flips, max 1.018e-12 deg / 0 Å residual. These parameters exercise the code and are not recommended biological thresholds. The real table has no RandomSubset. Subset metadata preservation was checked separately with synthetic data.

Next: verify Windows Bridge, an archived 0.9.6a project, full-size EDT peak RAM and paired reconstructions with real half assignments on the workstation. The cloud runner has only 8 GiB. Install python3-scipy in the server environment for EDT. No local research data included.

## v0.9.6a

Install scripts/sta-requirements.txt to run the independent validation tests. Verified 62 Node, 29 Python, seven browser scenarios, Linux CLI package and full local STAR comparison. Independent validation used the actual 3,367-row Bake output. Dual angles, nonzero crop, leveling and half-map controls used synthetic data. Missing rlnRandomSubset prevents a valid two-half run on the supplied table. Test Windows password/tray forwarding and real RELION 5 paired reconstructions with valid subsets before claiming downstream validation. No new research data in this release.

## v0.9.6

ScientificIO runs in Node and the client. Test patch and conversion separately. The paired fixture is anonymized. Keep full reference directories outside Git. Review the new Windows Bridge on a Windows host before rollout.

## v0.9.5b

Read docs/ARCHITECTURE.md and README.md first. Retired the legacy build and split Model and streaming responsibilities. Keep outputs as source. Package using python3 scripts/package.py.

Synthetic Linux Chromium testing covered CLI, project round trips, annotation and streaming. In one cold-read-advised 2 GiB dense simulation at 355 Mbps download and 15 ms latency, first View took 671 ms from Add and 285 ms from double-click. After buffering, 60-frame runs in View XY and Navigate XY/XZ/YZ averaged about 20 fps. No full file transfer was requested in that scenario. Results vary with contention. Actual Windows SSH, long runs, GPU and real datasets remain unverified. See ROADMAP.md.

## v0.9.5 Handoff (2026-12-25)

- Modular frontend lives under `outputs/TomoSpace.html` and `outputs/modules/00-styles.css`..`12-shell-router.js` (served directly by `TomoSpace.py` / `tomospace`).
- Streaming 3D subvolume endpoint `POST /stream/subvolume` (`remote.py`) backs ortho cutouts (`annThumb`) and local projection dialogs (`fetchSubvolume` in `10-streaming-queue.js`).
- Theme persistence uses `GET/POST /prefs` (`~/.tomospace/prefs.json`) plus `localStorage` and early boot sync in `TomoSpace.html` / `remote.html` / `02-volume-api-welcome.js`.
- Filament workflow adds `Sample all`, helical STAR priors (`_rlnHelicalTubeID`, `_rlnHelicalTrackLengthAngst`, `_rlnAngleTiltPrior`, `_rlnAnglePsiPrior`), and `FILAMENT CLEANING · ROUND-TRIP` in `07-model-segment.js` & `03-runtime.js`.
- Verification: `py_compile` on all Python files, Node `vm.Script` on all JS modules, live HTTP `/prefs` & `/stream/subvolume` tests on synthetic 64³ float32 MRC, and Headless Chrome CDP UI checks (0 console errors). Real HPC 4×RTX 4090 server verified running `0.9.5` with CUDA acceleration (~386 MiB VRAM).

# TomoSpace v0.8.6

Rebuilt from 94a7802. Source-grid server rendering lives in cinema.py and volume_ray.cpp. src/legacy/32-cinema.js drives ordered runs, playback and export. See tests/cinema.cjs and tests/timeline.cjs. Check CUDA compilation and sustained cadence on real workstation data before claiming frame-rate targets. Preserve the previous branch and the native CLI.

# TomoSpace v0.8.2

Server-first workstation review in remote.py and legacy 12, 13, 17, 19, 23, 25 and 26. Run tests/server-frames.cjs through scripts/browser.cjs with TS_DENSE=1 TS_WIFI=1 for a fully written synthetic 2 GiB Linux test with Chromium throttling. 1,312,625 response body bytes through first XY. No proxy or full requests through a depth round trip, profile, projection and Navigate. 47 JS and 23 Python unit checks passed. Validate cold YZ, 3D rotation, Z estimates and first frames on real workstation SSH. Full analysis remains client-side. Keep previous branches and packages.

# TomoSpace v0.8.1

Modules 28 to 31 cover jobs and Rapid QC, linked maps and Compare, particle inspection and workflow tools. See tests/desk.cjs, derived-large.cjs and cli.cjs for synthetic UI, >2 GiB preview and project recovery. JS and Python unit suites passed. Median preload for three sparse 128 MiB inputs on loopback fell from 2828 to 1996 ms over three runs per version. Test real Windows SSH, workstation memory pressure and external grid registration separately. Leveling still requires an open session. Keep source grids and transform files.

# TomoSpace v0.8.0

Gallery version switching lives in src/legacy/27-versions.js. Register new outputs with a stable parent, a verified server reference and forward/inverse voxel-center matrices. Never infer lineage from a file name alone. tests/cli.cjs uses synthetic data for Bridge cwd, Delete/Undo, Leveled, exact oriented STAR comparison, mapped mask and project resume. 47 JS and 22 Python checks passed. Verify real workstation volumes, large masks, external RELION extraction and Windows SSH separately. Grid-specific histories remain in their own versions.

# TomoSpace v0.7.9

Equal positive integer input and target factors declare existing sampling. Prior volumes and changed binning still indicate derived data. Tested tests/resume-server.cjs with TS_PREVIOUS pointing at the v0.7.8 launcher. Synthetic Bin4 restored with enabled Navigate leveling, Apply and picking controls. 47 JS and 22 Python unit checks passed. Confirm on the user's actual workstation and projects separately.

# TomoSpace v0.7.8

Start queues streaming originals serially on import. The session retains browser Files and trims inactive decoded blocks to a configurable target. View and Navigate share jobs. Verified header edits patch the cached copy. Release the original explicitly or end the session to drop it. Do not persist buffers in project files.

Synthetic Chromium tests cover three 24 MiB volumes in Start, A-B-A block identity, header edits, forced local re-decode and Navigate with exactly three full requests. The sparse 11 x 1.25 GiB test disables preloading before import. The empty Start panel needed a layout fix to keep +Tomo accessible on compact screens. JS 47 and Python 22 unit checks passed. Verify sustained browser memory, temporary file capacity and tray reconnect on the Windows workstation connection. No real MRC data tested.

# TomoSpace v0.7.7

Linux sessions use the server project picker. Reopen through Import Project or Project > Open server. Inspect tests/resume-server.cjs for a full server restart, moved sources, View and Model restore, and reuse of one background transfer. TS_OLD can point to the v0.7.6 launcher. Fidelity covers stream navigation restore. Default preloading transfers the active file after 650 ms. The 11-volume slice-only regression explicitly disables this option. 47 JS and 22 Python checks passed. Synthetic Linux Chromium only. Verify Windows tray startup, original project integrity and transfer latency on the target workstation.

# TomoSpace v0.7.6

Linked local extremum projection and XY tracing share native XYZ coordinates. Open Full analysis before modeling remote files. See tests/linked.cjs for native serialization, polarity and sampled RELION axes. View modes, Float32 transport and explicit full loading are covered by tests/fidelity.cjs and stream-large.cjs. Passes on synthetic volumes with Linux Chromium, 47 JS and 22 Python unit tests. The welcome test passed on isolated retry after a path control timing failure. Source archive reproduced the desktop build. Check depth ambiguity on crossing fibers, workstation latency, Windows tray behavior and actual RELION extraction separately. No external deployment.

# TomoSpace v0.7.5

Run tests/stream-large.cjs and tests/cli.cjs with TS_TAR. The streaming regression uses eleven sparse synthetic volumes, blocks the first cover and checks writes, native slices, navigation, leveling and fingerprinting. Synthetic tests passed. Verify physical HDD latency, native Windows tray and RELION extraction on target before relying on lab throughput. Full analysis and binning may still transfer whole inputs. Restart the tray bridge after upgrading.

# TomoSpace v0.7.4

The remote welcome picker uses configured server roots and /stream/browse with foldersOnly. Both CLI install modes passed, along with 47 JS and 20 Python tests, welcome, workspace, workbench and simulated desktop checks. Leveling uses launcher-backed isotropic volumes. Test with tests/test_leveling.py, cli.cjs and workbench.cjs. Picking stores inverse-mapped original points. The dedicated leveling window does not modify regular views. Next, verify RELION extraction and the configured roots on the target workstation. Test with synthetic data only. Native Windows and the lab workstation have not been tested for this release.

# TomoSpace v0.7.3

Rebuild from src. Run tests/cli.cjs with TS_TAR set to the built archive and TS_SYSTEM=1 for the custom-prefix system install, then without TS_SYSTEM for personal mode. Check tests/review.cjs and tomograms.cjs for guides and early summary availability. The Linux installer and synthetic queued imports ran in an isolated prefix. PowerShell parsing and a mock SSH stdout launch passed. Native Windows tray behavior and lab deployment remain unverified. The Model tools retain 0.7.1 functionality, with real STA toolchain verification outstanding.

# TomoSpace v0.7.2

Build the client from src and package with sh build-server.sh. Set TS_TAR to the absolute archive path for tests/cli.cjs and tests/workspace.cjs. Use tests/day1.cjs for slice mode. The workstation command uses a private Linux socket, loopback HTTP and an SSH tunnel. Windows OpenSSH and actual lab network behavior still need native testing. Keep the per-user profile distinct from a shared installation.

# TomoSpace v0.7.1

RELION STA uses src/features/relion.mjs and src/legacy/16-relion.js. Build from src, run npm test, tests/relion.cjs and tests/picking.cjs. Synthetic Chromium, Python and JS tests passed. Compared 4096 frames against the scalar function in RELION ver5.0 src/jaz/math/Euler_angles_relion.h. Check ParticleSet::getPosition and getMatrix3x3 before changing conventions. Verify on a native Windows machine and independent RELION 5 and 3 projects before production use. Grid handling assumes parallel isotropic axes. Export covers picks, not full refinement metadata. See guides/TomoSpace-v0.7.1-zh.md.

# TomoSpace v0.7.0

The 0.6.7 design docs describe the broader roadmap. Implemented shared IDs, editor history routing, label previews, paired picking, particle review, PEET-style exports, curve controls, XY lofts and spatial queries. The live page is built from src. Read outputs/Manual.md and run tests/picking.cjs, structures.cjs, projects.cjs and start-desktop.cjs. Synthetic Chromium and geometry tests cover the new paths. The PEET executable, native Windows and real laboratory data still need independent validation.

Open work includes a persistent out-of-core annotation store, generic surface topology, full skeleton tracing, orthogonal filament inspection and performance tests on large libraries. Current segmentation keeps immutable stroke rasters in projects. Tiling applies to refinement. Prior grids and generated subsets are independent. Never replace original volumes during annotation.

# Design after v0.6.7

Read docs/ANNOTATION.md and docs/PARTICLE-PICKING.md before changing either editor. Design only. Runtime unchanged. Check the PEET reference fixture before claiming export compatibility.

# TomoSpace v0.6.7

Based on windows/v0.6.6. Explicit .tsp imports go to Start. Recent projects still restore the saved page. The desktop Library supports calendar date corrections within a project. Check tests/start-desktop.cjs for a blocked source request under a Chinese browser locale and tests/workbench.cjs for rename and reopen. Build from src with npm run build. Verified with synthetic data, JS and Python tests and Chromium. Native Windows, production storage and large real volumes still need validation.

# TomoSpace v0.6.6

Branch windows/v0.6.6 builds from v0.6.5. Session fields are optional TSP2 additions. Source references are issued by the launcher. Previous volumes are verified on demand. Keep Project/.recovery in backups. Legacy backups remain at their original locations. Test the restore path using start-desktop.cjs, projects.cjs and workbench.cjs. The review test checks actual DOCX image bytes, pinning and shortcuts. Run tests/day1.cjs for browser controls. Native browser windows may intercept Ctrl+T. Validate on real Windows hardware and laboratory data before broad deployment.

# TomoSpace v0.6.5

Branch windows/v0.6.5 extends v0.5.8. Keep the app and packaged manual English. The standalone Chinese guide is in guides, outside runtime packages. Build the single client with npm run build from src and volume-api.js. Run npm test, npm run audit:legacy and python3 -m unittest discover -s tests. Check workspace and browser tests with the fresh server archive. Keep user workspaces, profile files and credentials out of Git.

Updated the slicing client, saved QC retries, SSH launcher and per-source checkpoints. Library 2.0 adds saved queries, favorites, visits, batch progress, visible thumbnail caching, sampled duplicate candidates and guarded batch relinking. Tests cover query persistence, changed source rejection, connection interruption, position restore and viewing after rename. Synthetic results and limitations are in docs/PERFORMANCE.md.

Next verify Windows SSH with an actual disconnect and test dense MRC files on lab storage. Focus on high-percentile scrolling, peak memory, preview quality and reproducible cross-tool coordinates. Use one writer per workspace.
