# Handoff · v0.1.11-dev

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
