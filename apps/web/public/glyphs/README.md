# Glyphs for the map labels

MapLibre draws the text of the label layers from SDF glyphs in PBF files, not from web fonts. These
are the ranges for the brand fonts (spec 002, T002). The style reads them from
`/glyphs/{fontstack}/{range}.pbf` (`GLYPHS_URL` in `packages/map-engine/src/style.ts`); each folder
is one font stack.

| Folder | Font |
| --- | --- |
| `Atkinson Hyperlegible Next Regular` | Peak names |
| `Atkinson Hyperlegible Next Bold` | Towns and villages |
| `Atkinson Hyperlegible Next Italic` | Glacier names (T010) |
| `Atkinson Hyperlegible Mono Medium` | Elevations: "3143 m" |

Ranges: `0-255` and `256-511` (Latin and Latin Extended-A: Catalan, French, German, Italian,
Slovene) and `8192-8447` (General Punctuation: the curly apostrophe and the en dash that OSM names
use). Without a range MapLibre logs a 404 for every name that holds one of its characters.
`packages/map-engine/src/style.test.ts` checks that every font the layers use has the first two.

## Source and licence

- Atkinson Hyperlegible Next: `googlefonts/atkinson-hyperlegible-next` at commit `7925f50`,
  `fonts/ttf/AtkinsonHyperlegibleNext-{Regular,Bold,Italic}.ttf`.
- Atkinson Hyperlegible Mono: `google/fonts` at commit `ba5b6e5`,
  `ofl/atkinsonhyperlegiblemono/AtkinsonHyperlegibleMono[wght].ttf`, a variable font, cut at
  `wght=500` (the weight the app loads from `@fontsource/atkinson-hyperlegible-mono`).
- Both are under the SIL Open Font License 1.1, which allows converting them to glyphs and serving
  them. The licence texts are next to this file (`OFL-*.txt`).

## How to make them again

1. Download the four TTF files above. Cut the Mono one:
   `uvx --from fonttools fonttools varLib.instancer "AtkinsonHyperlegibleMono[wght].ttf" wght=500 -o AtkinsonHyperlegibleMono-Medium.ttf --update-name-table`
2. Open https://maplibre.org/font-maker/ (`maplibre/font-maker`, which builds the PBFs in the
   browser), add the four files, press Convert, then Download .zip. The folder names inside the zip
   are the font names above; they must not change, because the style uses them as font stacks.
3. Replace the folders here with the three ranges named above, from the zip. The zip holds all 256
   ranges of each font (about 800 KB packed); the app needs only these.

Generated on 2026-12-19 with the hosted font-maker. The result is binary and tied to the font
versions above, so regenerate it only when a font changes or a range is added.
