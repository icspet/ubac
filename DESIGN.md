# Ubac: design

The design system in one page. Source of truth for values: `packages/design-tokens`
(`tokens.json`, `tokens.css`). Brand rules: `docs/brand/GUIA.md`. Brand book:
https://claude.ai/artifact/6b83WZEitpzwSvik7VEK8c. Logos: `docs/brand/logo/`.

## Personality

A guide you trust: precise, calm, honest about risk. Night mountain, not tech startup.
Reference for finish: Flighty (dense real data, quiet chrome, confident type).
Anti-references: generic SaaS dashboards, purple-blue gradients, emoji, card grids, playful
illustrations, "epic" outdoor-brand shouting.

## Colour: Nit polar

| Role | Token | Value |
|---|---|---|
| Background (dark, default) | `--ubac-nit` / grafit 950 | #0E0F12 |
| Background (light) | `--ubac-neu` / grafit 50 | #F5F5F2 |
| Panels | `--ubac-boira` / grafit 100, or grafit 900 on dark | #E8E8E5 / #191A1D |
| Surfaces, dividers | grafit 700–800 | #3A3F4A / #292E37 |
| Lines and controls only | `--ubac-accent` (blau 400 dark, 600 light) | #7C93FF / #4B5BD7 |
| Slope and avalanche data only | `risc` 30 / 35 / 40 / 45 | #F2D33B / #F29A2E / #E5482F / #9B3FB5 |
| Ski piste grade, in Relief only and while no slope or danger colour is on the map | `pista` green / blue / red / black, black outlined light | #2FB36A / #2F6FE4 / #E0315E / #0E0F12 on #E8E8E5 |
| Glacier surface, a light hatch | `glacera` | #BDEAF2 |
| Avalanche view only | `perill` 1 to 5, the official EAWS danger scale, always with number and word | #CCFF66 / #FFFF00 / #FF9900 / #FF0000 / #FF0000 chequered with black |

- The brand uses no warm colours. Yellow, orange, red and purple mean data, never decoration or
  UI alerts.
- One exception (#144): a resort ski piste carries the colour of the resort's own grade, only while
  neither slope nor avalanche colours are on the map: in Relief, with no line open. Everywhere else
  it is the neutral dotted line, so that red never means two things at once. Grades off the European
  scale (expert, freeride), backcountry and nordic pistes, and pistes with no grade stay neutral.
- Text on light: grafit 600 or darker. Text on dark: grafit 400 or lighter.
- The map is the hero. Chrome floats on glass (grafit 900 at about 78 %, 18 px blur, hairline
  border) and never covers more of the map than it must.

## Type

Atkinson Hyperlegible Next (text) and Atkinson Hyperlegible Mono (every number, tabular figures),
self-hosted. Scale: display 56, title 40 / 28 / 21, body 17, small 15, label 13 (minimum),
metric 40 / 22 / 15 mono. Sentence case, never small caps or letter-spaced labels.

- One exception to the numbers rule: an avalanche danger level (1 to 5) is written in Atkinson
  Hyperlegible Next Bold, on the map, in the legend and in the card. It reads as a sign of the
  scale, not as a measure (#247). Every other figure stays in Mono.
- Only the loaded weights: Next 400, 700 and 800; Mono 500. Any other one is faked or replaced by
  the browser.

## Shape, space, touch

- Radius: chips 12 px, sheets 28 px. Touch targets at least 48 px. Respect safe-area insets.
- Corners are squircles: `corner-shape: var(--ubac-corner)` alongside the radius. The curvature
  eases into the straight edge instead of meeting it at a tangent, which is what keeps a dense
  panel from reading as a web card. Browsers without `corner-shape` draw the plain arc, so
  nothing breaks and no fallback is needed.
- Not on capsules and circles. Where the radius is half the shorter side or more, the shape has
  no corner left to soften: toggles, their knobs, pills, sheet grabbers, legend bars and the home
  indicator stay circular. A squircle there only flattens the ends and reads as a mistake.
- Routes: 4.5 px line on an 8 px casing.
- 4 px spacing grid; generous space around the map chrome, dense inside data cards.

## Icons

- One set, one home: the drawings in `apps/web/src/ui/icons.ts`, shown by
  `apps/web/src/ui/Icon.tsx`. 20 px on a 20-unit grid, round ends, in the colour of the text beside
  it. No icon library. The compass and the aspect roses are instruments, not icons.
- The map views are full shapes, always drawn the same (spec 022). The ground of the button and the
  colour of its text say which view is on.
- A new button carries an icon from the set with a 1.75 px stroke: line at rest, filled when its
  thing is selected or active (Draw while drawing, GPX with a file open). Both have the same
  outline, so nothing moves. Actions and the "i" are always line. The answers to a question and the
  buttons of a message are words only.
- The icon never tells the state alone: `aria-pressed`, `aria-expanded` or the chosen ground stay.
- Text stays beside the icon. Where it does not fit, the icon alone, with an accessible name.
- A square button with an icon alone uses `.icon-button` (`styles/base.css`).

## Motion

Short and physical: 180–240 ms for UI, eased `cubic-bezier(0.2, 0.8, 0.2, 1)`; camera moves
2–2.5 s. The easing and times are `--ubac-ease` and `--ubac-time-*`. Sheets and popovers grow from their trigger. Everything respects
`prefers-reduced-motion`.
The chevron of what opens turns with it, by one rule on `aria-expanded` (`ui/Icon.css`).
Highlight of a segmented control: spring 300/20, settles in about 0.8 s (#100).

A notice must not move a control. In a panel that hangs from its bottom it goes first, so that the
panel grows upward (the avalanche legend, #247).

## Raised surfaces

What opens over a panel or the map from a button is nearer to an imaginary light over the screen: a
lighter, opaque ground (`--ubac-raised`), a brighter edge and more shadow than the glass of a panel.
One class, `.raised` in `styles/chrome.css`, has the look and the way it opens and closes: the lists
of the top row, the text of an "i" and the calendar. The open map credit has the same ground.

## Controls and panels

- A pressed button shrinks to 0.97 at once (`scale`, 100 ms ease-out), not with
  `prefers-reduced-motion`. One rule in `styles/base.css` covers every button. A map handle or marker is
  placed by `transform`, so it shrinks an inner element. Sliders are not buttons.
- No button changes place when it is clicked, except where the click opens or closes its own panel.
- One scrollbar for the whole app with a mouse: 8 px of room, a 4 px `grafit-500` thumb (3:1 on the panels), no track
  (`styles/base.css`). Phones keep the system's.
- A scrollbar never runs over a rounded corner. A panel does not scroll itself: an element inside it
  does. In a side panel it takes the class `.panel-scroll`: its bar runs 2 px from the panel's edge,
  past the words, and starts and ends a radius from the corners. Never further in. `panels.spec.ts`
  checks both at every size.
- A side panel of a low screen and a region's card are 360 px wide, and so is the panel of a
  computer until its right edge is dragged: up to 640 px, and never under the compass. Where
  the compass is nearer than that, the card narrows (`--ubac-side-width`).
- No control keeps the browser's own look.
- Details (sources, resolution, how to read a layer) are in the body of the panel with tabs. On a
  screen up to 500 px tall, which has legends, they go behind an "i" beside the title
  (`apps/web/src/ui/Info.tsx`). The "i" is one everywhere, the map credit's too: an i in a circle of
  the icons' stroke, with no ground of its own, and a 48 px touch area. With a mouse it opens when
  the pointer is over it and closes when it leaves; a tap or a key opens and closes it, and a tap anywhere else
  closes it: on the map that tap does no more. It opens over the map or the panel, never under the top
  row, and moves nothing. What is missing or unknown, and "Slope is not avalanche danger.", stay on screen.
- In a legend's title row the loading words go after the "i", so that they never push it along.
  Where the panel is narrow they take two lines within the row's height; the panel does not grow.

- The map's "i" is in the bottom right corner with the scale at its left: over the low sheet of a
  phone, and beside the bar of a computer, or over it in a window under 1060 px wide. Neither moves
  with a panel.

## Where styles and values live

- One stylesheet per component, next to it. `apps/web/src/app.css` imports them; its order is the
  cascade, so a rule that must win over an equal one goes in a later file.
- A value used twice with the same meaning has a name in `packages/design-tokens` (`tokens.css`,
  `tokens.json`, and `src/index.ts` for what code writes itself).
- Screen sizes are listed in `apps/web/src/styles/breakpoints.css` and used by name. TypeScript
  asks for them through `apps/web/src/media.ts`.
- `pnpm lint` (`scripts/check-styles.mjs`) fails on a named value written by hand or a size that
  is not listed.

## Components so far

- Segmented control: radios in a group with a highlight that springs under the checked one. Used
  by the tabs, by the conditions of the filter and by Today and Tomorrow. `apps/web/src/ui/Segmented.tsx`.
- Details button: a 48 px target around the "i". Its text opens above
  the legend, or beside it where the screen is low. `apps/web/src/ui/Info.tsx`.
- Aspect rose: eight sectors, north up with an N, painted for the aspects a bulletin names, in
  neutral greys. With no aspects there is the text "Aspects not given" and no rose, since an empty
  one would read as none affected. Wherever a rose is shown, a visible line says what the light
  sectors mean. `apps/web/src/ui/AspectRose.tsx`.

- Map view picker (top row): a glass button with the view's icon and name that opens the list
  of views; one colour view at a time, the terrain filter among them. The filter marks matching
  ground with `blau-600` at 38 % and a `blau-900` edge over the grey relief, with no pattern
  (spec 003). Elevation bands: `altitud` tokens, blau to 2500 m and grafit
  above. `apps/web/src/ui/MapViewPicker.tsx`.
  Under the views, apart from them, the list has the "Contour lines" switch (spec 011): a knob
  in the accent colour when on. It goes with any view.
- There is no logo over the map (spec 022).
- Calendar: the day as a button with a calendar icon and a month over the panel, from Monday, always six weeks tall. The
  chosen day is filled and today is in the accent colour. `apps/web/src/ui/DayPicker.tsx`.
- Map scale: a bar in two halves with its figures, beside the "i" of the credit at the bottom right.
  Its length follows every bit of zoom, between 60 and 120 px. `apps/web/src/ui/MapScale.tsx`.
- The sheet at the foot of a phone held upright holds every view, the terrain filter among them, at
  three heights, and never leaves the screen (spec 022). The name of the view, its warnings and its
  date are read at all three. `apps/web/src/ui/ViewSheet.tsx`. Three tabs at
  its foot go between the view, the line and the saved places. Each says the warnings of the others
  while they are on the map; the places only the name, date and warning of a view with colours. `apps/web/src/ui/SheetTabs.tsx`.
- On a computer the same content is in one panel at the left. The view picker is its first row in
  every tab, so the name of the view is said once. It stays open
  and has no heights: an "i" in that row unfolds the details of a view, and the filter, the line
  and the places are always whole. The tabs and the search are one bar at the middle of the
  foot. What loads is said at the right of the first row and moves nothing. The wheel scrolls the
  panel from any place in it. Draw and Open GPX are in the tab of the line. `apps/web/src/ui/Desk.css`.
- Saved places: kept on the device, last saved on top. A place has a name, the point, the zoom and
  the tilt, not the view. Saved with the star of a search result or from what is on screen; renamed
  in the list; a removed one comes back with "Undo". `apps/web/src/ui/PlacesSheet.tsx`.
- Cards at the bottom of a phone (region bulletin, a point on a short screen): the head has a 36 px
  grabber and is dragged down to see the map. The bulletin stops small, with its danger level and
  alerts on screen; further down, or with a flick, it closes. The grabber is a button too, for the
  keyboard. `apps/web/src/ui/SheetHandle.tsx`.
- Trim: one line with a handle at each end, and what is left between them in the accent colour.
  `apps/web/src/track/TrimControls.tsx`.
- Glacier surfaces (spec 002, FR-023): a pale ice hatch of short level dashes, token `glacera`, from
  z11, with a dark rim on the dashes and no outline, under every colour a view paints. Drawn in
  Relief, Slope and Sun. One line in the legend while a glacier is in view (with its swatch where
  the hatch is drawn), or where the other safety notes are when the legend is put away, and in the
  point card.
  `packages/map-engine/src/glacier/layer.ts`, `apps/web/src/ui/GlacierNote.tsx`.
- Compass: a round 48 px glass button, top centre, and under the top row on a phone. The N, E, S and W letters stay still and only
  the needle turns with the bearing. A tap turns the map back to north in 250 ms and keeps the
  pitch; with reduced motion it jumps. `apps/web/src/ui/Compass.tsx`.
- 2D/3D and "where I am": two 48 px glass buttons at the top right, in the top row of a phone from 360 px wide, and under it on a narrower one. "3D" under its
  icon, `aria-pressed` while the map is tilted. The location arrow is filled while the map is where the last press took it. The dot stays until the next one: a blue disc with a white rim and a dark line round it, and a ring of its accuracy, no fill, under the names. While the terrain covers the dot, a hollow 22 px ring in the accent colour marks its place.
  `apps/web/src/ui/MapTools.tsx` (spec 010).
- Search box: a round button in the bar of a computer. Pressed, the bar grows from its middle in
  220 ms to the field, whose results open upward, body type (17 px), `blau-400`
  border on focus, a `/` key hint in 13 px mono. On a phone it is a 48 px button that opens the
  field full width; held upright, a round one at the foot that opens a sheet of the full height. Results are a WAI-ARIA combobox list; the picked place gets a 22 px marker
  until the next pan. `apps/web/src/ui/SearchBox.tsx`.
- Map labels (spec 002): text `grafit-50` on a `grafit-950` halo at 85 % (1.5 px), never a warm
  colour. Sizes: cities 17 bold, towns 16 bold, villages 15 bold, ranges 15 bold, peak names 14
  with the elevation under them in 13 mono and a small triangle on the summit, glaciers 14 italic,
  resorts and hamlets 14, passes, huts, valleys, lifts and pistes 13, localities 13 in
  `grafit-200`. Names and elevations always face the screen. Which classes show at which zoom,
  and how many labels a screen holds, is in `packages/map-engine/src/labels/zoom-bands.ts`.

## Mockups

Before building a screen, mock it up: `/ubac-mockups` makes a design canvas from these tokens and
the brand assets, one artboard per screen and state, at 1440 and 390. The inventory of screens and
the showcase zones live in `.claude/skills/ubac-mockups/references/`.

## Voice

English, calm, short. Data before adjectives. No emoji, no exclamation marks, no "Oops!", never
"safe" or "no risk" about terrain.
