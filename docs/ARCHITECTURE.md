# TomoSpace v0.7.0

## Build and test

Use Python 3.11+, Node 22.12+ and Edge. In the source directory run

    npm ci
    npm run build
    npm test
    python -m unittest discover -s tests
    npm run e2e
    npm run audit:legacy

Use TOMO_CHROMIUM for an alternate executable. If local file navigation is disabled, serve outputs via python -m http.server 8314 --bind 127.0.0.1 --directory outputs and set TOMO_PAGE to http://127.0.0.1:8314/TomoSpace.html. Tests that run the launcher allocate independent local ports and disposable roots. Set TOMO_BASELINE to a v0.3.0 HTML file for the projects.cjs compatibility run. Windows distribution requires library_store.py next to TomoSpace.py. The HTML remains a generated file.

## Added modules and data

- src/features/library.mjs implements pure slab padding, tag parsing, metadata matching and CSV escaping. src/legacy/18-library.js binds controls to the loaded session and serializes local catalog updates. The View and Navigate auto actions share the percentage pair. The raw profile stored by the worker is left intact.
- library_store.py owns SQLite, managed symlinks, path references and fixed-length calibration edits. Endpoints are local-only POST requests under /library/ using the existing host, origin, token and directory checks. Clients supply authorized input indices or catalog IDs. Each catalog is scoped to one work root. Use a single writer per workspace.
- The TSP2 table includes optional tags, library metadata, slabMargin and contentHash. The latter excludes only MRC bytes 40–51 when comparing against the same volume after calibration. Original full digests remain in place. The read-only snapshot view uses the same bounded parser and performs no MRC reads.
- Header edits check a previously observed file identity, stamp, mode, axis order, dimensions and data extent. XYZ spacing is in ångström. CELLA is encoded as float32 spacing times MX/MY/MZ in file byte order. A synced backup is written before the patch, then the complete 1024-byte header is read back. Undo checks the current header against the backed-up postimage. Writes are per file, with no cross-file transaction. Avoid concurrent external writers.
- desktop.py starts the personal launcher. remote.py, volume_source.py and browser_files.py support workspace browsing and on-demand slices. volume-api.js connects the browser shell to the analysis client. The XY toolbar owns the navigation guide switch. The View review dock is independent.

## v0.7.0

Explicit file imports render passive Start rows from the decoded TSP2 session before source resolution. Keep the active session separate until matching succeeds. Recent and recovery entries retain their saved page behavior. Library date renames use the project rename transaction scoped to one acquisition date. Date fields use ISO text independent of browser locale.

## Collections

Collections live in catalog.sqlite3 alongside cached grayscale thumbnails. Queries are re-evaluated on the current library. Visits, favorites, sampled signatures and per-volume checkpoints use optional metadata. The client requests visible thumbnails serially. Position restore checks file version and valid coordinates. The sample excludes mutable CELLA and does not establish byte equality. Batch relinking validates the full plan before creating references and committing path changes. Previous saved project files are independent.

VolumeAPI retries interrupted idempotent reads. The browser limits timing history to 500 samples. A tab-scoped review draft supplements the normal SQLite commit. The Windows launcher reissues SSH only on exit 255, up to three times. It does not recover the old browser session.

## Annotation runtime

src/features/annotations.mjs owns voxel-center geometry, IDs, six-neighbor operations and rotations. The 16-picking, 16-segments and 16-structures adapters bind the UI. Original center arrays keep compatibility with the renderer. Each item has one parallel record, transferred alongside geometry during classification. Native v1 imports acquire IDs. Version 2 and TSP2 preserve records. The history router compares model checkpoints and image revisions.

The directed export targets the PEET 1.19 stalkInit conventions. See https://bio3d.colorado.edu/ftp/PEET/man/html/man1/stalkInit.1.html . Geometry tests reconstruct Y-axis rotations. End-to-end testing with PEET is outstanding. No PEET binary or third-party source is bundled.
