# TomoSpace

Review cryo-electron tomograms, score quality and trace structures in a browser. Work on Windows or connect to a Linux workstation over SSH.

## [TomoSpace v0.8.6](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.6)

**Use the links below for v0.8.6.** The default branch still contains the earlier HPC preview.

| Setup | Download | Getting started |
| --- | --- | --- |
| Windows browser + Linux workstation | [Workstation ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Workstation.zip) | Includes the Linux installer, Windows SSH Bridge and Chinese manual. |
| Local Windows desktop | [Desktop ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Desktop.zip) | Extract the folder and run `Start_TomoSpace.cmd`. |
| Linux server only | [Server archive](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Server.tar.gz) | Extract and run `sudo bash install-system.sh` for shared installation. Run TomoSpace as a regular user. |
| Development | [Source archive](https://github.com/Zirui-Ye-CyoET/TomoSpace/archive/85c90a3e329cdc4bf10942b603ed46edc09f4b59.tar.gz) | See the [build instructions](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/README.md). |

[Chinese user guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/guides/TomoSpace-v0.8.6-zh.md) · [English field guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/outputs/Manual.md) · [Release notes](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/CHANGELOG.md)

[Validation run](https://github.com/Zirui-Ye-CyoET/TomoSpace/actions/runs/51273214279) · [Checksums](SHA256SUMS-v0.8.6.txt) · [Private download page](DOWNLOADS-v0.8.6.md)

### What's new

- Middle-click XY, XZ or YZ to play or pause in View or Navigate Stream. The default is 20 fps. Late frames wait in order. Use the wheel for manual steps and Esc to pause.
- Choose Movie for an inclusive range and grayscale MP4, FFV1 MKV or PNG ZIP export. The workstation saves files in Movie/. Install FFmpeg for MP4 and MKV.
- Streamed 3D renders the original voxel grid using Volume, Maximum or Minimum. Install g++ before setup. A compatible nvcc enables the optional CUDA build. The image panel reports the backend in use.

[Downloads and earlier packages](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.6/packages) · [Previous version · v0.8.2](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.2)

### Workstation quick start

Save your project and disconnect the old Windows Bridge before upgrading. Reconnect with the bundled `TomoSpace-Bridge.cmd`, then run these commands in your SSH terminal.

```bash
tomospace --check
tomospace &             # Create or import a project
tomospace Tomo1.mrc     # Open a file directly in Navigate
```

---

<details>
<summary>Earlier releases and HPC preview instructions</summary>

## v0.2.7 HPC Stream preview

See [JupyterLab deployment](HPC-Stream.zh-CN.md). Run python3 check_stream.py with NumPy, then python3 start_jupyter.py inside a portal session with jupyter-server-proxy. The Windows and standalone full-volume paths remain available.

## Linux HPC preview · v0.2.6

See [Linux HPC deployment](Linux-HPC.zh-CN.md) for a headless Python 3.9+ node service, SLURM job and SSH tunnel. The existing Windows launcher remains available in the Windows checkout.

## Windows v0.2.6

Imports go through Gallery. Batch setup overlaps preview loading. Each ready card supports View and direct Navigate. Use G for Gallery and F for Focus. View Slicer pans unless Rotate is active. Added thickness ratings, right-click measurement cancellation, Delete on focused folders and Enter on pending transfers. Run tests/tomograms.cjs, tests/review.cjs, tests/regions.cjs, tests/measurements.cjs and tests/contours.cjs with Node.

## Windows v0.2.5

View has a bookmark and review column, color-coded QC choices and Done with auto-advance. Double-click the locked review to edit. Adjustable XZ contrast and draggable 3D boundaries share the review slab. Save the .tsp to retain completion.

## Windows v0.2.4

View now shares the Navigate volume shader on cached previews. Added X/Y/Z/P sliders, zoom, an interactive XZ slab preview, a standalone Quality panel and independent grade and completeness indicators. Run node tests/review.cjs and node tests/tomograms.cjs.

## Windows v0.2.3

View opens in Slicer. Align slices using two or three points, adjust Z bounds, review alignment and ice damage, and save landmarks with B. Use S for a PNG with metadata and Ctrl+S for the whole project. Choose View snapshots in Summary for a custom Word report. See the [Chinese manual](outputs/Manual.zh-CN.md).

    node tests/review.cjs

## Windows v0.2.2

Restart Start_TomoSpace.cmd. Use Project for Save (Ctrl+S), Save As (Ctrl+Shift+S), Open and recovery. Keep original MRC files alongside your .tsp when moving computers. Project/ and local links are private. Choose Workstation to remember a new source location. F8 toggles Focus. Drag or double-click sidebar edges. See the [Chinese manual](outputs/Manual.zh-CN.md).

    node tests/projects.cjs

### Earlier tools

Use Manual Segment → Contour Segment for connected density previews from circular and freehand contours. Click a depth to move that guide, Browse to inspect slices or + Contour to keep drawing. Run node tests/circles.cjs and node tests/contours.cjs. XY hosts the zoom controls and Fit recenters all views.

Expand any layer to inspect its provenance. History supports 100 session states, redo and branching for image layers and selection edits. Manual Segment shares spatial selections, supports single-plane painting, adjacent copies and signed-distance gap previews. Save editable labels as JSON and export individual binary MRCs to Selection/. See the [Chinese tutorial](outputs/Manual-Segmentation.zh-CN.md). Run `node tests/segmentation.cjs` for the browser workflow.

R draws ROIs, D measures, M toggles Model. Open Z Slabs to drag either boundary in any viewport. Use the 3D viewport header for style and inversion. Slicer supports XYZ bounding ROIs and calibrated measurements. Run node tests/slicer_tools.cjs to verify these controls and JSON round-trips.

Restart the Windows launcher. IMAGE contains Snapshot and Z Slabs. Select one spatial region to tint its entire central slice footprint and dim the background. Image Layers restores one session view at a time. Source MRCs are read-only. Save a calibrated copy to change metadata. Slab boundaries are editable profile estimates. Test with Node, Edge and Python.

Use editable Layers independently of the active Slab and Virtual Crop. Parent view temporarily expands the loaded volume. Drag a 3D orthoslice or use Ctrl + wheel over it. The XY header has a Z slider. Choose a theme in the footer.

    node tests/navigation.cjs
    node tests/layers.cjs

### Spatial selection and 3D measurement
Restart the launcher for Selection/ mask output. Open an MRC, expand Spatial Selection, and choose Paint. Brush, lasso, polygon and ellipsoid strokes work in parent coordinates. Highlight, isolate or exclude the active selection. Use D and two middle clicks on the 3D view to measure between frontmost qualifying sampled voxels or orthoslice hits. Review endpoints on original sections. Check the sampled grid before interpreting distances.

    node tests/spatial.cjs


Open **3D · Density** after loading an MRC. Drag raw slice limits, enable **Highlight in 2D** and optionally open an aligned full-size MRC mask. Volume uses sampled WebGL2 ray casting. Choose Orthoslices for plane picking. Run `node tests/density.cjs` and `node tests/orthoslices.cjs`.

Cryo-ET volume viewer for Windows. The v0.1.10 baseline includes linked orthogonal views, ROI cropping, measurement folders and selective export.

## Run locally

Install Python 3.14 and Edge or Chrome. Double-click Start_TomoSpace.cmd in the checkout and keep its console open. The launcher uses only the Python standard library and serves the UI on loopback. Use Browse at the top of the sidebar to select a working directory. Snapshot writes to Image/PNG, Image/TIFF, Image/JPEG or Image/WebP, measurements to Measure/, ROI files to ROI/ and edited volume copies to Volume/. Read [the Chinese manual](outputs/Manual.zh-CN.md).

Navigate uses a left control sidebar, central views and a persistent right manager. Both ROI and Measure have searchable folder trees with nested instances, drag-and-drop, inline rename and export checks. Use the folder row + for subfolders. Dragged rows preview in the destination until the green check or yellow rollback arrow is clicked. Ctrl/Cmd+Z undoes annotation edits and folder changes.

## Multiple tomograms

Select multiple files in Open MRC or pass file paths and patterns to the launcher. Relative paths use the caller's directory. Quoted glob patterns are expanded by Python. Gallery reads middle XY sections first and enables Summary as soon as the contact sheet is ready. Full volumes decode in a worker before View is enabled. Summary creates searchable A4 Word contact sheets in Summary/ with selectable entries and per-image scale bars. Oversized volumes use an 8-bit preview stack that preserves every Z slice and may reduce XY resolution. Navigate loads the active volume at full resolution.

    python TomoSpace.py "data/*/*.mrc"
    python3 TomoSpace.py "data/**/*.mrc"

Multi-file batches open Start. Enter an existing writable working directory or use Browse. Select rows with Ctrl/Cmd or Shift to stage voxel calibration, numbered aliases and binning. Double-click a name for individual editing. Confirm to enter Gallery. Aliases and calibration are session-only. Higher total bin factors must be integer multiples of the input factor. New MRC copies in Volume/ become active for the session. Use previous volume in Start to return to the source.

Confirm or switch from Start to Gallery, View or Summary to apply binning. Start optionally matches a SerialEM MDOC file or folder to original names. Verify estimates for cropped or anisotropic volumes. Edit Names supports literal field edits and indexed insertion. Desktop Open MRC and Browse retain paths for linking. Hold Shift while opening for browser-based file selection. Start saves the derived MRC in Volume/ and links sources and results under Volume/binN/. Windows privilege error 1314 falls back to same-volume hard links, which share file content. Link failures are reported without copying sources.

Click anywhere on a Gallery card to toggle it independently. Shift-click selects a range. View always previews selected volumes, including a single selection. Double-click a card to navigate directly without clearing other checks. Use the wheel to scroll XY/XZ/YZ, drag in 3D to rotate the maximum intensity projection, use 1 and 2 for previous and next, double Enter for Navigate, and Esc to return. Use Tomograms to reopen Gallery or revisit annotations during the session. Save models and export ROI and measurement records before closing the tab.

## Two Windows workstations

Clone the private repository once on each additional PC, into a new or empty folder. The clone need not use the same drive letter.

    git clone https://github.com/Zirui-Ye-CyoET/TomoSpace.git E:\GuiLab\AI_TomoSpace

Open that checkout as a Codex project. Read [AGENTS.md](AGENTS.md) and [HANDOFF.md](HANDOFF.md). Pull before starting and commit and push your work before switching PCs. Use one workstation at a time on main. Keep real volumes, annotations and credentials outside Git. Check the remote owner and repository before cloning.

## Browser checks

From the repository root, with Node.js 24 and desktop Edge installed, install the test dependency once and run the synthetic checks (model_io and tomograms also need Python on PATH).

    npm install --no-save --package-lock=false playwright@1.62.1
    node tests/mrc.cjs
    node tests/measurements.cjs
    node tests/regions.cjs
    node tests/crosshair.cjs
    node tests/virtual_crop.cjs
    node tests/display.cjs
    node tests/slicer.cjs
    node tests/zoom.cjs
    node tests/scroll.cjs
    node tests/model.cjs
    node tests/classify.cjs
    node tests/model_io.cjs
    node tests/tomograms.cjs

See [architecture](docs/ARCHITECTURE.md), [coordinate conventions](docs/COORDINATES.md), [limitations](docs/KNOWN_ISSUES.md), [history](CHANGELOG.md) and [roadmap](ROADMAP.md).

</details>
