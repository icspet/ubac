# Faking terrain in a mockup

The map is the hero, so a mockup with a flat grey rectangle behind the chrome answers nothing: it
hides the one thing the chrome has to stay readable against. The terrain does not need to be real,
it needs to be the right kind of hard to read. Ridges catching light, shaded north faces, a bright
snowfield and a dark valley, all in one frame.

Two ways, in order of preference.

## 1. A real frame from the app

Best, because the chrome then sits on the terrain it will actually sit on. Run the app, go to the
zone, and screenshot the canvas:

```sh
pnpm dev
pnpm --filter @ubac/web exec playwright screenshot \
  --viewport-size=1440,900 --wait-for-timeout=6000 \
  http://localhost:5173 terrain-pyrenees.png
```

Upload it to the artifact's asset store (`action: "publish"`, `asset: true`) and use the returned
url as the artboard background. It costs one call and removes all guessing.

## 2. Drawn terrain

When the app cannot run, draw it as inline SVG. What makes it read as mountain rather than
abstract shapes:

- Build it from stacked ridge silhouettes, four or five, each lighter and lower in contrast than
  the one in front. Distance washes out, it does not just shrink.
- Light from one direction only, high and to the left. Every slope facing it is snow
  (`--ubac-grafit-100` to `--ubac-neu`), every slope away from it is rock in shadow
  (`--ubac-grafit-800` to `--ubac-grafit-950`). The contrast between those two is the whole effect.
- Ridge lines are not smooth. Break each one with a few sharp notches; couloirs are the dark
  vertical slots between them, and they are where the slope layer will later paint 40–45°.
- Keep the valley floor dark and the sky a flat `--ubac-nit`. No gradient sky, no stars, no sun
  disc. The brand has no warm colour, so a warm alpenglow is wrong however good it looks.
- Lowest layer: a hint of a glacier or snowfield in `--ubac-boira` at low opacity, so the light
  theme has something to fight with.

Never use a stock photo, and never a gradient mesh standing in for terrain. Both read as a
template, which is the exact thing `DESIGN.md` lists as an anti-reference.

## Checking the chrome survives it

Put the glass surfaces over the brightest snowfield and the darkest shadow in the same artboard.
If a label only works over the dark valley, the surface is too transparent. That is the finding
the mockup exists to produce.
