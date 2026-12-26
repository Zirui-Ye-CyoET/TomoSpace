# TomoSpace v0.9.1a Frontend Modules

| File | Responsibility |
|---|---|
| `00-styles.css` | All workspace, topbar, gallery, view, navigate, library, and modal styles |
| `01-science.js` | MRC header parser, voxel math, origin/coordinate transforms (`Science`) |
| `02-volume-api-welcome.js` | `VolumeAPI` HTTP client, Welcome screen, folder browser, `.tsp` project picker |
| `03-runtime.js` | WebGL2 shaders, 3D camera, planes/overlays/review runtime helpers (`Runtime`) |
| `04-navigate-core.js` | Navigate core state, Items Management (ROI/Measure/Bookmarks/Selections), 3D scene & server raycaster |
| `05-slicer-filters.js` | Image filters, streaming `imageFor` / `flipStreamPlane`, Oblique Slicer |
| `06-gallery-view-qc.js` | Gallery grid, View single-slice & Rapid QC, Start batch table |
| `07-model-segment.js` | 3D Model (Particle/Filament/Membrane), Segmentation, Lamella Leveling |
| `08-project-io.js` | `.tsp` v2 save/load, serialized Recovery copy, RELION/STA export |
| `09-library.js` | Project Library table, Shift-select, smart filters, tags & batch actions |
| `10-streaming-queue.js` | Server streaming slice/profile/3D client, Background tasks desk |
| `11-compare-cinema.js` | Compare 4-panel, `◎ Particles` window, Movie playback & export |
| `12-shell-router.js` | Unified Single Top-Bar Router, Back history, Library `Del` & Input Router |
