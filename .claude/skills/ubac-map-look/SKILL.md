---
name: ubac-map-look
description: Take real screenshots of the Ubac map (three places, desktop and phone, slope on and off) and look at them. Use before finishing any change that alters what the map draws, and whenever Alex needs a before and after.
---

The e2e tests draw a small fixture without a GPU. They catch a broken page, not an ugly map: the
hillshade that painted half the terrain black passed all of them. Look at real data.

1. `VITE_TEST_HOOKS=1 pnpm build` (the script waits on `window.__ubacMap`, which only such a build
   has), then `pnpm --filter @ubac/web preview` (port 4173). Use the production build: a dev
   server that has been open for hours can serve an old module.
2. From the root of the repo, with a folder outside it:
   `node .claude/skills/ubac-map-look/shots.mjs <folder> [http://localhost:4173]`.
   It takes eleven screenshots in well under a minute and prints any that did not finish loading.
3. Open every image. Check:
   - Terrain: can you follow ridges and valleys? Are there areas that are nearly black?
   - Slope: do the four classes stand apart from each other and from unpainted ground?
   - Names: enough of them near and far, none on top of another, none cut by a panel.
   - Panels: nothing covers the legend, the short-faces warning or the map credit.
   - The phone on its side (`sideways`), which is wide but only 390 px tall.
4. For a before and after, run it on `main` too, in another folder, and compare the same file names.
5. Show Alex the images before merging when the look changes on purpose. Say which screens you did not
   check: a real phone never appears here.
