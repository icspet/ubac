---

name: next-task
description: Pick the next open Ubac backlog issue (or the one given), have the creator agent build it as one PR, then have the reviewer agent review it. Use when Alex says "next task", "següent tasca", or names an issue to build.
argument-hint: "[issue number]"
---

Run one backlog item end to end. Keep it to one issue per run so it fits in a Claude Pro window.

1. Choose the issue:
   - If `$ARGUMENTS` has a number, use it.
   - Otherwise: `gh issue list --label backlog --state open --json number,title,labels --limit 50`
     and take the lowest task id whose `blocked-by` issues are all closed and that has no open PR
     (`gh pr list --search "N in:body"`). Prefer issues labelled `ready`.
2. Tell Alex in one line which issue you are taking and why.
3. Delegate to the `creator` subagent with the issue number. Wait for its PR URL.
4. Wait for CI: `gh pr checks <PR> --watch --fail-fast`. If it fails, send the failure back to the
   creator once; if it fails again, stop and report.
5. Delegate to the `reviewer` subagent with the PR number.
6. If the review says `Needs changes`, send the blocking findings to the creator once, then run the
   reviewer again. Never loop more than once.
7. Report to Alex in Catalan: PR link, what changed, review verdict, what to look at before merging.
