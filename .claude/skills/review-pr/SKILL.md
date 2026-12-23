---
name: review-pr
description: Review a Ubac pull request with the read-only Sonnet reviewer agent. Use when Alex asks to review a PR or after a PR is opened by hand.
argument-hint: "<PR number>"
---

Delegate to the `reviewer` subagent with PR `$ARGUMENTS`. When it finishes, give Alex the verdict
and the blocking findings in two or three lines, in Catalan, with the PR link. The PR stays a draft
until the fixes and the baselines are in; then `gh pr ready` starts the full CI run.
