# TomoSpace v0.5.8 handoff

The windows/v0.5.8 branch carries the personal desktop and Linux workspace. The earlier HPC preview remains in Git history. Edit src and use the checked-in build tooling to refresh outputs/TomoSpace.html. Keep the standalone client and both delivery packages aligned. All shipped UI and documentation are in English. Preserve user-supplied Unicode text.

The guide switch belongs to the XY toolbar in src/legacy/02-edit.js. The View dock uses a separate control. Check tests/workbench.cjs for toolbar placement, pointer and keyboard behavior, project renaming, QC synchronization and restore. The English distribution test scans product text without reading user projects.

Verified on Linux using synthetic volumes, Python, Node and Chromium. Suites covered workbench, workspace, remote, review, tomograms, library, welcome, start-desktop, day1 and projects. Also checked the clean source build against the desktop and server client. No physical Windows laptop, lab workstation, actual shared storage or real data benchmark was available.

Next run the same workflow on real Windows and Ubuntu hardware. Record first usable slice time, p95 interaction latency and peak memory for 10, 30 and 50 volumes. Test interrupted sessions, relinking and QC recovery before enabling shared editing.
