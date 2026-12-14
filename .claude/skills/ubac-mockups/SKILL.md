---
name: ubac-mockups
description: Make visual mockups of Ubac screens (web and app) as a Claude design canvas, before or instead of building them. Load when asked to mock up, sketch, visualise or explore how a screen, view or flow will look.
---

A mockup is for deciding, not decorating. It earns its place by showing a layout and real data
densities that `DESIGN.md` alone cannot settle. Build it as a design canvas Artifact, never as a
screenshot or a local HTML file.

Read first: `DESIGN.md` (the system), `PRODUCT.md` (what the screen is for), and
`references/screens.md` here (the inventory and frame sizes). For terrain, read
`references/terrain.md`; a mountain map mocked up as an empty grey box tells you nothing.

## How to build one

1. `Artifact` `action: "quickstart"`, `intent: "design"`. Start from the Design type it names.
2. Copy `packages/design-tokens/tokens.css` and `apps/web/src/app.css` verbatim into the page.
   They are the source of truth; a mockup that restates a hex has already drifted from the app.
   Pull logos from `docs/brand/logo/` as inline SVG, horizontal dark on `--ubac-nit`.
3. One artboard per screen and state, laid out so related states sit side by side. Label each
   artboard with the screen name and viewport width.
4. Fonts: Atkinson Hyperlegible Next and Mono from Google Fonts. Every number in mono, tabular.

## What makes an Ubac mockup right

- Real numbers from real places, with units and a source line. Invented round figures read as
  filler. `references/screens.md` has usable values for the shipping zones.
- Both themes and both widths. Every screen gets 1440 and 390; the 390 one is not an afterthought.
- Glass chrome over terrain, never a solid panel over a flat background. Keep the map the hero.
- Risk colours (`--ubac-risc-*`) only on slope and avalanche data. Chrome stays neutral.
- Copy in the product voice: short, English, data before adjectives, no promise of safety. Load
  `ubac-writing` for anything longer than a label.
- Show the honest state too: loading, no bulletin for this zone, data older than today.

## shadcn/ui and Aceternity

Both are for mockups and nowhere else. A mockup is throwaway, `apps/web` is not: the shipped UI
stays plain CSS on the tokens. Never add either to the app without Alex reopening the decision,
and note that Aceternity's motion rides on framer-motion, about 40 KB gzip against the 58 KB the
bundle budget has left.

- shadcn/ui: borrow the markup and the behaviour of a sheet, popover, dialog or segmented
  control, then restyle it from `--ubac-*` until nothing of its own look survives. Its default
  styling is the "default component-library look" that `ubac-ui` tells you to avoid.
- Aceternity: borrow interaction and motion ideas only, such as how a panel tracks the cursor or
  how a value settles. Leave the aurora, spotlight and gradient borders; `DESIGN.md` lists them
  as anti-references by name.
- Whatever you take still obeys the rest: numbers in mono, risk colours only on data, motion
  180-240 ms eased, and off under `prefers-reduced-motion`.
- If a borrowed component reaches a spec, say which primitive it came from, so whoever builds it
  can decide between copying the markup and writing it fresh.

## After

Say which decision the mockup settles and what it leaves open. If it settles a layout, the
follow-up is a spec in `specs/`, not code straight from the picture.
