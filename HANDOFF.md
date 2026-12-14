# Handoff · v0.1.10

First tracked baseline. The HTML client and launcher are the working implementation. Earlier iterations are summarized in CHANGELOG.md and have no separate Git commits. Both development PCs run Windows.

## Start a session
Check git status -sb and git remote -v. If origin is configured and the working tree is clean, run git pull --ff-only. Read AGENTS.md and the latest commits. Check for unpushed work on the previous PC.

## Current state
ROI and Measure have separate folder trees, checkbox scopes and confirmation dialogs. Only checked items in scope participate in batch export. Demo data is built in. The three tests use generated data and Edge. Do not expect lab data or chat history to travel with the repository.

## Next
Verify the launcher on the second PC and run the test commands in README.md. No feature refactor is in progress. See ROADMAP.md for proposed work.

## End a session
Record changes, test results and remaining tasks here. Inspect git diff --cached before committing. After pushing, verify git status -sb and compare the current commit with origin/main.
