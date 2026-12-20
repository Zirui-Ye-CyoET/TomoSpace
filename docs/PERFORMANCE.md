# v0.6.5 synthetic slice-browser check

Linux Chromium, software graphics, 35 ms emulated latency, 12.5 MB/s each direction. Each logical 1024 x 1024 x 512 Float32 MRC has a synthetic central plane and sparse backing. Each run included a burst of 22 scroll inputs, axis and volume changes, then 24 individual steps in Preview 512. No full-volume request occurred. Times are milliseconds, measured once per size.

| Volumes | Navigation through first slice | First selection to draw | Scroll p95 | Draw samples |
|---:|---:|---:|---:|---:|
|10|683|151.6|104.2|38|
|30|980|243.6|144.8|38|
|50|697|159.4|97.6|38|

The first slice transferred 1 MiB and idle prefetch brought this to 1.75 MiB. The burst showed 11, 12 and 12 distinct positions, respectively. Navigation includes startup and the automated Continue click. Scroll timing measures the first drawn result of a request, including intermediate previews, excluding canceled requests without a draw. These results do not establish 30 FPS, sub-100 ms latency across loads or GPFS performance.

Reproduce after installing dependencies and building. On Linux run TOMO_BATCH=50 TOMO_CHROMIUM=/usr/bin/chromium node -r ./scripts/browser.cjs tests/remote.cjs. Substitute 10 or 30. Use a filesystem with sparse file support. For real hardware compare cold and warm sessions and export the Performance report.
