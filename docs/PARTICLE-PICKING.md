# Particle picking contract

Design only. The first Model workflow following the shared [Annotation refactor](ANNOTATION.md).

## One object, two input modes

Remember the last input mode per object. Store the actual mode per particle. No required segmentation, global toggle or confirmation dialog. Mode changes affect future picks only. Display the active instruction beside the cursor and the completed count in the toolbar.

| Mode | First placement | Second placement | Committed instance |
| --- | --- | --- | --- |
| Center only | Pick center | None | One center, orientation unknown |
| Tail → Head | Anchor tail | Pick head | One directed axis, two endpoints and a derived center |

Use the existing middle-button add gesture and optional continuous left-click picking. Preserve navigation, wheel slicing, zoom and Slicer between placements. Capture each endpoint in source 3D at its own plane and depth. Display a hollow tail, preview arrow, center cross and distinct arrowhead. Ghost off-plane points with depth. Block placement from ambiguous depth projections. Do not auto-jump slices on the first click.

After the second placement, select the finished particle and immediately prompt for the next tail. Allow identical projected coordinates at different depths. Reject coincident 3D endpoints and keep the pending tail. Escape cancels a pending tail. Undo first cancels a draft or otherwise removes one complete edit. Never count, save or export a half-pair. Clear drafts on tool, object or volume change. Offer Flip for one or selected instances, endpoint adjustment with live center updates, and rigid translation by moving the center. Warn about nearby centers without merging them.

## Geometry and persistence

The old native validator in src/features/model.mjs requires one point per particle. ROI and STAR paths consume the first point. Replace this assumption at a versioned adapter boundary. Treat old single points as center-only. Preserve explicit orientation metadata separately if available. Never infer pairs by grouping adjacent particles.

Use stable IDs and named tail/head fields. Start with the exact midpoint, preserving fractions, and the physical tail-to-head unit vector. Keep any later extraction offset separate. Two endpoints leave axial roll unknown. Center-only has no axis or angles. A membrane overlay can stay visible and locked. Any later normal suggestion requires explicit user acceptance.

## Export contract

One Export action with a remembered preset. Generic CSV contains volume and particle IDs, mode, named coordinates, units, basis and direction status. Keep unknowns empty. Write one row per complete particle. Export center-only records as centers without invented Euler angles. For mixed selections show included and excluded counts before a directed export.

The [PEET stalkInit manual](https://bio3d.colorado.edu/ftp/PEET/man/html/man1/stalkInit.1.html) describes head first, tail second by default, a Y-axis reference by default or a reference particle, and randomized axial rotation by default. Map named endpoints to the selected file convention once. Avoid double reversal. Separate measured direction from initialized roll. Record reference, polarity, roll policy and software version in the export receipt.

Target PEET package with paired contours, head, centroid and tail models, initial motive-list CSV and an ID-to-row mapping. Keep generic Euler tables separate from PEET motive lists. Verify against the installed PEET version and known synthetic reference output before advertising compatibility. Compare transformed axes and rotations, row order, coordinates, units and origin. Include a deterministic nonrandom fixture and an explicit randomized-policy test.

## Acceptance examples

- Tail (10,20,4), head (14,20,7) yield one particle centered at (12,20,5.5). Flip reverses direction and preserves center and ID. With spacing (1,1,2) the physical displacement is (4,0,6).
- A tail on one slice and a head on another work even at equal XY. A canceled pair leaves counts and exports unchanged. One undo removes the pair and redo restores it with the same ID.
- One center-only click adds one particle. Save, reopen and export keep orientation unknown. A mixed object with one pair and one center yields two centers and one directed record.
- Recheck after ROI crop, binning changes, Slicer editing and legacy project import. Validate that view changes do not move previously recorded coordinates.
