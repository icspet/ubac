---
name: verify
description: Prove a Ubac change works in the running app before committing or opening a PR, not only that the tests pass. Use after implementing a task, before `git commit`, or when asked to verify, check or "comprova-ho".
---

Tests can all pass while the feature is broken. Before you commit, show the change working.

## From a fresh clone

1. `pnpm install --frozen-lockfile` (Node from `.nvmrc`, pnpm from `packageManager`).
2. `pnpm --filter @ubac/web exec playwright install chromium` once per machine.
3. `pnpm check` for lint, types and unit tests.
4. `pnpm dev` serves the app at http://localhost:5173. `pnpm build && pnpm --filter @ubac/web
   preview` serves the production build at http://localhost:4173.

No secrets or local services are needed: tiles come from public PMTiles sources.

## For each change

1. Exercise the part you changed:
   - Logic in `packages/*`: a unit test that fails without your change and passes with it.
   - Visible behaviour: a Playwright test in `apps/web/e2e`, run with
     `pnpm --filter @ubac/web e2e <file>`. Take a screenshot of the new state and look at it.
   - Slope or terrain numbers: the matching `pnpm validate:*` script.
2. Try one thing that should fail or degrade: missing tile, zoom out of range, a point outside the
   data, a slow network. Confirm it fails the way the spec says.
3. If you touched the app: `pnpm build && pnpm perf:budget`.
4. In your report or PR body, paste the commands you ran with their last lines of output, and
   attach or link the screenshot for UI changes. Say plainly what you did not verify.
