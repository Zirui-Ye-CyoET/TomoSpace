# TomoSpace architecture

The application source is outputs/TomoSpace.html and its ordered modules. The desktop and workstation serve the same files. remote.html owns the Bridge session and embeds the client. Both use 02-api.js. Run npm run build to verify script order, syntax, references and version consistency. It stages dist/outputs and never regenerates the client. Change VERSION first, then run npm run version:sync. The npm version uses the prerelease spelling 0.9.5-b.

## Ownership

- 01-science provides MRC parsing and decoding for the main thread, workers and unit tests. 03-runtime owns workspace state, project history, preview tasks, annotation operations and shared feature factories. 03-bindings connects them to the classic scripts.
- 04 and 05 own navigation and plane rendering. 06 owns Start, Gallery, View and QC. 07 separates geometry, review, picking, cleaning, membrane, segmentation and interchange. Keep numerical helpers independent of the UI in 07-analysis.
- 08 restores project state. 09 manages the library. 10 handles variants, comparison, streaming, local boxes, jobs and particle overview. 11 schedules cinema and export. 12 routes the shell.
- remote.py validates requests, manages mapped volumes and serves slices, bounded boxes and sparse points. cinema.py handles runs, ray rendering and movies. The system installer builds volume_ray.cpp when supported.

## Invariants

Cache entries depend on input identity and version. Ordered playback protects the upcoming sequence from eviction within the configured byte budget. Requests may finish out of order. A late frame stalls playback. Adaptive orthogonal playback preserves spatial dimensions and quantizes display values. Original in View transfers float values. A preview must never substitute for quantitative source samples.

Map review accepts aligned original grids only. Confirm geometry independently in Compare. Candidate selections expire when edits, grids or scope change. Deletion history belongs to one project and workspace and is cleared on reload. Keep old .tsp and transform files for recovery. Only the confirmed header command may edit original data.

## Remaining work

Classic scripts still share global state, particularly across Gallery, Library and Navigate. Isolate those dependencies incrementally with browser regression coverage. Measure sustained memory and latency on real SSH and CUDA hardware. Validate external coordinate and orientation conventions separately.

## Session contract (0.10.0)

Workspace.snapshot() reads the active dataset, review position, route and session status through one live adapter. Volumes and annotations stay with their owners. ProjectState serializes recovery and manual writes, coalesces recovery requests and publishes lifecycle changes. A workspace activation invalidates queued operations and deletion closures. Only the captured revision is acknowledged. The old projectBusy signal is a read-only adapter.

08-project-io owns capture and restore. The TSP2 graph stays at schema 1. Application, annotation and coordinate versions are independent metadata. A server response binds the read revision to the directory and filename. session_store serializes checks and replacement under a filesystem lock. Native HTTPS forwards X-Revision. An unbound edit cannot replace an existing file. Conflicts return 409. Library renames take the same lock and update the active token. These guarantees do not apply to writes made by unrelated programs or to other stores.
