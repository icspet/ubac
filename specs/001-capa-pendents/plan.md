# Implementation Plan: Mapa 3D d'Europa amb capa de pendents

**Branch**: `001-capa-pendents` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

## Summary

Calculem el pendent al navegador a partir de les mateixes tessel·les d'elevació que fa servir el relleu 3D. Un protocol propi de MapLibre (`ubac-slope://z/x/y`) llegeix la tessel·la Terrarium del PMTiles, la descodifica, calcula el pendent amb el mètode de Horn, el classifica i torna un PNG. La capa és una `raster` normal sobre el relleu, de manera que MapLibre la drapeja sobre el 3D sense feina extra.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), React 19
**Primary Dependencies**: maplibre-gl 6, pmtiles 4
**Storage**: localStorage per a l'estat de capes
**Testing**: Vitest (càlcul pur), Playwright (e2e, visual, rendiment)
**Target Platform**: navegadors moderns d'escriptori i mòbil (WebGL2)
**Performance Goals**: < 25 ms per tessel·la de 512 px; mapa fluid a 60 fps en moure'l
**Constraints**: sense servidor propi; pressupost de bundle 420 KB gzip

## Constitution Check

- I. La llegenda diu que el pendent no és risc d'allaus. ✓
- II. Colors `risc` dels tokens; llegenda amb xifres mono. ✓
- IV. El càlcul és una funció pura amb proves unitàries; la UI amb Playwright. ✓
- V. Si el càlcul passa de 4 ms per tessel·la al fil principal, es mou a un Web Worker (T008). Mesurat: 20 ms per tessel·la al fil principal, per tant el càlcul va a dos workers. ✓ Cost de T009: fins a 5 peticions de rang i 5 descodificacions d'imatge per tessel·la (veïnes de costat incloses), que paga sobretot el mòbil (VI: el DEM és de Mapterhorn, sense cost de servidor).
- VI. Mapterhorn acreditat a l'atribució. ✓

## Project Structure

```text
packages/map-engine/src/slope/
├── terrarium.ts        # decode RGB → metres
├── slope.ts            # Horn slope (degrees) over a grid, metres per pixel from lat/zoom
├── classify.ts         # degrees → class → RGBA, using risc tokens
├── core.ts             # pure slopeTilePng(tile, deps, signal): decode, slope, classify, encode
├── protocol.ts         # ubac-slope:// handler: PMTiles tile → worker → slope PNG
├── pool.ts, worker.ts  # two Web Workers run the core off the main thread (T008)
├── browser-image.ts    # createImageBitmap/OffscreenCanvas decode and PNG encode
└── *.test.ts
packages/map-engine/src/layers/slope-layer.ts   # source + layer spec, add/remove helpers
apps/web/src/ui/LayerToggle.tsx, SlopeLegend.tsx, PointReadout.tsx
apps/web/e2e/slope.spec.ts
```

## Design notes

- Mida del píxel: `40075016.686 × cos(lat) / (2^z × 512)` metres, amb la latitud del centre de la tessel·la.
- Vores (T009): el nucli de Horn rep una vora d'1 píxel amb les elevacions de les 4 tessel·les veïnes de costat (`pad.ts`). El fil principal baixa les 5 tessel·les del PMTiles en paral·lel (deduplicades per clau) i les transfereix al worker, que descodifica les 5 imatges senceres però només passa a elevació (Terrarium) els píxels de vora dels veïns. Els 4 píxels de cantonada prenen el píxel de vora del veí de costat contigu (a la lectura puntual també). Si falta una veïna (vora del món, tessel·la absent, error de xarxa) es repeteix el píxel de vora d'aquell costat; un error de xarxa deixa una costura que MapLibre conserva. La lectura puntual fa servir la mateixa lògica.
- La capa de pendent fa servir `maxzoom` de l'arxiu PMTiles; per sobre, MapLibre sobreescala.
- Els PNG es generen amb `OffscreenCanvas.convertToBlob` quan existeix, i amb un `<canvas>` si no.

- Mesures de T008 (tessel·la de 512 px, ordinador de desenvolupament, Chromium amb SwiftShader): el càlcul pur (Terrarium + Horn + classificació) fa una mediana de 20,5 ms al fil principal i 23,7 ms al test unitari de Node. Amb workers, el fil principal paga una mediana de 0,0 ms per tessel·la (màxim 0,1 ms); el càlcul als workers és de 33 ms de mediana amb 8 tessel·les alhora. `perf.spec.ts` imposa menys de 4 ms al fil principal i informa dels temps del worker.

## Complexity Tracking

Cap desviació de la constitució.
