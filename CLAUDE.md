# Ubac

3D mountain map for freeride and ski touring in Europe. `.specify/memory/constitution.md` binds
every change; read it before changing anything. `PRODUCT.md` says who it is for, `DESIGN.md` is the
design system.

## Commands

- `pnpm dev` runs the web app at http://localhost:5173
- `pnpm check` runs lint, types and unit tests. A Stop hook runs it for the `creator` agent and in
  cloud sessions; CI runs it on every PR.
- `pnpm e2e` runs Playwright (e2e, visual baselines, perf). `pnpm perf:budget` after `pnpm build`.
- Python data scripts: `uvx ruff check --fix . && uvx ruff format .`
- How to prove a change works in the running app: the `verify` skill.
- While building, run only the tests for what you changed, then `pnpm check` once before the commit.
  Do not rerun passing tests or benchmark unless the task asks: CI repeats the full suite. For slope
  or avalanche data, safety copy or a bug that is hard to reproduce, check as much as you need.

## Working rules

- Big blocks first, refinement later. Build the simplest version of a feature that Alex can use,
  merge it and go on to the next block. Fine tuning, extra options and small measurements go to a
  later card. This does not relax the constitution: safety copy, sources, tests and green CI stay.
- Work is grouped in cards: one parent issue per outcome Alex can see (for example "Search box"),
  with the Spec Kit tasks as GitHub sub-issues. One card, one branch (`NNN-short-name`), one PR that
  says `Closes #card` and `Closes #sub` for each sub-issue, reviewable in about thirty minutes.
  Ask Alex the card's product questions up front, before building.
- After a merge, delete the local branch and remove its worktree in the same step.
- Map logic goes in `packages/map-engine` as pure functions, because that is where it gets unit
  tests; React components stay thin.
- Colours and fonts come from `packages/design-tokens`; the brand palette reserves warm colours for
  slope and avalanche data.
- Update visual baselines with the `update-screenshots` workflow: only the Linux baselines are
  committed and they must come from CI.
- Do what the task asks. If you notice other work worth doing, list it at the end and leave it, so
  each PR stays reviewable.
- Copy must not say or imply a slope is safe (constitution I).
- A new dependency, data source or raised budget needs a reason in the PR body.
- UI copy, code, comments and commits are in English; commits in imperative mood. Talk to Alex in
  Catalan.
- All text follows `.claude/skills/ubac-writing`. `pnpm lint` checks the mechanical part.

## Agents and skills

- Plan with Spec Kit (`/speckit-*`, then `/backlog-sync`). Build with `/next-task` (the `creator`
  agent). Review with `/review-pr` (the `reviewer` agent, which follows `REVIEW.md`). The main session merges once the
  review's improvements are applied and CI is green; it stops and asks Alex first when the review
  finds something serious or a product decision is open.
- Review by risk. An Opus review covers safety copy (constitution I), slope or avalanche data
  correctness and security. A `reviewer` on Sonnet covers other code. Docs-only and test-only PRs
  merge on green CI without a reviewer. Subagents run on Sonnet; the main session orchestrates.
- Superpowers plugin: use its TDD, debugging, verification and receiving-code-review skills, but
  plans and brainstorms go in `specs/`, not in superpowers docs.
- When design plugins disagree, the order is: constitution, then `docs/brand/GUIA.md` and
  `DESIGN.md`, then `ubac-ui`, then the plugins. Plugins only change `DESIGN.md` or the tokens when
  Alex asks.
- TypeScript work follows `.claude/skills/ubac-typescript`.
- ADRs go in `docs/adr/NNNN-title.md`.
- If `graphify-out/` exists on this machine, query the graph before searching files.
