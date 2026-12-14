# Ubac

3D mountain map for freeride and ski touring in Europe. Read `.specify/memory/constitution.md`
before changing anything; it is short and it binds every change.

Context: `PRODUCT.md` (who it is for, what makes it different), `DESIGN.md` (design system),
`docs/product/` (business plan, research report), `docs/brand/` (brand guide, logos, icons).

## Commands

- `pnpm dev` runs the web app at http://localhost:5173
- `pnpm check` runs lint, types and unit tests. Run it before every commit.
- `pnpm e2e` runs Playwright (e2e, visual baselines, perf). `pnpm perf:budget` after `pnpm build`.
- `pnpm format` fixes formatting. Python (data scripts): `uvx ruff check --fix . && uvx ruff format .`

## Layout

- `apps/web` React app shell. Components stay thin; map logic goes in `packages/map-engine`.
- `packages/map-engine` MapLibre style, sources, layers and protocols. Pure functions, unit tested.
- `packages/design-tokens` brand colours and type. Use these; never hard-code a colour or font.
- `specs/NNN-name/` Spec Kit features: spec.md, plan.md, tasks.md.
- `docs/brand/GUIA.md` brand rules. `docs/WORKFLOW.md` how specs become issues and PRs.

## Rules

- One issue, one branch (`NNN-short-name`), one PR that says `Closes #N`. Keep PRs small.
- UI copy is Catalan. Code, comments and commit messages are English, imperative mood.
- Visual change: update baselines with the `update-screenshots` workflow, never by hand.
- Never write copy that says or implies a slope is safe (constitution I).
- New dependency, new data source or a raised budget: say why in the PR body.
- Talk to Alex in Catalan.
- All text (UI, docs, specs, issues, commits, PRs) follows `.claude/skills/ubac-writing`: no
  middle-dot separators, no em dashes, no emoji, no stock AI phrasing. `pnpm lint` checks it.

## Agents

- `creator` implements one backlog issue. `reviewer` (Sonnet, read-only) reviews one PR.
- Skills: `/next-task`, `/review-pr`, `/backlog-sync`, `/ubac-ui`, `/ubac-mockups`, plus Spec
  Kit `/speckit-*`.
- `karpathy-guidelines` applies to all code: think first, simplest change, surgical diffs,
  verifiable goals. Preloaded in `creator` and `reviewer`.
- `architecture-designer` for system design and ADRs (write them in `docs/adr/NNNN-title.md`).
- Superpowers plugin (enabled in `.claude/settings.json`): use its test-driven-development,
  systematic-debugging, verification-before-completion and receiving-code-review skills while
  building. For deciding what to build and planning, Spec Kit wins: do not write superpowers
  plans or brainstorm docs in place of `specs/`. Our `creator` and `reviewer` agents replace its
  subagent-driven-development and requesting-code-review flows.
- Design plugins (enabled in `.claude/settings.json`): impeccable, frontend-design, apple-design
  (HIG review), emil (motion and gestures), antislop (UI, copy and code slop). They read
  `PRODUCT.md` and `DESIGN.md`. Order of authority when they disagree: constitution, then
  `docs/brand/GUIA.md` and `DESIGN.md`, then `ubac-ui`, then the plugins. Never let a plugin
  rewrite `DESIGN.md` or the tokens without Alex asking.
- Graphify (optional, per machine): if `graphify-out/` exists, query the graph before searching
  files. Not committed.
