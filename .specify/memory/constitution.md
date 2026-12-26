# Ubac Constitution

Ubac is a 3D mountain map for planning freeride and ski touring in Europe. Web first, mobile later.
These principles bind every spec, plan, task, PR and review. A reviewer blocks a PR that breaks one.

## Core Principles

### I. Never promise safety
Ubac helps people read terrain; it does not tell them a slope is safe. Every avalanche, slope or
snow layer shows its source and date, says it is an estimate where it is one, and links the official
bulletin. No copy may say or imply "safe", "segur", "sense risc" or similar. Data before adjectives.

### II. Polish is a feature (NON-NEGOTIABLE)
The bar is Flighty: calm, precise, nothing generic. Every visible change uses the brand tokens in
`packages/design-tokens` (Nit polar palette, Atkinson Hyperlegible Next and Mono) and the rules in
`docs/brand/GUIA.md`. No hard-coded colours or fonts in components. No default component-library
look, no gradients for decoration, no emoji in UI. Warm colours (yellow, orange, red, purple) are
reserved for slope and avalanche data, with one exception: a resort ski piste may carry the colour
of the resort's own grade, only in the Relief view and only while neither slope nor avalanche
colours are on the map. Every UI change ships a visual baseline.

### III. Specs drive the work
No feature code without a spec in `specs/NNN-name/` (spec.md, plan.md, tasks.md). One backlog
task = one GitHub issue = one branch = one small PR. If the code must differ from the spec, update
the spec in the same PR and say why.

### IV. Tested at the right level
Pure logic (geometry, slope, data decoding) lives in `packages/*` with unit tests written before or
with the code. User-visible behaviour gets a Playwright test. CI must be green before merge: lint,
types, unit, e2e, visual, bundle budget.

### V. Fast on a mid-range phone
The map must stay fluid on a mid-range phone. Heavy work (tile decoding, slope computation) runs
off the main thread once it exceeds a few milliseconds per tile. Budgets live in
`scripts/bundle-budget.mjs` and `apps/web/e2e/perf.spec.ts`; raising one needs a stated reason.

### VI. Open data, honest credits, low cost
Prefer open European data (Mapterhorn, national orthophotos, EAWS CAAML, Copernicus). Every source
is credited in the map attribution and checked for licence before use. Running cost stays under
50 EUR a month until there is revenue. No tracking or third-party calls without a spec saying why.

### VII. Small and simple
The owner has about 5 hours a week and Claude Pro. Choose the simplest design that meets the spec,
avoid new dependencies unless they remove real work, and keep each PR reviewable in 10 minutes.

## Stack constraints

- pnpm workspaces monorepo: `apps/web` (React 19, Vite, TypeScript strict), `packages/map-engine`
  (MapLibre GL JS style, sources, layers, protocols), `packages/design-tokens`.
- MapLibre GL JS with raster-dem terrain from PMTiles. No proprietary map SDKs.
- Biome for lint and format, Vitest for unit tests, Playwright for e2e, visual and perf checks.
- UI copy in English first; other languages come through i18n later. Code and comments in English.

## Workflow

1. Plan (main session, Opus): `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`,
   `/speckit-tasks`, then `/backlog-sync` turns tasks into GitHub issues.
2. Build (`creator` subagent, Sonnet by default): `/next-task` takes one issue, works in a worktree,
   opens one PR that closes it.
3. Review (`reviewer` subagent, read-only, Sonnet; Opus for safety copy, slope or avalanche data and
   security; none for docs-only and test-only PRs): checks the PR against the spec, this
   constitution and the brand guide; posts a review with blocking and non-blocking findings.
4. Merge: the main session merges once the review's improvements are applied and CI is green. It
   stops and asks Alex first when the review finds something serious or a product decision is open.
   Subagents never merge. An amendment to this constitution is merged only when Alex says so.

## Governance

This constitution overrides other guidance. Amend it in its own PR, with a version bump and the
reason in the PR body. Reviews cite principles by number (for example "breaks II").

**Version**: 1.3.0 | **Ratified**: 2026-12-14 | **Last Amended**: 2026-12-26
