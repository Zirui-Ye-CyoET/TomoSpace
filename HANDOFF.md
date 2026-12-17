# Handoff · v0.2.6

Linux HPC preview 2026-12-17. Use Linux-HPC.zh-CN.md. Remote entry TomoSpace_HPC.py wraps the Windows handler with private roots and session checks. Remote sources use ranged reads and node-side hashing. Run python selftest.py and node tests/hpc.cjs. Pending real cluster SSH, SLURM and bandwidth tests.

Windows 2026-12-17. Single imports open Gallery, batches preload during Start. Bounded preview pipeline, per-card progress, direct navigation and partial queue access. Added thickness rating, Rotate opt-in, G/F, right-click measurement cancellation, Delete and Enter handling. All 24 synthetic Edge tests passed including blocked first file with second already in View. Single-volume tests now use tests/open-gallery.js. Next verify memory and throughput on lab data. No Git publication requested.

# Handoff · v0.2.5

Windows 2026-12-17. View has a dedicated Bookmarks and Quality column, locked Done reviews, three choices per QC field, adjustable XZ contrast and draggable 3D guide overlays. Legacy Mild is retained until edited. All 24 synthetic Edge suites passed, including review locks, completion round trip and 3D guides. Verify real data contrast and orientation on the lab workstation next. No Git publication requested.

# Handoff · v0.2.4

Windows 2026-12-17. View uses the shared Navigate volume shader on its own preview texture and CPU alpha compositing when needed. Added Slicer controls, zoom, XZ slab guides, grade and QC checklist. All 24 synthetic Edge suites passed including expanded review and volume tests. Next check large noisy real data and GPU latency. No publication requested.

# Handoff · v0.2.3

2026-12-17. Restored missing outputs from the tested 0.2.2 script, UI fragments and published manual backup before editing. View starts in Slicer with two- and three-point fitting shared with Navigate. Per-volume QC, Z slab estimates, bookmark poses and PNGs persist in TSP2. Summary can embed original selected PNGs. QC JSON uses Summary/. Updated README, changelog and Chinese manual. All 24 synthetic Edge tests passed, including tests/review.cjs with geometry, gallery-only project round trip and byte-identical DOCX embedded PNG. Next verify noisy lab volumes, high-zoom latency, dense snapshot projects and physical scale checks on the second PC. No Linux changes or publication requested.

# Handoff · v0.2.2

2026-12-17. Windows. Combined project persistence and workspace layout release. Restart the Python launcher. Project/ stores compressed .tsp sessions, independent recovery files, two previous generations, layout settings and private authorized source links. F8 controls Focus. All 23 synthetic Edge suites passed including tests/projects.cjs. Python compilation and JS syntax checks passed. Manual, README and changelog updated. No publishing requested. Large real volumes, memory with dense masks and a physical second PC remain untested. Next test real 1024 × 1024 × 512 saves, relink on another workstation and memory limits. Linux still paused.

# Handoff · v0.2.0-alpha.9

Windows. Contour Segment supports variable numbers of circles and freehand shapes on distinct slices in one plane. Active guide follows depth controls. Browse releases it. Added nested selection folders, XY zoom toolbar, global Fit and XZ slab inspection. All 22 synthetic suites passed including tests/contours.cjs. Source tree has no commits. Publish via the separate clean main checkout. No real data staged. Next verify large noisy lab volumes and interaction on compact screens. Linux remains paused.

# Handoff · v0.2.0-alpha.8

2026-12-16. Windows local build. Manual Segment now offers three draggable circle guides on distinct slices of one orthogonal view. Automatically previews six-connected voxels near the middle guide using raw values, with optional smoothing and enclosed gap fill. Accept as one edit. All 21 synthetic browser suites passed. tests/circles.cjs matched 3,575 foreground voxels with isolated noise and a second ball, and a 145-slice bright object with 485 enclosed void voxels and an open notch. Next verify noisy lab tomograms, ROI edge behavior, memory and runtime at 1024 × 1024 × 512. Spatial selection and manual editing remain available. No Git publication requested.

# Handoff · v0.2.0-alpha.7

2026-12-16. Windows local build. Layer provenance holds frozen parent summaries and operation chains. History retains up to 100 image-stack states per tomogram with undo, redo, search and branching. Navigation and annotation histories remain separate. Manual Segment shares Selection strokes, edits single orthogonal slices and previews signed-distance gaps before acceptance. Label JSON persists all labels of the active image layer. Exported binary MRC is for the active label across the loaded grid. See outputs/Manual-Segmentation.zh-CN.md.

All 20 synthetic tests/*.cjs suites passed. Browser exercise with the separate offline Chinese tutorial and generated practice files passed for both 3,575-voxel masks at 3.575 nm³ each. Workstation real-data performance and long sessions with many masks remain unverified. Next check memory use with large editable projects and assess overlap and contour QA workflows. No publication requested. Linux remains paused.

# Handoff · v0.2.0-alpha.6

2026-12-16. Windows local build. Z Slabs has four draggable guides and calibrated Z thickness. D measures, M opens Model. 3D style and inversion live in the viewport. Main-view transitions control the density panel. Spatial Selection is top-level. Slicer measures store XYZ endpoints, plane and projection settings. Slicer ROIs use a clipped XYZ bounding box around the oriented Img stack. All 19 synthetic suites passed including tests/slicer_tools.cjs with real browser pointer input and JSON round-trip. Next check real tomograms and display scaling. No publication requested. Linux remains paused.

# Handoff · v0.2.0-alpha.5

2026-12-16. Windows local build. Image layers hold editable settings and spatial strokes per volume in memory. Slab and Virtual Crop intersect in viewBox independently of layers. Parent view restores full loaded bounds. TomoSpace ROI labels accumulate XYZ offsets on nested exports. Navigate gained direct plane control, XY Z slider and five themes. All 18 synthetic tests/*.cjs suites passed in Edge/Node including navigation and layers. No known test blockers. Check interaction on lab volumes and high DPI displays next. External crops without metadata cannot recover parent offsets. No publication requested. Linux remains paused.

# Handoff · v0.2.0-alpha.4

2026-12-16. Restart the launcher for per-format Image folders. Original is locked including header writes. Session recipes reference immutable volume data and snapshot stroke arrays. Single spatial selection dims outside voxels. viewBox() combines Z range and Virtual Crop without changing ROI exports. Density profile estimates are heuristic. Tests/layers.cjs checks synthetic boundaries, GPU picks, rendering, layer copies, filters, accordion and real loopback snapshot files. All 17 synthetic suites passed. Next verify real tomogram boundaries and performance. No remote configured. Linux remains paused.

# Handoff · v0.2.0-alpha.3

2026-12-16. Restart TomoSpace.py for Selection/ output. Spatial layers replay strokes on sampled grids and full-resolution export slabs. 3D Measure uses a scissored first-hit GPU pass or orthoslice hits. Tests/spatial.cjs covers projections, pure-depth distances in crop, rotated picks, masks, editing and JSON. Slicer Tab isolation fixed. Verify performance on full lab volumes, especially many layers and thin structures. Selection metadata is session-only. Linux remains paused. Local repository reports no commits or remote, so no Git synchronization attempted.

# Handoff · v0.2.0-alpha.2

2026-12-16. Navigate renders sampled WebGL2 density with raw slice band, optional highlights, positive aligned MRC mask and ROI resampling. Orthoslices remains available. All 14 prior synthetic suites passed. Run tests/density.cjs for GPU and mask checks. Benchmark real data and sparse masks separately. Surface, Mesh and Box deferred.

# Handoff · v0.2.0-alpha.1

2026-12-16 · Windows v0.2.0-alpha.1. Navigate 3D displays linked, physically scaled orthoslices via WebGL2 with a split-plane Canvas fallback. Scene controls, plane hit tests, virtual crop and folder Esc are exercised by tests/orthoslices.cjs. Edge synthetic tests cover both paths. Real GPU and large MRC performance still need workstation validation. Volume ray marching remains planned. Linux work stays paused.

2026-12-16. Virtual Crop requires an active saved ROI. Removed the armed mode and first-row fallback. Export checks alone do not enable crop. Switching ROI rows preserves an active crop. Selection, delete, folder and draft transitions are covered in tests/virtual_crop.cjs. All 13 synthetic Edge suites passed. 3D rendering remains a planning topic.

2026-12-16. Virtual Crop stays enabled across ROI choices. Navigate controls moved under search. Model selection, overlays and hits respect ROI boundaries. Manual native exports include parent and ROI coordinates, MOD and STAR get JSON companions. Test with node tests/virtual_crop.cjs. Validate against real data separately.

Navigate update. ROI uses #ffb360. Create and rename folders and instances inline. Folder + adds a child. Dragging previews selected rows in the destination without mutating exports. Accept or revert the entire batch using the row icons. Ctrl/Cmd+Z prioritizes previews, then annotation and folder edits in the current tomogram. Text fields retain native undo. Preserve inline interactions and avoid new dialogs. Existing nonempty folder deletion confirmation remains. All 11 Edge suites passed on synthetic data.

2026-12-15. Windows development resumed from 6222cf0. Gallery toggles entire cards. View always previews a nonempty selection. Double-click navigates to that volume and keeps other checks. Navigate follows Model with controls on the left, images in the center and a permanent right manager. ROI and Measure are independent collapsible groups. The folder trees are the sole instance lists. All 11 synthetic Edge suites passed, including updated regions and tomograms coverage. No known blockers. Next check large annotation sets with real data. Linux remains paused.

2026-12-15. Fixed off-center Navigate to Slicer transitions by separating the pivot from the sampled XY center. Entry inherits XY zoom/pan and projection settings. Reset fits the volume or ROI. Matched axial entry reuses Navigate data and scale bars use visible image bounds. All 11 synthetic suites passed. The 512-square off-center reproducer went from 54,694 invalid samples to zero with identical raw and RGBA values. No known blockers. Check real-world oblique poses separately since out-of-volume samples after rotation are expected.

2026-12-15. Start accepts optional SerialEM metadata and literal or indexed filename edits. Desktop path pickers and CLI inputs enable links from Volume/binN/ to originals and derived files in Volume/. Same-drive hard links are used on Windows error 1314 with user approval. Shift + Open MRC retains browser access for explicit header editing. Fit removes extra margins and orthogonal bars follow visible image bounds. Object defaults are mint, amber and blue with red selection. All 11 synthetic suites passed including MDOC matching, calibration precedence, rename, link identity, scale placement and colors. Windows symlink privilege unavailable on this machine. Check desktop dialogs, cross-drive links with developer mode and large batches on target installations. Review size-based estimates on cropped data. No real inputs or exports tracked.

2026-12-15. Gallery now supports Ctrl/Cmd toggles and Shift ranges. Single-volume View and double-click go straight to Navigate. Only View has endpoint markers. Reproduced ignored bin input on direct confirmation. Start now applies edited factors on confirmation and top-level Gallery/View/Summary transitions. All 11 synthetic suites passed including 4x to 8x output, View canvas/depth, Navigate spacing, active-volume replacement and rejecting 4x to 7x. No known blockers. Verify large real batches and cache limits on target hardware.

2026-12-15. Multi-file batches open Start during slice/volume loading. Restart launcher for typed working directories. Stage session aliases, calibration and total bin factors on selected rows. New Volume/ MRCs become active, with separate annotations and a previous-volume option. Gallery checkmarks independently scope View. All 11 synthetic suites passed, including typed destination, 2x to 4x dimensions and voxel size, returning to source, filtered View and Summary during preload. No known test blockers. Profile memory on large batches and verify bin metadata on representative files before release. Unknown input factors require manual entry.

2026-12-15. Gallery reads middle XY sections first. Summary opens before full-volume decoding in a Web Worker finishes. Export creates editable A4 DOCX contact sheets with embedded labeled PNGs under Summary/ (restart launcher). All 11 synthetic suites passed, including export with blocked full-volume reads, scale bar length, XML/ZIP checks and cache reuse. Installed Microsoft Word opened all three layouts with expected page/image counts. Check very large datasets and long filenames before release.

2026-12-15. Gallery uses narrow endpoint bars and preloads full stacks before enabling View. Wheel and slider scroll orthogonal sections, drag rotates a sampled MIP. View uses the full decoded volume within a per-entry budget, otherwise caches 8-bit XY previews retaining all Z; Navigate loads original data. All eleven synthetic suites passed. Two CLI files were requested once each during preloading and no extra requests were issued during tested View interactions. Measure real-data performance on target hardware.

2026-12-14. Multi-file batches open Gallery with lazy middle XY previews. View starts at the first volume, card clicks open individual previews, 1/2 stop at boundaries, double Enter opens Navigate. Launcher now serves bounded file ranges to preview indexed CLI inputs. Restart launcher for this API. All eleven synthetic suites passed including distinct same-name thumbnails, rapid paging, endpoint cues, and entering the second volume. Windows Chrome Headless Shell tested. Check large nonstandard axis order files on real hardware.

2026-12-14. Automatic XZ/YZ zoom capped at 8x per plane. Higher manual settings stay independent. Type-based highlights support overrides. Open MRC multi-select and launcher paths/globs feed a lazy session list with per-volume annotations and view state. Restart the launcher for CLI support. All eleven synthetic suites passed on Windows including tests/tomograms.cjs with nested paths, duplicate names, switch failure and autosave isolation. Switching temporarily holds two voxel volumes, Slicer closes on switch and session lists do not survive reload. Verify large volumes and Linux/macOS launchers on native hosts.

2026-12-14. Amber selection ring with optional per-object Highlight stored in native JSON. Linked auxiliary zoom uses XY ratios capped at 10x. Volume Bin creates float32 full-volume means in Volume/, trimming incomplete high edges, scaling voxel spacing and centering origin. Original data and annotations stay open. Ten synthetic suites passed, including MRC modes 0/1/2/6/12, swapped axes, local output, color persistence and crossing 10x both ways. Large-volume performance and external interoperability still need real-data validation.

2026-12-14. Restart launcher for .star saves. Model Export supports IMOD, RELION 3 voxel coordinates and RELION 5 centered Å coordinates. Open detects STAR loops and offers a tomogram selector. Particle coordinates only, no alignment offsets or refinement metadata. Filters accept Å with calibrated voxels and cycles/pixel otherwise. Auto uses current slice percentiles and adjacent differences. All ten synthetic suites passed, including anisotropic cutoff response, STAR round trips, quoted names, multiple tomograms and malformed rows. Verify against desktop RELION and IMOD before release.

2026-12-14. Particle selection centers XZ/YZ even after manual pan. XY applies proportional zoom to preserve initial auxiliary magnification. Red rings mark selection. Enter in Basename replaces Apply. Focus has draggable splitters with separate 3/4-plane ratios. Image > Filters replaces Denoise with separable Hann-windowed sinc low/high/band pass, Gaussian and local adaptive Wiener. Run applies to 2D projections and snapshots only, Original clears. All ten synthetic suites passed including signal response, manual recenter, linked zoom and Focus drag. Large-image filtering is synchronous, so benchmark real volumes before optimizing. Desktop 3dmod interchange still unverified.

2026-12-14. Model defers left clicks until release, pans on drag even in Pick mode, and supports optional top Pin for exact particle centering across orthogonal planes. Slicer retains its own pin and rotation. Radius and width now support wheel alongside image and Slicer sliders. Denoise rejects strong intensity differences. All ten synthetic tests passed, including pan, 7.25x centering, wheel events and edge preservation. Evaluate weak contrast on user data before further tuning.

2026-12-14. Image Pseudo HR and Slicer share interpolation state. Optional Denoise applies a range-weighted five-point in-plane filter before grayscale mapping including snapshots. Raw histograms and MRCs stay unchanged. Particle radius accepts fractional voxels and nm via X spacing, with an anisotropy label. All ten synthetic suites passed in Chrome Headless Shell, including zoom pixels, smoothing, unit conversion, absent spacing and undo. Next assess smoothing on representative data and check desktop IMOD interchange.

2026-12-14. Restart the local launcher for the Model autosave route. Model/Open loads native v1 JSON, autosave JSON and IMOD contours/scattered points. Save keeps complete native objects and instances. Export .mod writes V1.2. Autosave runs during editing under Model/ with per-session names. Browser-only fallback uses IndexedDB. ROI/Measure highlights control drag and Delete, checks control export, and group toggles and scope selection are shared. Controls is a compact table.
All ten synthetic suites passed in Chrome Headless Shell, including tests/model_io.cjs using a temporary launcher root and an independent binary fixture. Next verify .mod interchange in desktop 3dmod. Mesh, per-point sizes, mixed contour flags and cross-volume transforms are not lossless. Keep native files for editing.

Model and ROI default to three orthogonal planes. Model auto-zooms auxiliary planes for particle checks. Ctrl/Shift list selection, batch deletion and same-type drag classification share undo. Nine synthetic suites passed including tests/classify.cjs. Verify with real data before release.

Model preview now has live radius and stroke controls, left selection, middle add, right click to place a selected point on the current plane and Delete for entire instances. Double-click object or instance names to rename. Del object removes the active object and all children. Delete targets an explicitly selected object row or an individual instance. Undo restores deleted data, including the last object. Basename Apply renumbers all particles in the current object, including manual names, and supports undo. Slicer rotation retains its gestures. All eight synthetic suites passed in Chrome Headless Shell including tests/model.cjs.

Model UI preview via #model or Model. Left controls, right object tree, in-memory annotations only. Synthetic smoke check covered picking, undo, new filament, focus, Slicer and exit. Seven existing suites passed in Chrome Headless Shell. Next review layout, then implement persistence, geometry validation and IMOD interoperability.

Position now uses a dedicated one-step mean update, interruptible chunks and one-frame lookahead. Zoom is per view, Fit recenters, and the bar anchors to the viewport. Use brackets for Img. All seven synthetic suites passed in Chrome Headless Shell. On a 512x512x96 synthetic volume at Img 31, median wheel-to-draw time over 20 events fell from about 31 to 11 ms. Check real large stacks and desktop Edge next.

Slicer opens with Backslash or the toolbar. Added cursor and pan, Pin, view-relative drag rotation, live Shift precision, wheel, Tab and keypad controls. Img uses a separate symmetric stack including even counts. High Resolution now uses local quadratic interpolation with nearest-neighbor fast mode. Mean stacks above four slices match single-plane display contrast. Map is in the sidebar, Tab stays inside slider groups and both zero keys reset the selected axis. All five synthetic suites passed. A 512×512×96 synthetic MRC accepted 20 wheel events at Img 31 and the resulting plane matched a fresh calculation. See tests/slicer.cjs for cache and controls coverage. No new physical resolution is implied. Rotation follows Z, Y, X on the voxel grid. Position is relative to the chosen pivot along the current normal. Preview refinement is cancellable. The main-view Snapshot finishes the full-resolution plane. All five synthetic suites passed under Chrome Headless Shell. Desktop Edge and side-by-side comparison of paired landmarks in IMOD remain unverified. Test large real volumes interactively before release. No oblique annotation editing or rotated MRC export.


Snapshot numbering uses the Python launcher session across tabs, volume changes and working directories. Restart the launcher for the new /next-slice route. Verified Slice_001 through Slice_005 across 2D, 3D, folder change and reload, plus an existing-file collision. All four suites passed with numeric editing and new default panel states.

Shared sliders control black, white, gamma and brightness. Scale bars have two styles and optional labels. Snapshot follows the maximized or primary view, including 3D. Extend paintPlane for future 2D rotation. All sidebar sections collapse and empty item panels appear on activation. Browse selects a shared working directory. Verified duplicate PNG numbering, 3D capture, feature folders and separate ROI batches with a temporary launcher root. Browser-selected storage was checked with a test directory handle. Restart the Python launcher when upgrading the output routes. Updated the Chinese manual and added tests/display.cjs. All four suites passed with the local Chrome Headless Shell preload. Desktop Edge verification is still pending. Keep the current browser tab until any annotations have been exported.

## Baseline · v0.1.10

First tracked baseline. The HTML client and launcher are the working implementation. Earlier iterations are summarized in CHANGELOG.md and have no separate Git commits. Both development PCs run Windows.

## Start a session
Check git status -sb and git remote -v. If origin is configured and the working tree is clean, run git pull --ff-only. Read AGENTS.md and the latest commits. Check for unpushed work on the previous PC.

## Current state
ROI and Measure have separate folder trees, checkbox scopes and confirmation dialogs. Only checked items in scope participate in batch export. Demo data is built in. The five tests use generated data and Edge. Do not expect lab data or chat history to travel with the repository.

## Next
Recheck the five README commands in desktop Edge outside the sandbox. No feature refactor is in progress. See ROADMAP.md for proposed work.

## End a session
Record changes, test results and remaining tasks here. Inspect git diff --cached before committing. After pushing, verify git status -sb and compare the current commit with origin/main.

## Second Windows workstation · 2026-12-14
Verified Start_TomoSpace.cmd with Python 3.14.0 on 3ecf22c. The loopback page returned HTTP 200 and displayed the demo, linked views and output path. No application or test source changes.

Node 24.24.0 and Playwright 1.62.1 installed locally. Edge exited during launch with a Crashpad pipe error before assertions. All three synthetic suites passed with Chrome Headless Shell 151.0.7922.34 using a local preload to change only the browser executable. From the repo root in PowerShell on this PC, run:

    foreach ($suite in 'mrc','measurements','regions','display','slicer') {
        & .\work\node-v24.24.0-win-x64\node.exe -r ./work/shell.cjs "tests/$suite.cjs"
        if ($LASTEXITCODE) { throw "$suite failed" }
    }

The work directory and node_modules are ignored and do not travel with Git.

## GitHub handoff · 2026-12-17

Prepared v0.2.6 on top of b05e58b with the Linux preview in packages/TomoSpace-v0.2.6-HPC.tar.gz. Verified 15 archive files against the project and repeated the synthetic self-test. Real cluster validation remains pending.

## v0.2.7 HPC Stream · 2026-12-17

See HPC-Stream.zh-CN.md and packages/TomoSpace-v0.2.7-HPC.tar.gz. Verified 26 Edge suites, 60 synthetic MRC combinations and local Jupyter Server Proxy with a 2 GiB synthetic volume. Cluster proxy and shared storage performance remain unverified.
