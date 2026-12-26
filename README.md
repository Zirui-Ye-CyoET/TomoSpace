# TomoSpace v0.9.1a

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
- **Original coordinates** are used for derived particle exports through RELION · STA. QC, bookmarks and Model follow the volume. Returning to Original adds projected copies of derived regions, measurements and active segmentation layers. Rotated boxes use enclosing bounds, rectangle measurements use the diagonal and masks use nearest-neighbor sampling. Keep the source version for exact edits and history.
- **Linux** creates TomoSpace/ in the calling directory on launch. Use a writable personal directory. An explicit workspace overrides this default. Installation and connecting the Bridge do not create a visible project folder.
- **Start** supports Delete on selected rows and immediate Undo. Files stay on disk. Save important unsaved work before removing rows.

**Existing Bin4 volumes** — For an existing Bin4 volume, set Input × to 4 and leave Target × empty or set it to 4. The original grid remains available for leveling in View and Navigate, including in saved v0.7.8 projects. Use the original grid for volumes resampled in TomoSpace.

A personal cryo-ET workspace for MRC browsing, multi-volume review, QC and detailed inspection. Start with the [field guide](outputs/Manual.md).

## Resume a project

Use **Import Project → Choose server .tsp…** over SSH. Select a Linux workspace and click **Done**. Use **Locate on server…** to reconnect moved volumes.

## Optional full-volume caching

Enable **Download originals** to queue streaming originals (16 MiB or larger) one by one on import. View and Navigate reuse decoded data. **Ready** means decoded, **Cached** means the browser can decode the local file again without another whole-volume transfer. The 16 GiB default is a decoded cache target, excluding active tools, previews and browser file storage. Reduce it on smaller computers. Leave downloads off for slice-only work. Refreshing the tab or reopening the project starts a new cache session.

[Chinese manual](guides/TomoSpace-v0.9.1a-zh.md) · [Packages](packages)

## Windows

Extract the Desktop ZIP to a writable folder. Install 64-bit Python 3.11 or 3.12 and use a current Edge or Chrome browser. Run Start_TomoSpace.cmd. If NumPy is missing, the launcher offers an isolated environment. Try_Demo.cmd uses synthetic data in the Desktop ZIP. In a source checkout, first run python scripts/demo.py to generate examples.

## Linux

See the Workstation CLI section of outputs/Manual.md for the system installer, Windows tray bridge and folder queue. Use sudo bash install-system.sh from the extracted Server archive for shared deployment. Run the service as your own account.

For a local desktop, run sh install.sh from the source tree and launch ~/.local/bin/tomospace. Use Python 3.11 with NumPy. No root access is needed.

For remote use, extract the Server archive into an empty private directory. Run bash setup.sh /absolute/path/to/data and then sh start.sh 8765. From your computer, forward the port using ssh -N -L 127.0.0.1:8765:127.0.0.1:8765 user@server. Open the printed session URL locally. Keep both terminals open. Do not publish the port or share session links. Choose only data roots you intend to browse.

## Development

Use Node 22.12+ and Python with NumPy. Edit src and build the current standalone client with npm ci and npm run build. Run npm test, npm run audit:legacy and python -m unittest discover -s tests. For integration checks set TOMO_CHROMIUM to a Chromium binary and run node -r ./scripts/browser.cjs tests/workbench.cjs after generating examples. See [architecture](docs/ARCHITECTURE.md) in the source package.

Use a single writer per workspace. The catalog references original files. Explicit calibration writes can modify source headers. Keep independent backups. This release is intended for lab evaluation.

## Upgrading from v0.5.8

Back up the full workspace and stop earlier instances. Extract this version separately. Reuse the same working directory and original data paths. In Library > Source tools run Check duplicates once while old files are online to enable sampled relinking. Keep older backups separate. No automatic deletion or consolidation is performed.

For Windows SSH use Configure.cmd and TomoSpace.cmd from the Desktop archive. Use the remote server archive in a separate private workspace. The Windows launcher opens a fresh session after a transport failure. Saved work persists in the selected workspace. Do not share session URLs.
