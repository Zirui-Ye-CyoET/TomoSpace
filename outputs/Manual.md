# TomoSpace 0.11.1 field guide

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


## Guided annotation

- Navigate now groups Segment, Model and Particles around a shared Objects tree and task panel. Use Tasks to choose a goal, Focus for fewer controls and Advanced for the existing tools.
- Pick centers or tail/head pairs, preview filament samples in XY and generate a versioned particle set. Check the source before updating a derived set.
- Extract label centers, choose connected components, pick near a surface, orient eligible centers or sample face centroids. Check winding, offsets and ambiguous normals. Surface candidates require review.
- Review one set in Particle Gallery. Expand filters when needed. Cleaning Pro still covers all active unlocked sets in the current tomogram. The quick export panel targets the current set.

## Model, Particles and Segment

In Navigate, choose Particles → Particle Gallery to review the active tomogram. Select cards across pages, use Z/X/C to reject, defer or accept, and save explicit IDs or live filters. Review grades and export inclusion are independent. Use Exclude to omit picks. Hidden and locked sets still count. Versions shows changes to source traces, active sets and archived revisions. Save a project to persist workspace history, surfaces and selection groups.

In Segment, use Labels & instances to import an aligned mask, select a label value or threshold and analyze 6-connected instances over the active crop and Z range. Isolate components, transfer their centroids for manual review or convert a component to a versioned triangle surface. Review physical area, inspect winding and export local-nm OBJ or vertex CSV. Projection is sampled on large meshes. Smoothing and simplification may change topology. Check before using normals.

Select a Model filament and open Filament → Straighten to inspect a nearest-neighbor longitudinal strip and normal sections. PNG contains display values. The companion JSON records voxel coordinates, physical axes and sampling. New workbench tools use local grids. They do not modify the source volume or the existing 3D renderer.

## Studio

Open **Studio** in Navigate or View 3D. Full R8 streams native-grid display bricks into WebGL2, with a default 768 MiB resident cache target. Once Full appears, orbit and settle locally. Try 1.5 GiB for Float16, separate mask sampling or optional WebGPU with a second copy. Large volumes can load the current crop. During motion the renderer limits depth samples. Adaptive and Server only remain available. Use Original or server frames for raw precision. The HD path option renders a clean video without overlays. In View particles use left drag for orbit, Shift drag to extend a box selection or choose Box select. Check thin structures on original slices. Use Surface for shaded inspection and Clip & focus to isolate a region. Save named cameras with the project. Add two keyframes in the same view to play or record a path. WebM captures the displayed canvas in real time for up to two minutes, including annotations. Recording requires browser MediaRecorder support.

Use Performance to compare orbit responsiveness. Run `tomospace benchmark --size 256 --frames 5` in an allocation to profile synthetic backend frames separately from network and browser time. Reports go under Benchmark. Only add `--gpu` inside a GPU allocation.


## Current workstation workflow

Use the Bridge and a regular SSH shell. With no files choose a project, with one file enter View, with several enter Gallery. Movie > Buffer sets the playback lead within the cache budget. Quick, Steady and Long target 8, 32 and 64 frames. Adaptive displays source-sized 8-bit orthogonal slices. Original in View requests float slices.

In Navigate, calibrate linked masks in Segment. Sample geometry in Model and choose Generate Particles. In Particles, use Class or Score coloring and preview Cleaning Pro on unlocked sets in the current tomogram. Green keeps, red excludes, orange suggests a flip and purple indicates insufficient evidence. Apply exclusions and suggested flips separately. Export metrics before applying. Undo recent changes or restore exclusions. Save the project. Recipes carry settings only. Select a calibrated server mask separately. Signed distances use opposite-class voxel centers and are negative inside. Split Export separates each source patch and manifest from new picks.

Trace Inspection flags sharp turns and gaps. Membrane Loft measures uncapped area and interpolates closed XY contours with corresponding vertices into a label. Segment supports six-connected island cleanup within a crop of at most 16,777,216 voxels. Inspect the preview before applying.

The following notes describe earlier versions.

## v0.9.1a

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
- **Original coordinates** are used for derived particle exports through Particle exchange. QC, bookmarks and Model follow the volume. Returning to Original adds projected copies of derived regions, measurements and active segmentation layers. Rotated boxes use enclosing bounds, rectangle measurements use the diagonal and masks use nearest-neighbor sampling. Keep the source version for exact edits and history.
- **Linux** creates TomoSpace/ in the calling directory on launch. Use a writable personal directory. An explicit workspace overrides this default. Installation and connecting the Bridge do not create a visible project folder.
- **Start** supports Delete on selected rows and immediate Undo. Files stay on disk. Save important unsaved work before removing rows.

**Existing Bin4 volumes** — For an existing Bin4 volume, set Input × to 4 and leave Target × empty or set it to 4. The original grid remains available for leveling in View and Navigate, including in saved v0.7.8 projects. Use the original grid for volumes resampled in TomoSpace.

## Start a session

Launch the application through the supplied launcher. Keep the terminal open and keep the local session URL private. Use one writer per workspace. New Project asks for a writable working folder and creates the project structure. On a workstation, click Browse…, open folders or use the path buttons, then confirm the displayed path with Select Folder. Cancel or Escape leaves the original path unchanged. Continue in Start. Use Import Project > Choose server .tsp… or Project > Open server… on Linux. Select the workspace containing Project/, check the file name and click Done to resume the saved page. Use Import from this computer… for a browser-local copy. Use Locate on server… for moved MRCs. Editing becomes available after verification. Browse saved projects & recovery opens the workspace list without choosing a file. If a source moved, relink the original volume and verify its identity before editing. A project file alone does not replace the raw data.

The green check in Start and Navigate identifies a configured path. Double-click the path to edit it. Changing the output path does not move earlier results.

## Organize a collection

In Library, enter a project name, choose + Folder and open it in Start. Verify the destination, click +Tomo and check the selected rows before importing. Use separate acquisition dates for repeated visits to a project. Source files stay in place. The catalog uses links or path references, so the original storage must remain accessible.

Filter by project, acquisition date, quality or tags. Use the all-tags option for an intersection such as ribosome and mitochondria, or any-tag for a union. Clear filters to see the full catalog. Check the source path when two volumes share a filename.

Close other writers before renaming. In the desktop Library select a project, edit the folder name and click Rename project. For a date correction select the date under its project, edit the date in the left panel and click Rename date. Use YYYY-MM-DD. Folders use YYYYMMDD and existing dates cannot be overwritten. Review the proposed change. Managed references, matching project files, recovery copies and review JSON in the workspace can change. The workspace root, source data, external copies and static reports do not follow the rename. Back up the workspace before reorganizing it.

## Review and score

Click a Gallery thumbnail once to select it and again to deselect. Double-click a thumbnail to open the selection in View. For one detailed inspection choose Navigate under that thumbnail.

Use F for Focus in View. Bookmarks and Quality remain available for scoring. Use Ctrl+T or the QC button to toggle the review panel and position marks. Browsers can reserve Ctrl+T. The T key alone does nothing. Scores for linked entries update Library. Check the matching record before closing.

In Image, drag the histogram handles or edit Black and White. Use Gamma and Brightness for midtones and Invert for polarity. Auto estimates a display range. Reset restores the display defaults. Pseudo HR and filters are visual aids. Check the original image before interpreting fine structures. A snapshot records the displayed appearance.

## Inspect the volume

XY, XZ and YZ show linked orthogonal sections. Use the slice control to move through the volume and Fit to restore framing. In the XY toolbar, T next to the maximize control toggles navigation guides across the views. Click it again or press Ctrl+T to restore them. It does not change coordinates, marks or scores. In 3D, toggle Face XZ again to return to the prior orientation.

View and Navigate share the Z slab auto-estimate margins. The default is 15%. Adjust the lower and upper padding and verify the bounds on several sections before using them for analysis.

Use Slicer to inspect oblique planes. Organize regions and measurements in named folders. Check parent coordinates and voxel spacing before measuring. Virtual Crop changes the region under inspection. Keep source volumes for reproducibility. Use Model for contours and labels, checking neighboring slices for continuity. Save a project before exporting derived files.

## Protect calibration and results

Pixel size is in angstroms per voxel. Verify the binning and selected files. An explicit confirmed header write changes calibration in the original MRC. It does not resample voxels. Avoid concurrent writes. Retain the header backup. Undo checks that the patched header is still current. Review each file in a batch individually.

In View, use Session to save the project or export QC JSON. Check the reported folder and filename. A QC export is a report, not a restorable session. Back up the entire working folder and original data separately. On recovery, keep a copy of the damaged project, open the last good save or backup, verify source paths and scores, and save to a new file.

## Library 2.0

Choose a project or date, enter tags, pick All tags or Any tag, and combine the result with status and quality filters. Open Smart collections, enter a name and click Save filter. Use Saved filters to run it again. Matches update as records change. Delete removes just the saved query. Clear filters resets the scope. A star marks a favorite. Recently opened is sorted by most recent visit. Batch progress counts Done and Keep separately for each visible project and date. Review, Gallery and Export CSV use selected rows or all matches if none are checked.

Source tools generates thumbnails for visible records when NumPy is available. Disable Thumbnails on slow network storage. Check duplicates compares the size, selected header bytes and three sampled blocks. A group indicates possible duplicates only. Never remove a file on this basis. Run this check on older catalogs before moving sources. A record that was offline before sampling cannot be verified.

For broken shortcuts with intact originals use Repair links. For moved originals, close loaded copies, select Offline rows, open Source tools and choose local files or a configured root and relative folder. Click Relink selected. Check names and sources before confirming. Use the same filenames. Split ambiguous names into separate batches. The entire batch must pass sample checks. The operation preserves record IDs and review metadata. Previously saved project files may separately require Locate MRCs.

## Slice browser and recovery

Continue in the workspace to browse slices. Use left/right arrows to step and up/down to switch volumes. Shift-wheel advances ten slices. Ctrl-wheel zooms. Start with Preview 512, use Fast 256 for high latency and switch to Full grayscale or Float32 for close inspection. Single or Mean selects projection depth. Full analysis reads the selected volume into memory. Large arrays and derived data can exceed physical RAM.

Performance shows browser and server slice cache usage, transfers, cancellations, retries and timings. Reset timing before a comparison. Export metrics JSON downloads the latest 500 timing samples and counters. First slice is measured from selection to drawing. Scroll p95 includes drawn previews and excludes canceled requests that never drew. These are application times, not monitor frame rates. Cache limits exclude analysis, temporary arrays and OS file cache.

Leave the browser open during a brief outage. Reads retry up to three times. The slice browser retries unsaved QC when the connection returns and can offer a draft after a same-tab reload if session storage is available. After a settled view remains still for about 650 ms, its position can be restored on unchanged data. A new SSH session opens a new tab. Only server-saved data is guaranteed to follow it. The Windows SSH launcher retries exit code 255 up to three times. Verify the latest saved QC. Project > Recent & recovery shows eligible recovery saves. Automatic recovery requires an idle tool and a loaded dataset. Save before closing. Incomplete writes cannot be recovered.

## Analysis reference

In View, 1 and 2 switch volumes. B adds a bookmark, S captures PNG, Ctrl+S saves the project and double Enter opens Navigate. Double-click the locked review to edit a completed score. G returns to Gallery. Summary can export center slices or captures, notes, metadata and scale bars in a DOCX report with 1, 2 or 4 images per page.

In Navigate press R for ROI, D for Measure, M for Model or backslash for Slicer. Use Ctrl+Left or Ctrl+Right to cycle the primary view. In Slicer, enable Rotate to turn with left drag, roll with right drag and pan with middle drag. Align two or three points and check the result across adjacent slices. Img selects slab depth. Mean, Min and Max control projection. Pseudo HR interpolates samples.

ROI boxes use zero-based XYZ and exclusive upper bounds. Export checked ROI definitions as JSON or cropped density as MRC. Measurements support endpoint editing and JSON exchange. For Model, create an object, choose Particle, Filament or Membrane, add points with the middle button, select with left click, move with right click and finish a contour with Enter. Verify landmarks before exchanging MOD or RELION STAR coordinates.

Create a layer before experimenting. History retains up to 100 layer and selection states. Branch to new layer before editing a historical state if later changes matter. Spatial Selection supports Brush, Lasso, Polygon and Sphere with highlight, isolate and exclude modes. Manual Segment supports label editing, neighboring slice copies and contour-guided previews. Inspect the preview before applying. Save labels as JSON or export a label or selection as MRC. Use 3D Density to select a raw interval and optionally apply a matching mask. Image display adjustments do not set the raw interval automatically.

## Session and review tips

- Keep Center slices in Summary. Use the selector below an individual tomogram to replace its automatic image with one of its own View captures. Choose Center slice to undo the override. Captures keep their original scale bars. View snapshots remains available as a separate collection.
- Click an orthogonal View plane or the View slicer to move the cyan guides. In the slicer, Pin centers the current point and keeps the pivot fixed during rotation. Click again to set another pivot. Turn Pin off to pan. Reset clears the selection. Free 3D projections do not infer a depth.
- Use semicolon and apostrophe outside input fields to toggle the two side panels. In View these correspond to the QC dock and the image tools. The slice browser has the same shortcuts.
- Automatic saves and rotated copies are written directly into Project/.recovery and are available in Recent & recovery after exit. Back up hidden files too. Legacy files stay in place.
- Save the project to preserve Start membership, binning choices, View and Summary settings. A completed 4x to 8x conversion shows an 8x current input and the applied recipe. Use previous volume checks the prior source when available. If sources are unavailable, check the saved list and locate the originals. Older files cannot supply settings that were never recorded.

## Annotation workspace in 0.8.0

Press M in Navigate. In Particles choose Center, Axis or Full. Middle-click adds directly. In Pick mode use left clicks. After the tail you can scroll to another depth. Click the head to commit one particle. Escape cancels a draft. Use Flip to swap endpoints. Select Move center, Move head or Move tail and right-click the new position. Review shows XY crops with batch ratings. Double-click to locate. Native Model JSON v2 keeps IDs, QC and named endpoints. Use new filenames when upgrading.

Export particles writes a ZIP for the active object. Accepted only filters the output. Coordinates use loaded XYZ voxel centers. IMOD uses XYZ directly by default. Enable Legacy IMOD XY +0.5 only for previously shifted models. Pair centroid.mod with pairs_InitMOTL.csv. Only directed rows have PEET outputs. all_centers.mod includes center-only particles. The default PEET convention is +Z. Use the legacy +Y option only for stalk initialization. The optional random roll is an initialization and is recorded in radians. Verify polarity, anisotropy and row order with local PEET before research use. General STAR exports carry centers.

Create mask makes approximate spheres. Use Labels & instances to preview connected regions and extract centers. Inspect before accepting. Refine label uses tiled previews in the crop. Start binning maps model coordinates to voxel centers. Masks stay on their source grid. Save each grid before switching.

Filament tools edit traces, smooth, sample by arc length and form tube masks. Membrane accepts planar XY sections. Loft export needs matching vertex order and counts, one contour per section. The OBJ has open ends. Spatial Selection supports label membership and proximity to curves and lofts. Preview normal suggests a derived axis for a center-only particle. Check the direction before accepting. Recheck derivatives after editing source geometry.

## RELION STA

Navigate > M > Particle Picking > Particle exchange exchanges positions and poses. Choose Full for tail, head and an off-axis +X point. Inspect the local planes. Use Project folder for a local optimisation set or Load STAR files for the tomograms and particles tables. Check the exact names, original pixel size, picking bin and XYZ grid. Offset is the low crop edge in bin-1 pixels. Axis signs reverse around the local voxel grid. Use parallel isotropic volumes. Save a project copy before appending matched particles. Export scope defaults to one object and all reviews.

RELION 5 uses centered Angstroms and local-to-tomogram rotations. Inspection shows refined positions. Patch source STAR preserves the coordinate and origin split by default. Bake origins moves the correction into coordinates and zeroes the offsets. RELION 3 uses zero-based coordinates at the specified STAR bin and a single combined rotation. Preview before exporting. Unknown orientations are written separately without angle columns. Verify landmarks and handedness with your own tools. Auto can create a reduced table when mixing sources or new picks. Select Patch source STAR for metadata retention. Preview the excluded count before export. For PEET choose a per-tomogram bundle. When importing raw-minus-refined offsets, enable Subtract stored Origin offsets. Model Manager uses the same verified STAR writer.

## Workstation CLI

For Ubuntu with system Python 3.9+ and python3-numpy, extract the Server archive and run sudo bash install-system.sh once. Start /usr/local/bin/tomospace as a normal user. The personal alternative is bash install-cli.sh /path/to/data. On Windows run TomoSpace-Bridge.cmd. After authentication use the tray menu to exit. With a verified host and working keys use TomoSpace-Background.cmd. Keep the SSH connection active. Run tomospace for project selection or give filenames to open Navigate. Use --slices for streaming.

In Start, add batches while previews are pending. Choose + Folders, tick folders or Shift-select a range. Open enters a directory. Recursive import skips hidden entries and symlinks. Limit matches by file name to avoid masks or half maps. Submit before navigating to another folder.

## Lamella Leveling

Use a launcher-registered isotropic volume with NumPy. Open Z slab in View or Navigate, then Lamella Leveling. Check Auto Level in XZ and YZ or use Draw slopes in both planes and Finish. Z limits are signed distances from the rotated center with a default 15% margin per side. Apply to View enables virtual picking inside this workspace. Scroll to slice and Shift-click to recenter. Pick a center, tail and head, or a third side point. Model stores the inverse-mapped source points. Close to return to the original views. Save Project to retain the virtual settings.

Generate Leveled Tomogram writes a separate float32 MRC and transform JSON under Volume/Derived. A separate reimport has its own grid. Pick in the original project's virtual view for automatic source mapping. Check the original RELION name, binning, offsets, signs and centered grid and verify extraction on known particles. The fit is rigid and confidence is heuristic.

## Large workstation inputs

Restart the Windows bridge after an upgrade. For launcher-backed volumes of 16 MiB and above, import reads headers and server thumbnails. Write original can finish while large-volume previews are pending. Small files retain the legacy path. View requests a rendered 3D frame and per-section statistics from the server. Wait for Stream for detailed orthogonal and oblique slices. For thick slabs reduce Img if refinement exceeds 16 million samples. Stream Navigate links three planes. Scroll for depth and click to locate. Full analysis loads the active file for all tools. Binning can also transfer full volumes. First project verification reads density locally on the server.

## View fidelity and linked tracing

Image Quality defaults to Adaptive. Original requests Float32 source sections on streaming launchers. The Slicer averages trilinear samples, with a maximum output edge of 1800 pixels. 3D remains a preview. With Download originals enabled, Start queues large streaming originals at import, one at a time. Ready entries reuse decoded data in View and Navigate. Cached entries re-decode locally. Set the decoded cache budget in Start → Originals (default 16 GiB). Active volumes may exceed the target. Browser file storage, previews and rendering use additional resources. Reloading or leaving the project ends the cache session. Turn off preloading or select Preview to conserve bandwidth. Use Cancel or Release Full Volume to stop a transfer or free the View copy.

In Navigate, use Full analysis for a streamed input. Center near the target, press M, and select a Filament object. Under Geometry choose Trace. Rotate the local projection by dragging. Click a dark or bright feature and verify its depth in XY. The projection uses an extremum along the ray, so overlapping fibers can produce an incorrect depth. Scroll on the left for center Z, Shift-click on the right to refine the center. Click along the fiber in XY and scroll on the right for end Z. Add & continue extends the trace. Reverse changes polarity. Finish filament commits one editable curve. Cancel discards the draft. Sample particles creates a separate group. In RELION export, Use filament tangent as +Z optionally initializes the axis for that group. Validate polarity, spacing and roll before extraction.

For a Particle object choose Center, Axis or Full. The linked 3D center + XY axis tool constructs symmetric endpoints about the center. Use explicit tail and head placement for asymmetric landmarks.

## 0.9.7 sampling and validation

New RELION 5 tables from Particle exchange include version 50001, file-local IDs and bin-1 tilt-series sampling. Confirm crop mapping only accepts a dimension mismatch. Voxel spacing must match bin-1 pixel size times picking bin within 0.5% on every axis. Confirm subset and reduced exports separately. Keep the source STAR and prefer Patch for refinement metadata. The optional verify_sta.py tool compares unedited matched particles with SciPy and checks paired reconstructions only when both original random subsets exist.

### Standalone conversion

Managed offline installs include Node.js. For manual installs use Node.js 22+ for the optional CLI. Verify input binning and reference names, then remove --dry-run to write a new job.

```sh
tomospace convert particles.star --tomograms tomograms.star --bin 4 --to peet --output ./PEET --dry-run
```
