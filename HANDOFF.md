# TomoSpace v0.6.6

Branch windows/v0.6.6 builds from v0.6.5. Session fields are optional TSP2 additions. Source references are issued by the launcher. Previous volumes are verified on demand. Keep Project/.recovery in backups. Legacy backups remain at their original locations. Test the restore path using start-desktop.cjs, projects.cjs and workbench.cjs. The review test checks actual DOCX image bytes, pinning and shortcuts. Run tests/day1.cjs for browser controls. Native browser windows may intercept Ctrl+T. Validate on real Windows hardware and laboratory data before broad deployment.

# TomoSpace v0.6.5

Branch windows/v0.6.5 extends v0.5.8. Keep the app and packaged manual English. The standalone Chinese guide is in guides, outside runtime packages. Build the single client with npm run build from src and volume-api.js. Run npm test, npm run audit:legacy and python3 -m unittest discover -s tests. Check workspace and browser tests with the fresh server archive. Keep user workspaces, profile files and credentials out of Git.

Updated the slicing client, saved QC retries, SSH launcher and per-source checkpoints. Library 2.0 adds saved queries, favorites, visits, batch progress, visible thumbnail caching, sampled duplicate candidates and guarded batch relinking. Tests cover query persistence, changed source rejection, connection interruption, position restore and viewing after rename. Synthetic results and limitations are in docs/PERFORMANCE.md.

Next verify Windows SSH with an actual disconnect and test dense MRC files on lab storage. Focus on high-percentile scrolling, peak memory, preview quality and reproducible cross-tool coordinates. Use one writer per workspace.
