---
name: ubac-ui
description: Ubac design rules for any visible change (components, CSS, map styling, copy). Load before writing UI code or reviewing a UI change.
---

The bar is Flighty: calm, dense with real data, precise, nothing generic. Read `DESIGN.md` and
`docs/brand/GUIA.md`. For deeper passes use the design plugins: `/impeccable critique` or
`/impeccable polish`, apple-design for HIG and touch review, emil's skills for motion, antislop for
slop checks. These rules win over any of them. The rules that matter most in code:

- Colour only from `@ubac/design-tokens` (CSS variables `--ubac-*`, or `grafit`, `blau`, `risc`
  in TS). Never a raw hex in a component. Blue (`--ubac-accent`) is for lines and controls only.
- Warm colours (`risc.*`) are only for slope and avalanche data. Never for UI chrome or alerts.
- Type: Atkinson Hyperlegible Next for text, Atkinson Hyperlegible Mono with tabular figures for
  every number (altitude, slope, distance, time). Minimum 13 px. Use the scale in tokens.css.
- Chrome floats over the map on glass surfaces (`.surface` in `apps/web/src/styles/chrome.css`). Touch targets
  at least 48 px. Respect safe-area insets.
- A `border-radius` smaller than half the shorter side gets `corner-shape: var(--ubac-corner)`
  next to it, through the token and never the raw keyword. A capsule or a circle (radius at half
  or more) keeps its arc: there is no corner there to soften.
- Motion: short, eased (`cubic-bezier(0.2, 0.8, 0.2, 1)`), and off under `prefers-reduced-motion`.
- Copy: English, sentence case, a calm expert guide. Data before adjectives. No emoji, no
  exclamation marks, never "safe" or "segur" about terrain.
- Avoid: default component-library looks, decorative gradients, purple-blue AI gradients, card
  grids, centred hero layouts.
- Buttons carry an icon from the app's one set (`apps/web/src/ui/icons.ts`, DESIGN.md "Icons").
  No icon library. An icon never takes the place of a number.
- Every UI change keeps or updates a Playwright visual baseline and works at 390 px wide.
