---
name: next-task
description: Pick the next open Ubac card (a parent issue with sub-issues) or the issue given, have the creator agent build it as one PR, then review it by risk. Use when Alex says "next task", "següent tasca", or names an issue to build.
argument-hint: "[issue number]"
---

Run one card end to end: a parent issue whose sub-issues are its tasks, built as one PR. Subagents
run on Sonnet (`model: sonnet`).

1. Choose the issue:
   - If `$ARGUMENTS` has a number, use it.
   - Otherwise: `gh issue list --label backlog --state open --json number,title,labels --limit 50`
     and take the first card (label `card`) whose `blocked-by` issues are all closed and that has no open PR
     (`gh pr list --search "N in:body"`). Prefer issues labelled `ready`.
2. Tell Alex in one line which issue you are taking and why. Move the card and its sub-issues to
   `In Progress` on the board (see "Project board" below).
3. Ask Alex the card's open product questions in one message before building. Then delegate to
   the `creator` subagent with the card number. Wait for its PR URL.
4. The PR is a draft. Wait for its short CI: `gh pr checks <PR> --watch --fail-fast`. If it fails, send the failure back to the
   creator once; if it fails again, stop and report.
5. Review by risk (`CLAUDE.md`): an Opus review for safety copy, slope or avalanche data and
   security; the `reviewer` subagent for other code; no reviewer for docs-only or test-only PRs.
6. If the review says `Needs changes`, send the blocking findings to the creator once, then run the
   reviewer again. Never loop more than once.
7. With the review's fixes in, update the baselines if the UI changed (`update-screenshots`), then
   `gh pr ready <PR>` and wait for the full run with `gh pr checks <PR> --watch --fail-fast`. To push
   more fixes, go back to draft first (`gh pr ready <PR> --undo`).
8. Report to Alex in Catalan: PR link, what changed, review verdict, what to look at before merging.

## Project board

The backlog lives on the private GitHub Project "Ubac backlog" (`icspet`, project number 2). The
web workflows add `backlog` issues and move closed ones to `Done`; this skill sets `In Progress`.
For each issue number `N`:

```sh
ITEM=$(gh project item-add 2 --owner icspet --url https://github.com/icspet/ubac/issues/N --format json -q .id)
gh project item-edit --project-id PVT_kwHOBJjDXs4Bwg1w --id "$ITEM" --field-id PVTSSF_lAHOBJjDXs4Bwg1wzhuczzc --single-select-option-id 47fc9ee4
```

If those ids stop working, read them again with `gh project field-list 2 --owner icspet --format
json` (field `Status`, option `In Progress`). `item-add` returns the existing item when the issue
is already there. If the token lacks the `project` scope, tell Alex to run `gh auth refresh -s
project` and go on.
