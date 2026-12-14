# Handoff · v0.1.11-dev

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
