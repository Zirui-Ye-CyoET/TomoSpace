# TomoSpace

Cryo-ET volume viewer for Windows. The v0.1.10 baseline includes linked orthogonal views, ROI cropping, measurement folders and selective export.

## Run locally

Install Python 3.14 and Edge or Chrome. Double-click Start_TomoSpace.cmd in the checkout and keep its console open. The launcher uses only the Python standard library and serves the UI on loopback. Use Browse to choose a separate local output directory. Read [the Chinese manual](outputs/Manual.zh-CN.md).

## Two Windows workstations

Clone the private repository once on each additional PC, into a new or empty folder. The clone need not use the same drive letter.

    git clone https://github.com/Zirui-Ye-CyoET/TomoSpace.git E:\GuiLab\AI_TomoSpace

Open that checkout as a Codex project. Read [AGENTS.md](AGENTS.md) and [HANDOFF.md](HANDOFF.md). Pull before starting and commit and push your work before switching PCs. Use one workstation at a time on main. Keep real volumes, annotations and credentials outside Git. Check the remote owner and repository before cloning.

## Browser checks

From the repository root, with Node.js 24 and desktop Edge installed, install the test dependency once and run the three synthetic checks.

    npm install --no-save --package-lock=false playwright@1.62.1
    node tests/mrc.cjs
    node tests/measurements.cjs
    node tests/regions.cjs

See [architecture](docs/ARCHITECTURE.md), [coordinate conventions](docs/COORDINATES.md), [limitations](docs/KNOWN_ISSUES.md), [history](CHANGELOG.md) and [roadmap](ROADMAP.md).
