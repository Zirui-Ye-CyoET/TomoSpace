## TomoSpace v0.11.1 · Unified particle exchange

- Model Manager and Particles share a verified STAR writer. Relion5 star and Relion3 star retain available orientations. New tables separate unposed centers. Axes need an explicit roll convention.
- Use + Import for STAR or PEET, review grid matches and handle duplicates. Particle sets and Inspector support editing, comparison and geometry restoration.
- Review read-back errors before writing. Managed exports use Export/jobNNN_format and export.json. Save reusable browser presets without carrying a reference grid into another project.
- Open Particle Converter without a volume, or run tomospace convert. Standalone conversions create new tables with refined centers. Use source patching in a project to preserve source-specific metadata.
- TSP2 compatibility and rendering are unchanged. No private validation data included.

Save your session before upgrading. Verify the installer against SHA256SUMS-v0.11.1.txt and run `bash TomoSpace-v0.11.1-Offline.run --upgrade` for a managed Linux installation. No GPU requested by default. See the attached Chinese guide for grid, origin and pose conventions.

## TomoSpace v0.11.0 · Particle exchange

- Use Particles → Export for positions and orientations. Relion5 star and Relion3 star are named in full. Model Manager quick STAR buttons remain coordinates-only.
- Native imports retain physical reference centers, orientation validity and column-basis rotations alongside editable controls. Source STAR patching retains untouched metadata. New tables and PEET bundles can omit source-specific fields or renumber identities.
- Fix combined rotations and pixel shifts when changing grids. Review conflicting display sampling and out-of-grid particles before import. Confirm crop mappings explicitly.
- PEET accepts MOD or three-column XYZ, .point and .pts files with optional MOTL. Choose PEET bin separately. Unknown poses export as separate points. Default bundle positions include offsets.
- Existing TSP2 projects remain supported. No renderer changes. No private validation files attached.

Save your session before upgrading. Verify the installer against SHA256SUMS-v0.11.0.txt and run `bash TomoSpace-v0.11.0-Offline.run --upgrade` for a managed Linux installation. No GPU requested by default. See the attached Chinese guide for grid and offset conventions.

## TomoSpace v0.10.0 · Session reliability

- Shared workspace status and serialized writes. Edits made during a save remain pending.
- Managed sessions use revision checks, a writer lock, validation, backup and atomic replacement. Use Save As after a conflict.
- Automatic recovery after 8 seconds of inactivity with a 30-second fallback when eligible. Reopening a managed session offers a newer checkpoint. Review before saving.
- The server retains up to five new automatic points and five preceding versions per session name. Legacy backups stay available. Browser-only recovery stays in IndexedDB.
- TSP2 schema 1 remains supported. Fixed empty session loading and duplicate session identity. Rendering and scientific algorithms are unchanged.

[Chinese guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.10.0/guides/TomoSpace-v0.10.0-zh.md)

Save and back up your project before upgrading. Verify the installer against SHA256SUMS. For an existing managed installation run `bash TomoSpace-v0.10.0-Offline.run --upgrade`. Server GPU allocation remains opt-in. Multi-window protection is for managed project files, not collaborative merging. Do not edit one workspace concurrently with older clients.

## v0.9.9e · Workflow controls

- Start applies voxel spacing to the session on Enter. Confirm disk writes and header restoration separately. Turn on Resample only for a new grid. Renaming changes project labels.
- Library clears multi-date and tag logic together. Save and restore date sets in smart filters. Gallery uses one order for selection, View, Rapid QC and Send to Summary. Review progress is independent of decision.
- Choose Linked Mask, Score map or Tomogram + Mask for thumbnail inspection. Overlay requires a matched original grid. Missing maps show an explanation. Highest contrast is a heuristic. XZ cross-section is a preview.
- View and Navigate share filter inputs and estimates. Choose calibrated resolution or cycles per pixel. Apply commits pending edits. Reset clears filtering. The View scale panel is hidden in 3D.
- Summary identifies source dimensions for captures. Automatic scale controls apply to center slices only. TIFF, JPEG and WebP exports keep PNG previews. Legacy TomoSpace RGB TIFF captures have a compatibility reader.

## TomoSpace v0.9.9d · Contextual properties

[Chinese guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.9d/guides/TomoSpace-v0.9.9d-zh.md)

- The selected object determines the inspector. Particle sets show diameter in nm and radius in voxels. X spacing is identified for anisotropic grids. A missing calibration leaves voxel editing available. Line width belongs to filaments and membranes. The 3D overview retains its existing 3 px limit.
- Naming is under More. Use Generate Particles for a versioned handoff or Standalone samples for independent filament picks. Empty objects can change type. Existing geometry retains its type.
- Spatial selection matches the reference kind. Cleaning Pro and crop review hide unrelated fields. Invalid filament thresholds stop the action. Segment follows brush shape, slab depth and refinement operation. Thumbnail opacity updates without rereading the mask.
- The project format, model radius storage, renderer, coordinate conversions and server GPU defaults are unchanged. Back up your .tsp before upgrading. Verify the offline installer, then run `bash TomoSpace-v0.9.9d-Offline.run --upgrade` for a managed installation. Check the result on your own cluster.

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

## TomoSpace v0.9.8b

[Chinese upgrade and operation guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.8b/guides/TomoSpace-v0.9.8b-zh.md)

- Orbit with the left button in View particles. Click to select, Shift-drag to extend a selection or choose Box select.
- Stream native-grid R8 or Float16 bricks after the preview. Full grids support local orbit, refinement and display reslicing in WebGL2. Load a cropped area for oversized volumes. Use Studio to control resident texture memory and next-volume prefetch.
- Optional WebGPU with pixel validation, dual-texture mask clipping, an orbit recommendation and clean HD path recording. WebGPU is experimental and requires extra memory. WebGL2 remains the default.
- Full indicates spatial sampling. Motion uses fewer depth samples. Normalized display values and 8-bit slice previews are for inspection. Keep Original or server rendering for precision. No hardware frame-rate guarantee.
- Save all sessions before updating. The offline installer targets CPython 3.12 on Linux x86-64. Run `bash TomoSpace-v0.9.8b-Offline.run --upgrade` to reuse managed settings without a Slurm GPU. CUDA remains opt-in with `--gpu --upgrade`.

## 0.9.8

[Chinese guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.8/guides/TomoSpace-v0.9.8-zh.md)

- Progressive local refinement and interactive request priority reduce the visible pause before native rendering. Optional texture tiers and server-only mode support different clients.
- Studio adds surface lighting, transfer curves, clipping, registered layers, tone sharing, camera bookmarks, keyframes, WebM recording and performance reports.
- Save all sessions before upgrading. Use `bash TomoSpace-v0.9.8-Offline.run --upgrade` for CPU or `bash TomoSpace-v0.9.8-Offline.run --gpu --upgrade` with site CUDA tooling and permission to allocate a GPU. Offline installation requires Linux x86-64 and CPython 3.12.
- Local textures are sampled display data. WebM is real-time capture. Verify on target hardware before relying on frame rates.

## 0.9.7h

**[Chinese installation guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.7h/guides/TomoSpace-v0.9.7h-zh.md)** · Save all sessions before upgrading. This release keeps the personal Slurm workflow and previous project formats.

- Default jobs request no GPU. View and Navigate can rotate locally with a bounded, sampled WebGL2 display texture. Native server rendering refines the final pose. Check thin features against the native grid.
- Motion and refinement requests use separate lanes with stale-frame protection. Software-only browsers fall back to server previews.
- Opt in to one Slurm GPU with `tomospace start --gpu` or `tomospace restart --gpu`. Load the site's CUDA Toolkit before installation. Confirm CUDA in View after the first frame. A CPU fallback does not release the Slurm GPU allocation.
- The offline installer targets Linux x86-64 and CPython 3.12. Download **Offline.run** directly or extract **Offline-run.tar.gz**, and verify the installer against SHA256SUMS. For a managed site use `bash TomoSpace-v0.9.7h-Offline.run --upgrade`. Insert `--gpu` before `--upgrade` for a GPU job.

Tested with synthetic data, Chromium and simulated scheduling. Actual cluster GPU performance and browser frame rate require on-site verification.

## v0.9.7g

- Separate session removal and Library deletion, add cross-page undo/redo and preserve staging. Fix tag suggestions.
- Manage volume links and batch-calibrate compatible masks using each original grid.
- Stream oblique frames while dragging, cache repeated slices and distinguish motion previews from settled projections. Honor remote slab projection modes.
- Stage independent installation directories, reuse managed settings and restore previous launcher on failed submission. Provide both .run and wrapped offline formats.

## v0.9.7f

- Fix Gallery card vertical row overlap, switch card plates to 1:1 aspect ratio, and preserve distinguishing filename suffixes with middle-ellipsis formatting.
- Optimize View 3D volume loading and orbit responsiveness with fast interactive preview, single in-flight coalescing, and automatic high-resolution settle.
- Remove hardcoded QC tag placeholder examples, disable browser autofill on `#rvTags`, and add a session-scoped clickable tag candidate popover.
- Optimize Slicer (X/Y/Z/P) rotation and offset responsiveness with interactive `display8` downsampling and automatic high-resolution settle on release.
- Auto-reset pan and zoom to Fit (`1×`) across Slicer, XY, XZ, YZ, and 3D views whenever switching tomograms in View.
- Reduce tomogram-switching stutter by aborting stale stream/oblique requests and deferring secondary profile/slab work past first paint.
- Register tomograms to Library only when sent from Start to Gallery (via top menu or bottom-right button), and synchronize deletions across Start, Gallery, and Library.
- Move the `Web · Online` status badge to the bottom-left corner so it never covers bottom-right buttons.

## v0.9.7e

- Add online and offline Slurm installers, personal service controls, 8-character minimum and read-only shared data access.
- Browse scientific files on Linux and organize sessions by project and date.
- Preview linked masks in orthogonal planes and sampled 3D. Review boundary particles and reversibly exclude outside particles.

## v0.9.7d · Native HTTPS

Single-owner HTTPS mode for personal Linux jobs with an explicit bind IP, public host validation, password sign-in, a private Unix socket, per-session logout, restricted data roots and a writable project tree. Web mode disables original header writes. Use install-web.sh and the optional Slurm template, then tomospace configure / serve / send. Existing Bridge launchers remain available.

## v0.9.7c

Fix cropped HiDPI picking, curve hits and label bounds. Isolate modal camera and selection, draw visible contours, prioritize foreground hits and skip locked deletions. Respect hidden and excluded particles, guard handoff and scale filament offsets per axis. See tests/modal-link.cjs and guides/TomoSpace-v0.9.7c-zh.md. Server stays at 0.9.7. Physical Windows display validation remains pending.

# Changelog

## v0.9.7b · visual branch

- Draw HiDPI guides in a separate layer with a 12 CSS pixel opening. Use muted axis colors and compact screen badges.
- Add shaded outlines, depth fade, four selection arcs, external pose tips and a Cleaning Pro key. Cache ring sprites and batch small glyphs.
- Hold H to reveal the tone-mapped plane without marks, mask tints or guides. Text entry is unaffected. Releasing the key or losing focus restores the live display.
- The 60 fps target remains open. No changes to the server, scientific transforms or file formats.

## TomoSpace v0.9.7

- Review class and score overlays, send sampled Model objects to Particles and calibrate masks in Segment.
- Preview duplicate removal, neighborhood orientation, signed mask ranges and score filters on the current tomogram. Apply exclusions and flips separately, save presets and export metrics and history.
- Split imported STAR patches from new picks. Audit each source with verify_sta.py in cleaning mode and its corresponding manifest.

Download the Workstation ZIP for Windows Bridge + Ubuntu server + Chinese guide, or the Server tarball alone. Save projects and stop the previous Bridge before upgrading. Use the operating system package python3-scipy for the mask distance service. Full-size distance fields need substantial temporary RAM.

Validation covers local Chromium, Linux, SciPy and table-level round trips. A Windows workstation session, full 1024 × 1024 × 500 mask and paired RELION reconstructions remain to be verified on site. No user datasets are included.

## v0.9.6a

- Annotate new RELION 5 tables with version, particle identity and tilt-series sampling. Separate crop confirmation from calibration checks. Confirm reduced and subset exports.
- Add SciPy rotation and physical-center checks, paired reconstruction and unmasked half-map FSC and CC. Verify dual angles, crop offsets and leveled source recovery.
- Preserve native OpenSSH stderr for foreground diagnostics.

## v0.9.6

- Preserve STAR tokens and separate origins on patch. Repair polarity in the local frame.
- Exchange PEET MOTL, MOD and XYZ, export split RELION 3 and test paired reference files.
- Restore guarded mask calibration and explain SSH forwarding denials.

## v0.9.5b

- Unified the live modular client, worker decoder, version checks and packaging. Removed the stale parallel source tree.
- Added bounded, ordered playback with queued slice protection, deferred side scans, performance counters and shared display data.
- Added reversible particle review, sparse map sampling, filament inspection, membrane loft measurements and label cleanup.
- Fixed small-volume decoding, leveled Gallery navigation and stale deletion history. Particle interchange conventions remain unchanged.

## v0.9.5 (2026-12-25)

### Highlights
- **Filament Picking & Smooth Spline Resampling (`Model · Filament`)**:
  - Added `Sample all` (`#annSampleAll`) alongside `Sample active` (`#annSample`) to resample every filament in the active Filament object into a single Particle object at physical spacing `Interval (nm)`.
  - Automatically assigns per-filament `tubeId` (`1..N`), cumulative `trackLength` (Å), and `tail → head` polarity vectors; auto-enables `Show direction` and `Use filament tangent as +Z` for immediate 2D/3D polarity arrows.
- **RELION-5 Helical STAR I/O & Round-Trip Cleaning (`RELION · STA`)**:
  - `Runtime.relWrite` automatically emits `_rlnHelicalTubeID`, `_rlnHelicalTrackLengthAngst`, `_rlnAngleTiltPrior`, and `_rlnAnglePsiPrior` for filament-derived particles; `Runtime.relRead` / `relGrid.decode` preserve them on import.
  - Added `FILAMENT CLEANING · ROUND-TRIP` (`#filCleanPanel`) with `Max spacing (nm)`, `Max angle (°)`, `Min tube size`, and 4 actions: `Analyze poses`, `Fix flipped` (with `Ctrl+Z` undo), `Mark QC`, and `Delete bad`.
- **Streaming Subvolume & UI Fixes**:
  1. Navigate bottom-left footer (`#modeBadge`) displays the active Leveled variant filename instead of always showing the original tomogram name.
  2. Gallery `versionPicker` and `restoreGrid` preserve `lane` so switching versions on a `Finished` item does not bounce it back to Import.
  3. Fixed `annThumb()` XZ/YZ flat-gray + 1px band bug in Server streaming mode via `POST /stream/subvolume` (`Stream.read_subvolume`) and shared `window.fetchSubvolume` LRU+dedup cache.
  4. Fixed `Particle · local axis` / `Filament · local projection` (`01 · 3D center` & `02 · XY direction`) sparse-stripe gray bug in Server streaming mode.
  5. Fixed Start `#startLanes` layout collision when returning from Model (`.modDemo`) or Slicer (`.slicing`) by changing `<section class="startLane">` to `<div class="startLane">` and scoping `.modDemo`/`.slicing` selectors to `main > section`.
  6. Persisted last-selected UI theme across restarts (`localStorage` + `~/.tomospace/prefs.json` via `GET/POST /prefs`) and synced the Welcome screen palette on boot.

## v0.8.7 (2026-12-23)

- **Native 3D renderer & VRAM management (`volume_ray.cpp`, `cinema.py`)**: Added native-precision (`int8`/`uint8`/`int16`/`uint16`/`float32`) ray-casting templates to eliminate 2–4x float32 memory/VRAM expansion, reused CUDA output buffers across frames, exported `release()` with automatic idle GPU/host memory reclamation, and replaced hardcoded OpenMP `num_threads(8)` with cgroup/affinity-aware adaptive threading.
- **Streaming concurrency & cache (`remote.py`, `TomoSpace.py`, `volume-api.js`)**: Upgraded `Stripe` to a multi-segment LRU block cache, added a thread-safe `MemmapPool` with `stat`-verified identity checks, decoupled interactive `YZ` slices from heavy `projection`/`profile`/`proxy` jobs, raised configurable read slots and `ReadQueue` foreground concurrency to 4, enabled HTTP/1.1 Keep-Alive with chunked `/stream/frames`, and added in-memory HTML caching with gzip compression.
- **C++/OpenMP trilinear resampling (`volume_ray.cpp`, `leveling.py`)**: Added `sample_plane` C++/OpenMP fast path (with automatic NumPy fallback) for `leveling.py` and oblique slicing, plus double-buffered async disk writes and optional native-dtype preservation (`preserveDtype`) in `leveling.generate()`.

# Release history

## v0.8.6

- Middle-click XY, XZ or YZ in View or Navigate Stream to play and pause. Drag vertically for speed and direction. Escape pauses. Playback queues source-sized frames over the existing authenticated Bridge and waits when a frame is late. The 20 fps default is a target.
- Movie supports full, slab and inclusive custom ranges, loop, ping-pong, once and reverse export. The workstation writes grayscale MP4, FFV1 MKV or a PNG ZIP to Movie/. MP4 and MKV require FFmpeg. Overlays, filters and 2D screen crops are excluded.
- Streamed 3D samples the source grid. Install with g++ for the CPU backend or nvcc for optional CUDA. Select Volume, Maximum or Minimum. 3D export rotates about physical Y. Renderer availability and memory determine speed. Check the Image Quality label. NumPy fallback is slower.

## v0.8.2

- Linux workstations now open supported MRC files of 16 MiB or larger on demand. Leave **Download originals** off. Start reads headers and thumbnails. View requests the current plane immediately and Navigate draws XY before XZ and YZ. Hot slices are reused.
- The server computes the Z profile and renders a bounded 3D preview on demand. Z slab now shows a central XZ section. The browser still handles display adjustments, guides and interaction. Original requests a float section. Avoid Full analysis for routine inspection.
- Full analysis, restoring active editing sessions, binning and some exports may still transfer the volume. Smaller inputs retain the local path. Previous automatic download settings are ignored on project import.

## v0.8.1

- **Rapid QC** in View highlights the active rating. Use Tab or Shift+Tab, Z/X/C for low to high, 1/2 for previous and next, Space for Snapshot, B for Bookmark and Ctrl+Z for rating undo. Save tone presets and recall snapshot settings.
- **Start and Library** add import warnings, spreadsheet editing, tag exclusions and depth filters. Gallery adds batch ratings, custom covers and Alt+wheel depth. Return to the last Navigate workspace from the top bar. Bookmark locations under ROI/Measure.
- **Score / Mask and Compare** link maps by suggested or manual matches. Check ambiguous names before saving with the launcher. Compare up to four sources with synchronized slice, zoom and contrast. External grids can use relative positions. Verify registration independently before drawing spatial conclusions.
- **View particles** in full analysis pairs a switchable density view with a 3D overview. Ctrl+Left/Right cycles planes. Drag a box, add with Shift or Ctrl, delete selected records with Delete and undo with Ctrl+Z. Axis-only picks have an arbitrary reference roll.
- **Jobs** opens on hover and pins on click. Gallery reserves Ready for decoded data. Preload overlaps transfer and decoding. Keep the session open for background leveling and save after completion. Full analysis supports up to 8 GiB of voxel data, 2^32 voxels, 16 MP per plane and 16384 per axis, subject to available memory.

## v0.8.0

- **Gallery** groups registered leveled and binned files with Original. Choose a version on the thumbnail, then double-click for View or click Navigate. Save the project to remember the version. Keep the MRC and its transform together.
- **Original coordinates** are used for derived particle exports through RELION · STA. QC, bookmarks and Model follow the volume. Returning to Original adds projected copies of derived regions, measurements and active segmentation layers. Rotated boxes use enclosing bounds, rectangle measurements use the diagonal and masks use nearest-neighbor sampling. Keep the source version for exact edits and history.
- **Linux** creates TomoSpace/ in the calling directory on launch. Use a writable personal directory. An explicit workspace overrides this default. Installation and connecting the Bridge do not create a visible project folder.
- **Start** supports Delete on selected rows and immediate Undo. Files stay on disk. Save important unsaved work before removing rows.

## v0.7.9

- Allow Lamella Leveling after declaring input binning without resampling, including saved projects. Keep the original-grid check for resampled copies.
- Label unchanged sampling in Start and show leveling errors at the top of the panel.

## v0.7.8

- Queue streaming originals from Start, keeping queued work alive across view changes and subsequent imports.
- Share original files and decoded volumes between View and Navigate. Retain local copies after decoded cache eviction and refresh their metadata after verified header edits.
- Show per-row progress, preload controls and a configurable decoded cache budget. Preserve the slice-only path and the previous project panel layout.

## v0.7.7

- Browse Linux projects and recovery files from the welcome screen, Project menu and Library. Relink moved MRCs on the server and reuse verified Linux file identities across launches.
- Resume the saved workspace and view. Add project save to streamed navigation.
- Preload a single active volume by default, decode in a worker and share the result with Navigate. Preview and the preload switch allow slice-only review.

## v0.7.6

- Link a rotatable local density projection to XY for filament tracing and symmetric particle axes. Allow RELION export to initialize +Z from sampled tangents.
- Add Preview, Adaptive and Original, Float32 streamed sections, source density histograms, bounded directional prefetch and a single explicit full-volume slot.

## v0.7.5

- Stream large workstation inputs via header reads, bounded center covers and on-demand review proxies. Refine visible planes and slicers on the server.
- Decouple header writes for large files, hash sources on the server, and check CLI / bridge versions. Keep Full analysis explicit in streamed navigation.

## v0.7.4

- Add rigid lamella leveling, two-plane line input, robust estimates, virtual particle picking, project restoration and separate float32 MRC plus XYZ transform output.
- Clear stale file lists before reconnecting to server folders.

- Replace the remote welcome subfolder menu with a folder browser for New Project and Import Project. Filter folders, navigate via breadcrumbs and confirm the displayed server path. Cancel or Escape keeps the previous value.

## v0.7.3

- Open project selection for a bare workstation command. Keep file launches direct.
- Add recursive folder selection and append new preview batches while work is pending.
- Use matching cyan View and Navigate guides without circular position markers.
- Add shared system installation, tray controls and a key-only background SSH option.

## v0.7.2

- Add personal Linux CLI installation and a per-user SSH bridge to the Windows browser.
- Open the shared desktop Start or Navigate directly and show transfer progress.
- Keep slice mode available with --slices. Load the first full volume on batch launch.

## v0.7.1

- Add RELION 5 and 3 STAR pose exchange, batch review filtering and project matching.
- Add three-point picking, local reslicing, batch roll and grid checks.
- Use the unrounded half-size for centered STAR coordinates on odd grids.

## v0.7.0

- Add named particle endpoints, persistent IDs, flip, review and directed export bundles.
- Add segment previews, particle conversion, trace sampling, mesh export and spatial selections.
- Restore old single-point models and maintain model coordinates across mean binning.

## v0.6.7

- Confirm a .tsp with Done and see saved Start rows and binning during source verification.
- Rename projects and correct acquisition date folders in the desktop Library. Update managed documents, saved filters and active references.
- Display YYYY-MM-DD consistently across browser locales.

## v0.6.6

Mix centered slices with individual snapshots in reports. Preserve Start, MDOC, binning, preview and report state across TSP2 reloads. Use an isolated recovery folder. Add View slicer pinning, click position markers, Ctrl+T and independent panel shortcuts.

## v0.6.5 · Library 2.0

Saved filters, favorites, recent visits, batch progress, lazy thumbnail cache, sampled duplicate detection and verified batch path changes. Added a standalone Chinese user guide.

## v0.6.0 milestone · included in v0.6.5

Adaptive prefetch and motion quality, latency reports, bounded read retries, per-volume position restore, queued QC and Windows SSH reconnection.

## v0.5.8

- Move the navigation guide switch into the XY toolbar. Keep the review dock independent.
- Use English for the shipped interface, messages, launch instructions and field guide. Add a text regression check. Preserve user-entered names and tags.
- Handle canceled volume reads without trying to write an error response to a disconnected browser.

## Included since the v0.3.0 Windows branch

- Add personal workspaces, streaming previews, local analysis and Linux setup.
- Add Library folders, reference links, date and tag filters, calibration backups and QC persistence.
- Connect New Project to Start, Gallery selection to View, and individual cards to Navigate. Add histogram controls, Focus scoring, project rename and save receipts.

## v0.2.6 · Linux HPC preview · 2026-12-17

Added opt-in headless service, remote file picker, node-side project hashing, SSH session helper, SLURM launch and self-test. Browser rendering and Windows entry point unchanged.

## v0.2.6 · 2026-12-17

Imports go through Gallery. Batch setup overlaps preview loading. Each ready card supports View and direct Navigate. Use G for Gallery and F for Focus. View Slicer pans unless Rotate is active. Added thickness ratings, right-click measurement cancellation, Delete on focused folders and Enter on pending transfers. Run tests/tomograms.cjs, tests/review.cjs, tests/regions.cjs, tests/measurements.cjs and tests/contours.cjs with Node.

## v0.2.5 · 2026-12-17

View has a bookmark and review column, color-coded QC choices and Done with auto-advance. Double-click the locked review to edit. Adjustable XZ contrast and draggable 3D boundaries share the review slab. Save the .tsp to retain completion.

## v0.2.4 · 2026-12-17

View now shares the Navigate volume shader on cached previews. Added X/Y/Z/P sliders, zoom, an interactive XZ slab preview, a standalone Quality panel and independent grade and completeness indicators. Run node tests/review.cjs and node tests/tomograms.cjs.

## v0.2.3 · 2026-12-17

- Added cross-slice two- and three-point alignment to both slicers and opened View on an oblique plane by default.
- Added review fields, raw Z profile estimates, manual Z boundaries, bookmarks, project persistence and QC JSON.
- Added calibrated, annotated View PNGs with embedded metadata and selectable original PNGs in Summary DOCX.

## v0.2.2 · 2026-12-17

- Added workspace-specific Focus, draggable and collapsible rails, persistent pane proportions, layout presets, Image pinning and a tool indicator.
- Included the v0.2.1 project milestone in this release. Compressed TSP2 sessions reference source MRCs by chunked content hash and retain image history, labels, models, crops, measurements and Slicer state. The Windows launcher rotates two prior copies and maintains independent recovery files.
- Added tests/projects.cjs and updated the Chinese manual.

## v0.2.0-alpha.9 · 2026-12-16

- Linked XY wheel direction to the Z slider. Moved zoom controls into the viewport and added global Fit.
- Added variable-depth circle and freehand contours with move, scale, depth editing and custom margins.
- Added nested Selection folders with inline names, multi-selection and reversible moves. Z Slabs now opens with an XZ camera.

## v0.2.0-alpha.8 · 2026-12-16

- Three circular guides define a bounded search volume for six-connected density segmentation. Preview before applying as one edit.
- Added automatic and manual thresholds, density band reuse, adjustable margin, optional smoothing and optional enclosed gap filling.

## v0.2.0-alpha.7 · 2026-12-16

- Added collapsed layer provenance and comparisons with other working layers.
- Added per-volume image history with search, undo, redo and branching.
- Added single-plane label editing, adjacent copies, signed-distance gap preview and manual acceptance. Existing foreground blocks filling.
- Save and reopen editable labels in JSON. Export the active label to MRC with voxel count and calibrated volume.

## v0.2.0-alpha.6 · 2026-12-16

- Linked Z Slab guides in all four views, with draggable boundaries and thickness in nm.
- M opens Model and D measures. Spatial Selection is a top-level panel.
- Moved style and inversion to the 3D viewport and linked density panel expansion to the main view.
- Added oblique Slicer ROI bounding boxes and measurements with JSON round-trip and plane recall.

## v0.2.0-alpha.5 · 2026-12-16

- Added editable working layers with independent selections, duplication, inline renaming and bulk deletion.
- Kept Slab and crop scope independent of display edits. Added parent navigation and cumulative ROI coordinate metadata.
- Added orthoslice dragging and Ctrl + wheel, a Navigate XY Z slider and four additional UI themes.

## v0.2.0-alpha.4 · 2026-12-16

Single image layers, read-only original, foreground selection contrast, Z-profile slab bounds and sidebar accordion. Main Image snapshots support PNG, TIFF, JPEG and WebP subdirectories. Restart the launcher.

## v0.2.0-alpha.3 · 2026-12-16

Spatial selection layers with density and mask filtering, histogram, clipping and binary MRC export. Added live 2D and 3D measurement overlays, depth-aware picking, endpoint navigation and 3D JSON round trips.

## v0.2.0-alpha.2 · 2026-12-16

Raw slice density selection, optional 2D highlights, WebGL2 volume rendering, Virtual Crop resampling and aligned MRC masks.

## v0.2.0-alpha.1 · Windows
- Added orthographic XY, XZ and YZ textures with depth testing, per-plane visibility, orbit, pan, zoom, plane picking, calibrated scaling and virtual crops.
- Escape on a focused ROI or Measure folder uses the same delete and undo flow as its delete icon.
- Require a selected ROI to enable Virtual Crop.
- Unreleased · Slicer mouse rotation, pin and pan, keyboard and wheel controls, adaptive Img averaging, quadratic high-resolution sampling, sidebar Map and native-size snapshots.
- Unreleased · Slicer with continuous XYZ rotation, fractional position, trilinear sampling, plane overview, projections and full-resolution snapshots.
- Unreleased · Session-wide Slice_NNN.png numbering, editable slider readouts and compact sidebar defaults with Scale bar inside Image.
- Unreleased · Interactive histogram, black/white points, gamma, scale bars in pixels or physical units and main-view Snapshot, collapsible panels and feature-specific workspace folders.
- v0.1.10 · ROI and measurement folders, checked exports, drag-and-drop, renaming and deletion.
- v0.1.7–9 · ROI movement, inherited Z depth, interactive measurements and measurement groups.
- v0.1.4–6 · MRC cropping, batch export, coordinate records, local output service and Browse.
- v0.1.0–3 · MRC reader, display controls, orthogonal views, virtual crops and ROI editing.
