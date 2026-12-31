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
2. Run `pnpm build` and copy `apps/web/dist/assets/index-*.css` verbatim into the page: it holds
   the tokens and every component's styles. They are the source of truth; a mockup that restates a hex has already drifted from the app.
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
- Corners carry `corner-shape: squircle` beside the radius, as `DESIGN.md` says, but capsules
  and circles do not: a toggle, a knob, a grabber or a pill keeps its arc.
- Copy in the product voice: short, English, data before adjectives, no promise of safety. Load
  `ubac-writing` for anything longer than a label.
- Show the honest state too: loading, no bulletin for this zone, data older than today.

## shadcn/ui and Aceternity

Both are for mockups and nowhere else. A mockup is throwaway, `apps/web` is not: the shipped UI
stays plain CSS on the tokens. Neither is an npm dependency, since both are copied in, but
Aceternity needs Tailwind and Motion (framer-motion), and Motion alone is about 40 KB gzip
against what the bundle budget has left (`pnpm perf:budget`). Use the free components; All-Access is paid.

shadcn/ui gives you the markup and behaviour of a sheet, popover, dialog or segmented control.
Restyle it from `--ubac-*` until none of its own look survives, because that default look is what
`ubac-ui` means by "default component-library look".

From Aceternity (https://ui.aceternity.com) take interaction and motion, never the surface. These
earn a look, because they do something the product needs:

- **Compare** for the slope layer on and off, or summer against winter imagery.
- **Lens** for magnifying a couloir without leaving the overview.
- **Timeline** for sun on the terrain through the day.
- **Draggable Card** and **Expandable Card** for how the app's bottom sheet should settle.
- **Animated Tooltip** for anchoring the point readout to the tapped spot.
- **Floating Dock**, **Resizable Navbar** and **Tabs** for chrome that stays out of the map's way.

Avoid by name, because `DESIGN.md` lists them as anti-references: Aurora Background, Background
Beams, Spotlight, Lamp Effect, Meteors, Sparkles, Vortex, Wavy Background, Google Gemini Effect,
and the Glare, Evervault and Comet cards. They are decoration, and a map does not need any.

Whatever you take still obeys the rest: numbers in mono, risk colours only on data, motion
180-240 ms eased and off under `prefers-reduced-motion`. If a borrowed component reaches a spec,
say which primitive it came from, so whoever builds it can choose between copying the markup and
writing it fresh.

## After

Say which decision the mockup settles and what it leaves open. If it settles a layout, the
follow-up is a spec in `specs/`, not code straight from the picture.
