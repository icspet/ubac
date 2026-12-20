---
name: backlog-sync
description: Turn the tasks of a Spec Kit feature (specs/NNN-name/tasks.md) into GitHub issues on the Ubac backlog, without duplicates. Use after /speckit-tasks, or when Alex says "generate the backlog" or "crea les issues".
argument-hint: "[specs/NNN-name]"
---

Create one GitHub issue per unchecked task in a feature's `tasks.md`.

1. Feature folder: `$ARGUMENTS`, or the newest `specs/NNN-*` if empty.
2. Make sure labels exist (create if missing, ignore "already exists"):
   `gh label create backlog --color 3A3F4A`, `gh label create ready --color 7C93FF`,
   `gh label create "spec:NNN" --color 565B64`, and `gh label create "story:USn" --color 90969D`
   for each user story in the file.
3. Parse each line `- [ ] TNNN [P] [USn] description`. Skip ticked tasks.
4. Skip tasks that already have an issue: `gh issue list --label "spec:NNN" --state all --search
   "TNNN in:title" --json number`.
5. Create the issue with `gh issue create`:
   - Title: `TNNN: <description without file paths>` (keep under 80 characters).
   - Labels: `backlog`, `spec:NNN`, the story label, and `ready` when the task has no unfinished
     earlier dependency in its phase (Setup and Foundational phases block user stories).
   - Body: link to `specs/NNN-name/spec.md` and `tasks.md`, the full task line, the acceptance
     criteria copied from the user story it belongs to, and `Blocked by: #X` lines for dependencies
     (earlier tasks in the same phase that are not marked [P], and the whole previous phase).
6. Group the tasks into cards: one parent issue per outcome Alex can see (label `card`, body with the
   outcome, the product questions to ask up front and `Blocked by:` lines), with the task issues
   attached as sub-issues (`gh api -X POST repos/icspet/ubac/issues/CARD/sub_issues -F
   sub_issue_id=<issue id>`). Aim for two to six tasks per card.
7. Add every new issue, cards included, to the private project "Ubac backlog" (`icspet`, number 2):
   `gh project item-add 2 --owner icspet --url <issue url>`. The web workflow also adds `backlog`
   issues, and adding twice does no harm. If the token lacks the `project` scope, tell Alex to run
   `gh auth refresh -s project`.
8. Report the created cards and issue numbers in a short table. Do not create another project board
   or milestones unless Alex asks.
