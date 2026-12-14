# TomoSpace development

- Read HANDOFF.md and inspect git status before editing. Discuss in Chinese, keep UI in English, maintain the Chinese manual.
- The live client is outputs/TomoSpace.html. Edit it directly. Do not regenerate from old work scripts. Retain IMOD-style interaction and avoid napari.
- Preserve the current launcher and relative paths across Windows computers. Keep source MRCs read-only except the explicit confirmed header-write command.
- Use synthetic data in tests. Never stage real volumes, annotations, exports, credentials or local configuration. Stage named files and inspect the staged diff before committing.
- Run the relevant tests in README.md. At each handoff update HANDOFF.md with changes, verification, blockers and next steps. Update CHANGELOG.md for releases.
- Pull with --ff-only on a clean tree. If histories diverge, preserve both sides and inspect before resolving. Never force push to synchronize computers.
