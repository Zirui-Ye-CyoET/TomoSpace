# TomoSpace v0.8.6 downloads

| Setup | Download | Getting started |
| --- | --- | --- |
| Windows browser + Linux workstation | [Workstation ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Workstation.zip) | Includes the Linux installer, Windows SSH Bridge and Chinese manual. |
| Local Windows desktop | [Desktop ZIP](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Desktop.zip) | Extract the folder and run `Start_TomoSpace.cmd`. |
| Linux server only | [Server archive](https://github.com/Zirui-Ye-CyoET/TomoSpace/raw/85c90a3e329cdc4bf10942b603ed46edc09f4b59/packages/TomoSpace-v0.8.6-Server.tar.gz) | Extract and run `sudo bash install-system.sh` for shared installation. Run TomoSpace as a regular user. |
| Development | [Source archive](https://github.com/Zirui-Ye-CyoET/TomoSpace/archive/85c90a3e329cdc4bf10942b603ed46edc09f4b59.tar.gz) | See the [build instructions](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/README.md). |

[Chinese user guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/guides/TomoSpace-v0.8.6-zh.md) · [English field guide](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/outputs/Manual.md) · [Release notes](https://github.com/Zirui-Ye-CyoET/TomoSpace/blob/linux/v0.8.6/CHANGELOG.md)

[Validation run](https://github.com/Zirui-Ye-CyoET/TomoSpace/actions/runs/51273214279) · [Checksums](SHA256SUMS-v0.8.6.txt)


## Linux workstation with Windows Bridge

1. Save the project and disconnect the old Windows Bridge. Extract the workstation ZIP and upload its server archive to your account on Ubuntu.
2. Install the shared launcher once using the commands below. FFmpeg enables MP4 and MKV, g++ builds the CPU renderer. For optional GPU support make nvcc available before running the installer.
3. Reconnect from Windows with the included Bridge. Launch as a normal user in your data folder. Keep Download originals off for streaming review.

```bash
sudo apt-get install python3-numpy g++ ffmpeg
mkdir -p ~/TomoSpace-install-0.8.6
cd ~/TomoSpace-install-0.8.6
tar xzf ~/TomoSpace-v0.8.6-Server.tar.gz
sudo bash install-system.sh
/usr/local/bin/tomospace --check
```

## Validation

One synthetic 1024 × 1024 × 512 Float32 file, dense 2 GiB, with simulated Chromium network conditions of 355 Mbps down and 15 ms latency. First View took 461 ms from Add. Playback advanced at about 20 FPS over 60 XY frames in each of View and Navigate Stream. This test measured frame advancement after initial buffering on a CI host. It did not measure physical screen refresh, GPU rotation, the actual storage array or SSH latency. Full analysis still uses client memory.

[Earlier version v0.8.2](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.2) · [Package history](https://github.com/Zirui-Ye-CyoET/TomoSpace/tree/linux/v0.8.6/packages)
