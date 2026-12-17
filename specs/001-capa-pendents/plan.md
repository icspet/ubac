# Implementation Plan: Mapa 3D d'Europa amb capa de pendents

**Branch**: `001-capa-pendents` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

## Summary

Calculem el pendent al navegador a partir de les mateixes tessel·les d'elevació que fa servir el relleu 3D. Un protocol propi de MapLibre (`ubac-slope://z/x/y`) llegeix la tessel·la Terrarium del PMTiles, la descodifica, calcula el pendent amb el mètode de Horn, el classifica i torna un PNG. La capa és una `raster` normal sobre el relleu, de manera que MapLibre la drapeja sobre el 3D sense feina extra.

Alta resolució (decisió del 2026-12-17, vegeu "Decisions" a `spec.md`): per a zoom de mapa 13 o més, la lectura del DEM va a l'arxiu regional de Mapterhorn (`6-X-Y.pmtiles`) i torna a `planet.pmtiles` (z12) si l'arxiu o la tessel·la no hi són. La zoom màxima de càlcul és z13 (T011, decisió de l'Alex del 2026-12-18): el pendent vol dir trams d'uns 7 m, i la llegenda ho diu. Amb el mapa allunyat, el protocol calcula el pendent a la resolució fina i cada píxel de sortida pren la classe més alta. La llegenda diu la font i la resolució de la vista amb les tessel·les de cobertura i `attribution.json` de Mapterhorn.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), React 19
**Primary Dependencies**: maplibre-gl 6, pmtiles 4
**Storage**: localStorage per a l'estat de capes
**Testing**: Vitest (càlcul pur), Playwright (e2e, visual, rendiment)
**Target Platform**: navegadors moderns d'escriptori i mòbil (WebGL2)
**Performance Goals**: < 25 ms per tessel·la de 512 px; mapa fluid a 60 fps en moure'l
**Constraints**: sense servidor propi ni allotjament propi de dades; pressupost de bundle 420 KB gzip

## Constitution Check

- I. El mapa té una zoom mínima (uns z5) i la capa només es mostra on pot ser fidel: per sota de la zoom mínima s'amaga amb "Zoom in to see slope" i mai es mostra un pendent suavitzat que pugui amagar cares dretes. La llegenda diu que el pendent no és risc d'allaus, i que on la dada és gruixuda les cares dretes i curtes poden llegir-se més planes. Cap text diu "conservative" ni "segur"; la regla de la vista allunyada es diu "Steepest class in each pixel when zoomed out". La fidelitat es mesura abans de publicar (T011, T017). ✓
- II. Colors `risc` dels tokens; llegenda amb xifres mono. ✓
- IV. El càlcul és una funció pura amb proves unitàries; la UI amb Playwright. ✓
- V. Pendent de mesura (T014 i T019). Si el càlcul passa de 4 ms per tessel·la al fil principal, es mou a un Web Worker (T008). Mesurat: 20 ms per tessel·la al fil principal, per tant el càlcul va a dos workers. Cost de T009: fins a 5 peticions de rang i 5 descodificacions d'imatge per tessel·la (veïnes de costat incloses), que paga sobretot el mòbil (VI: el DEM és de Mapterhorn, sense cost de servidor). Cost afegit per l'alta resolució (mesurat a `research-hires.md`, Chromium d'escriptori): una tessel·la de pendent segueix necessitant 5 tessel·les DEM; la tessel·la creix de 157 a 182 KB entre z12 i z15 (+16 %), uns 0,9 MB per tessel·la de pendent contra 0,8 MB; la descodificació WebP passa de 22,8 a 24,3 ms (z14) i va als workers; Horn costa 14,4 ms independentment de la zoom. El fil principal continua a menys de 4 ms. No mesurat encara: la primera lectura de capçalera i directori d'un arxiu regional z6 (una vegada per regió), el temps en mòbil i el nombre de tessel·les per pantalla, que canvia perquè per sobre de z12 ja no es reaprofita la tessel·la del planeta entre passos de zoom (T019). Vista allunyada: calcular a la resolució fina vol 4^n tessel·les filles. Estimació (ordres de magnitud de `research-hires.md`, 160 a 185 KB per tessel·la, 24 ms de WebP i 14,4 ms de Horn): amb Zc = z14, una tessel·la de pendent a z12 vol 16 tessel·les DEM (uns 2,5 MB), a z10 256 (uns 46 MB i uns 10 s de CPU, i una pantalla en té diverses) i a z8 4.096 (uns 740 MB); amb Zc = z13, 4, 64 i 1.024. No és viable per sota de z11 o z12. Decisió de l'Alex: la capa té una `minzoom` (Zmin) i per sota s'amaga amb "Zoom in to see slope". Avui no existeix: `slope-layer.ts` té `minzoom: 0` i `slope-layer.test.ts` ho fixa, així que és una restricció nova i aquest test canvia (T015). Per sota de z12 la capa d'avui mostra un pendent calculat sobre piràmides ja suavitzades; això desapareix. Zmin (probablement 11 o 12) i el màxim de tessel·les filles es fixen per mesura a T014, mòbil inclòs. Pendent de mesura: el límit de 4^n, el mòbil i la primera lectura d'un arxiu regional. Principi VI: les baixades van a l'endpoint gratuït de Mapterhorn, sense cost per a nosaltres però amb dependència.
- VI. Mapterhorn i cada font regional (CNIG, IGN, swisstopo, etc.) acreditades a l'atribució amb la llicència de `attribution.json`. Cost de servidor: zero, perquè llegim els arxius de Mapterhorn amb peticions de rang i no allotgem res. Dependència: l'endpoint gratuït de Mapterhorn i Cloudflare; la seva FAQ permet l'allotjament propi si hem de canviar. Pla B per a Catalunya (T020): uns 2 GB a Cloudflare R2, menys de 0,04 USD al mes, molt per sota dels 50 EUR. ✓
- VII. Cap dependència nova al pla: els arxius regionals es llegeixen amb el `pmtiles` que ja fem servir, i les tessel·les de cobertura es llegeixen amb MapLibre (T016 ho confirma; si cal una llibreria MVT, ho justifica el PR). Una taula de zoom per regió només es farà si T011 en demostra la necessitat; si no, una constant. El pla B català (T020) és un pipeline per mantenir i només s'activa si l'issue 395 no avança. ✓

## Project Structure

```text
packages/map-engine/src/slope/
├── terrarium.ts        # decode RGB → metres
├── slope.ts            # Horn slope (degrees) over a grid, metres per pixel from lat/zoom
├── classify.ts         # degrees → class → RGBA, using risc tokens
├── core.ts             # pure slopeTilePng(tile, deps, signal): decode, slope, classify, encode
├── protocol.ts         # ubac-slope:// handler: PMTiles tile → worker → slope PNG
├── dem-source.ts       # tile → archive routing: planet z0-12, 6-X-Y.pmtiles from z13, fallback (T012)
├── reduce.ts           # steepest class per output pixel between Zmin and Zc (T015)
├── pool.ts, worker.ts  # two Web Workers run the core off the main thread (T008)
├── browser-image.ts    # createImageBitmap/OffscreenCanvas decode and PNG encode
└── *.test.ts
packages/map-engine/src/layers/slope-layer.ts   # source + layer spec, add/remove helpers
packages/map-engine/src/coverage.ts   # Mapterhorn coverage tiles + attribution.json: source and resolution for a view (T016)
apps/web/src/ui/LayerToggle.tsx, SlopeLegend.tsx, PointReadout.tsx
apps/web/e2e/slope.spec.ts
```

## Design notes

- Mida del píxel: `40075016.686 × cos(lat) / (2^z × 512)` metres, amb la latitud del centre de la tessel·la.
- Vores (T009): el nucli de Horn rep una vora d'1 píxel amb les elevacions de les 4 tessel·les veïnes de costat (`pad.ts`). El fil principal baixa les 5 tessel·les del PMTiles en paral·lel (deduplicades per clau) i les transfereix al worker, que descodifica les 5 imatges senceres però només passa a elevació (Terrarium) els píxels de vora dels veïns. Els 4 píxels de cantonada prenen el píxel de vora del veí de costat contigu (a la lectura puntual també). Si falta una veïna (vora del món, tessel·la absent, error de xarxa) es repeteix el píxel de vora d'aquell costat; un error de xarxa deixa una costura que MapLibre conserva. La lectura puntual fa servir la mateixa lògica.
- La capa de pendent fa servir `maxzoom` de l'arxiu PMTiles; per sobre, MapLibre sobreescala.
- Els PNG es generen amb `OffscreenCanvas.convertToBlob` quan existeix, i amb un `<canvas>` si no.

- Mesures de T008 (tessel·la de 512 px, ordinador de desenvolupament, Chromium amb SwiftShader): el càlcul pur (Terrarium + Horn + classificació) fa una mediana de 20,5 ms al fil principal i 23,7 ms al test unitari de Node. Amb workers, el fil principal paga una mediana de 0,0 ms per tessel·la (màxim 0,1 ms); el càlcul als workers és de 33 ms de mediana amb 8 tessel·les alhora. `perf.spec.ts` imposa menys de 4 ms al fil principal i informa dels temps del worker.

- Font d'alta resolució (T012): l'arxiu regional d'una tessel·la z té el nom `6-X-Y.pmtiles` amb `X = x >> (z - 6)` i `Y = y >> (z - 6)`. Una instància `PMTiles` per arxiu, creada quan cal i reutilitzada (la llibreria guarda capçalera i directori). Si l'arxiu respon 404 o no té la tessel·la, es llegeix la tessel·la del planeta a z12 i s'amplia. On només hi ha el model global de 30 m no hi ha arxiu regional (per exemple Toubkal). El relleu 3D (`terrain`) es queda al planeta fins que es decideixi el contrari: no entra a aquest canvi.
- Zoom de càlcul (T011, T013): Zc és la zoom de càlcul. El protocol calcula amb la tessel·la DEM de la zoom `min(zoom de la vista, zoom màxima de càlcul)` i la capa de pendent fixa el `maxzoom` a aquest valor; MapLibre sobreescala per sobre. La lectura puntual fa servir la mateixa font. Zc = z13, constant. No es calcula amb dades més fines (a z14 i més la finestra de Horn passa a 10 m i menys i mesura blocs i esglaons). Tessel·les DEM filles quan el mapa és allunyat: 4, 16 i 64 a z12, z11 i z10.
- Vista allunyada (T015): entre Zmin i Zc, `reduce.ts` calcula el pendent a la resolució de les tessel·les filles i, per a cada píxel de sortida, la classe més alta dels píxels que conté. No es fa mitjana del DEM. Per sota de Zmin no es pinta res (`minzoom` de la capa, T015) i la llegenda mostra "Zoom in to see slope" (T017); Zmin la fixa T014. Efecte conegut: pinta de més (1,7 vegades l'àrea 45+ real a z12 i 3,1 a 3,6 a z10, en un model sobre l'ICGC); la llegenda ho diu. L'estudi no ha mesurat una regla intermèdia (pintar 45+ si el 10 % del bloc hi arriba); T014 pot mesurar-la, però no la pot fer servir sense decisió de l'Alex.
- Zoom mínima del mapa (T021): `minZoom` d'uns 5 a les opcions de `new MapLibreMap(...)` de `apps/web/src/map/MapView.tsx` (avui sense límit; la vista Europa és a z5,2, així que hi cap). El mapa fa servir `hash: true`: MapLibre retalla una zoom per sota del mínim, de manera que un enllaç directe o una vista desada per sota de z5 acaba a z5 sense error. No toca les tessel·les ni el pressupost. La capa de pendent té la seva pròpia Zmin (T014, T015), més alta.
- Cobertura i atribució (T016, T017): `attribution.json` (151 fonts a la data de l'estudi) es baixa una vegada per sessió. "La vista" és el punt central del llenç del mapa. Les tessel·les de cobertura (`coverage/{z}/{x}/{y}.mvt`, un `source` per polígon) donen la font del centre de la vista; si els polígons se superposen, guanya la més fina (suposat, Mapterhorn no ho documenta; T015 ho comprova). La URL de les tessel·les de cobertura no està confirmada: T015 comença per trobar-la (https://mapterhorn.com/data-access). Si la cobertura o `attribution.json` fallen, la llegenda diu "Source unknown" amb l'atribució genèrica de Mapterhorn i no inventa res; la capa no es bloqueja mai.
- Textos de la llegenda: "Slope from {source}, {resolution}" (o "Slope from Copernicus GLO-30, 30 m"), "Steepest class in each pixel when zoomed out, so steep ground can look larger." (proposta; la segona part l'ha de validar l'Alex), "Zoom in to see slope" (per sota de Zmin), "Short steep faces can read flatter where the data is coarse." i "Slope is not avalanche danger."
- Catalunya (T020, diferida): si l'issue 395 de Mapterhorn no avança en unes poques setmanes, pipeline propi (llegeix ICGC i cap altre servei): GeoTIFF ICGC LiDAR 5 m (EPSG:25831) a Web Mercator, codificació Terrarium, WebP sense pèrdua de 512 px, PMTiles de z13 i z14 (uns 10 000 tessel·les per nivell, uns 2 GB), a Cloudflare R2. `dem-source.ts` hi encamina les tessel·les de Catalunya. Llicència CC BY 4.0, l'atribució exacta es confirma a la pàgina del producte de l'ICGC.

## Complexity Tracking

Cap desviació de la constitució.
