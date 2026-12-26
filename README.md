# TomoSpace v0.9.5

Browse cryo-electron tomograms, review image quality and trace structures from a Windows browser connected to a Linux workstation.

## Downloads

| File | Use |
| --- | --- |
| [Workstation ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.9.5/TomoSpace-v0.9.5-Workstation.zip) | Linux server and Windows client |
| [Filament workflow guide (PDF)](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.9.5/TomoSpace_v0.9.5_Filament_Workflow_Guide.pdf) | Picking, resampling and review |
| [SHA-256 checksums](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/download/v0.9.5/SHA256SUMS-v0.9.5.txt) | Verify downloaded files |
| [Source archive (ZIP)](https://github.com/Zirui-Ye-CyoET/TomoSpace/archive/7519d13d8965cc6df3bb33fc714f022c595a5857.zip) | Exact source snapshot from the supplied archive |

[Release](https://github.com/Zirui-Ye-CyoET/TomoSpace/releases/tag/v0.9.5) · [Source branch](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.9.5) · [Chinese manual](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.5/guides/TomoSpace-v0.9.5-zh.md) · [Changelog](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.9.5/CHANGELOG.md)

**Source note.** The original GitHub release tag points to an earlier homepage commit. Use the source archive above for v0.9.5. GitHub’s automatic source links on the release page still follow the original tag.

## What changed

- Sample an entire filament object with **Sample all** and keep tube IDs, track lengths and direction vectors.
- Review filament poses in **RELION · STA** and exchange helical metadata with RELION 5.
- Stream local subvolumes for orthogonal thumbnails and projections. Gallery keeps the selected lane when switching variants, and the app remembers the selected theme.

## Earlier versions

[Previous downloads (v0.8.6)](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/main/DOWNLOADS-v0.8.6.md) · [v0.8.7 source](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.7)

## Working with this snapshot

The running client uses `outputs/TomoSpace.html` and [frontend modules](outputs/modules/). The older `npm run build` pipeline overwrites the modular entry point. Run it only in a separate working copy.

Run `sh build-server.sh` from the source root to package the Linux server. Extract the resulting archive in a separate directory before running the installer. Back up projects and stop previous services before upgrading.

For unit tests run `npm ci` and `npm test`. At import, 46 of 47 JavaScript tests passed. The queue test expected two concurrent foreground requests and observed four.
