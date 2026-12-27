---
name: commit-pr-standard
description: Use when committing/opening a PR. Enforces commit/PR rules.
---

# Commit and PR standard

Read `references/commit-and-pr-standard.md`. Run from the repo root.

1. Do nothing until the user asks to commit, push, open a PR or merge.
2. `git fetch`, then work on `type/short-english-kebab` off `origin/main`.
3. `python3 .agents/skills/commit-pr-standard/scripts/lint_git_msg.py --range origin/main..HEAD`
4. PR: write the body from `templates/pr-body-standard.md` to a scratch file, lint the title with `--title`, then `gh pr create --body-file`.
5. `python3 .agents/skills/commit-pr-standard/scripts/lint_git_msg.py --pr <n>`

Every lint run must exit 0. No agent attribution, no Co-Authored-By; the user's git identity only.
