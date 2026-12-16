# Release history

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
