# Annotation redesign

Design record based on v0.6.7. This is a backlog and acceptance contract. No release number is assigned.

## Implementation order

1. Refactor Segment and Model together behind one annotation workspace. Preserve current tools and migrate saved work before adding picking features. Keep Selection as a temporary spatial scope. Allow multiple overlays and one active editing tool. Use one collapsible tree with visibility, locking, filter, rename and counts. Preserve IMOD controls, pinning, Slicer, panel shortcuts and separate overlay visibility.
2. Deliver the [particle interaction contract](PARTICLE-PICKING.md) first. Both picking modes must work without a segmentation.
3. Add particle review and associations, then filament and membrane editors, reversible conversions and spatial queries. Scope each release independently. Keep Windows integrated graphics and Linux CPU use as baseline targets.

## Shared foundation and migration gates

- Stable IDs for volumes, objects, labels, instances and relations. Separate display names, selection, review status and geometry. Store measured inputs, generated results, provenance, settings and source revision independently. A stale dependency requests review and never silently replaces manual edits.
- Define one reference grid per source and reversible transforms for display binning, voxel centers, crop offsets, axis mapping, origins and oblique views. Compute physical distances from calibrated spacing. Preserve original coordinates when recalibrating and flag invalid physical measurements. Reject ambiguous cross-volume edits.
- Use one transactional undo/redo history per volume. Cancel pending previews separately. Track changes, autosave committed edits, recover after interruption, and isolate documents when switching volumes. Preserve source MRCs.
- Replace the 32-label coupling and whole JSON payload limits incrementally. Evaluate sparse 64-cube chunks, per-chunk dirty tracking, bit masks, instance IDs, bounded caches, lazy meshes and a worker queue with cancellation. Profile on 1024 x 1024 x 512 volumes. Never allocate a dense map per label by default.
- Plan an Annotation directory keyed by stable volume ID with manifest, models, segments, relations and revision history. Keep rebuildable caches separate. Keep TSP references portable with a collect-and-verify operation. Retain readable legacy TSP2, labels JSON, model JSON, IMOD and STAR inputs. Test lost links, old backups and interrupted writes before switching storage.
- Refactor existing segmentation and model features behind adapters. Verify legacy brush, mask interpolation, model editing, selection and exports on synthetic fixtures before retiring any old paths. Check landmarks across all planes, anisotropic grids, binning and ROI round trips.

## Segment backlog

- Semantic and instance labels. Brush, eraser, lasso, polygon, fill and picker in orthogonal and oblique slices. Planar, spherical and slab brushes with physical units, transparency, density constraints, protect/overwrite/overlap policies and locked-label safeguards.
- Editable key slices, timeline navigation, adjacent copy, signed-distance gap previews, promote to manual, local recomputation, protect confirmed contours and flag split/merge ambiguity. Retain the existing interpolation algorithm as a baseline.
- Assisted previews for thresholds, local thresholds, seeded growing, connected components, watershed and edge guidance. Refine with dilation, erosion, opening, closing, hole filling, smoothing, size filters, largest component, split, merge, union, intersection, difference and inversion. Preview, inspect and apply or cancel within the chosen ROI. Export masks and retain editable labels.

## Model and interoperation backlog

- Particles with local orthogonal previews, physical spheres, circles, points and crosses, slice intersection, center-only or depth-faded projection, distance warnings, optional centering and depth lock. Particle Gallery with batch review, navigation, import QC and accepted-only export.
- Filaments with editable sparse controls, linear, centripetal Catmull-Rom and B-spline curves, extend, insert, split, join, reverse, variable radius, lengths, curvature, tangent, cross sections, straightening and arc-length sampling with end offsets. Preserve parent ID and unknown axial roll.
- Open and closed membranes with point, freehand and spline contours. Start with parallel planes. Add mesh inspection, wireframe, local editing, simplification, consistent normals, flipping, offsets, area and surface sampling. Require valid closed geometry for inside/outside and volume.
- Conversions always produce inspectable derivatives. Particles to approximate spheres, individual or combined masks and distances. Components to candidate centers by centroid, weighted centroid, bounding box or interior point with containment checks. Curves to solid/hollow tubes or centerlines. Tubular masks to reviewed skeletons and branches. Surfaces to shells, interiors, bands and distance fields. Distinguish a membrane mid-surface from the two boundaries of a thick mask.
- Link particles optionally to surfaces and curves with signed side, distance, local direction or arc position. Preserve measured coordinates. Saved dynamic queries for containment, proximity, distance range and intersection, with highlight, grouping and export.
