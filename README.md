# TomoSpace v0.7.2

A personal cryo-ET workspace for MRC browsing, multi-volume review, QC and detailed inspection. Start with the [field guide](outputs/Manual.md).

## Windows

Extract the Desktop ZIP to a writable folder. Install 64-bit Python 3.11 or 3.12 and use a current Edge or Chrome browser. Run Start_TomoSpace.cmd. If NumPy is missing, the launcher offers an isolated environment. Try_Demo.cmd uses synthetic data in the Desktop ZIP. In a source checkout, first run python scripts/demo.py to generate examples.

## Linux

For workstation CLI access, extract the Server archive as your own user. Activate the desired environment and run bash install-cli.sh /absolute/data/folder. Add ~/.local/bin to PATH. On Windows keep TomoSpace-Bridge.cmd open while running tomospace from any SSH shell on that same host and account. Run tomospace for Start, tomospace *.mrc for Navigate, or tomospace --slices *.mrc for slice streaming. Use only one editor per project.

For a local desktop, run sh install.sh from the source tree and launch ~/.local/bin/tomospace. Use Python 3.11 with NumPy. No root access is needed.

For remote use, extract the Server archive into an empty private directory. Run bash setup.sh /absolute/path/to/data and then sh start.sh 8765. From your computer, forward the port using ssh -N -L 127.0.0.1:8765:127.0.0.1:8765 user@server. Open the printed session URL locally. Keep both terminals open. Do not publish the port or share session links. Choose only data roots you intend to browse.

## Development

Use Node 22.12+ and Python with NumPy. Edit src and build the current standalone client with npm ci and npm run build. Run npm test, npm run audit:legacy and python -m unittest discover -s tests. For integration checks set TOMO_CHROMIUM to a Chromium binary and run node -r ./scripts/browser.cjs tests/workbench.cjs after generating examples. See [architecture](docs/ARCHITECTURE.md) in the source package.

Use a single writer per workspace. The catalog references original files. Explicit calibration writes can modify source headers. Keep independent backups. This release is intended for lab evaluation.

## Upgrading from v0.5.8

Back up the full workspace and stop earlier instances. Extract this version separately. Reuse the same working directory and original data paths. In Library > Source tools run Check duplicates once while old files are online to enable sampled relinking. Keep older backups separate. No automatic deletion or consolidation is performed.

For Windows SSH use Configure.cmd and TomoSpace.cmd from the Desktop archive. Use the remote server archive in a separate private workspace. The Windows launcher opens a fresh session after a transport failure. Saved work persists in the selected workspace. Do not share session URLs.
