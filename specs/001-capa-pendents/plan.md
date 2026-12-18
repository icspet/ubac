# Implementation Plan: Mapa 3D d'Europa amb capa de pendents

**Branch**: `001-capa-pendents` | **Date**: 2026-12-14, reestructurat el 2026-12-18 | **Spec**: [spec.md](./spec.md)

## Summary

Decisió de l'Alex del 2026-12-18 (opció B, `spec.md` decisions 9 a 11): tot el pendent es calcula fora de línia i el navegador només llegeix classes. Abans el navegador baixava 5 tessel·les DEM per tessel·la de pendent, calculava Horn en dos workers i tornava un PNG; això es retira (vegeu "Codi de client que desapareix").

El pipeline té tres parts:

1. **Construcció** (`packages/slope-build`, nou, TypeScript sobre node). Per a cada regió z6 (Pirineus i Alps primer) llegeix l'arxiu regional de Mapterhorn sencer, a una memòria cau local, calcula el pendent de cada tessel·la z13 amb el codi d'Ubac (`padElevation`, `slopeDegreesPadded`, `slopeClass`), escriu una tessel·la de classe (PNG de paleta de 4 bits, índex 0 a 4) i construeix z12 fins a Zp amb la classe més alta de cada 2x2. Escriu `slope-6-X-Y.pmtiles` i un manifest amb les ETags de les fonts. Si l'ETag, el codi o la caixa no han canviat, no fa res.
2. **Dades**: una carpeta fora del repositori (`UBAC_SLOPE_DIR`, al portàtil de l'Alex). `pnpm dev` la serveix amb peticions de rang (plugin de Vite). CI i e2e fan servir un arxiu de prova comès (menys de 500 KB). Cloudflare R2 queda per al desplegament (T034).
3. **Client**: un protocol `ubac-slope://z/x/y` que obre l'arxiu de la regió (`slope-6-X-Y.pmtiles`, una instància de `pmtiles` per arxiu, com fa `dem-source`), torna la tessel·la amb la paleta canviada pels colors `risc` dels tokens i diu a la interfície si hi ha cobertura. La capa continua sent un `raster` sobre el relleu. La lectura puntual segueix llegint una tessel·la DEM z13 per als graus exactes, i la seva classe ha de ser la de la tessel·la.

Alta resolució (decisions del 2026-12-17 i 2026-12-18): el càlcul és a z13 (T011), perquè el pendent vol dir trams d'uns 7 m, i la llegenda ho diu. La llegenda diu la font i la resolució de la vista amb les tessel·les de cobertura i `attribution.json` de Mapterhorn (T016), com abans.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), React 19, node 22 per a la construcció
**Primary Dependencies**: maplibre-gl 6, pmtiles 4, i `@jsquash/webp` (nova; devDependency nom�s de `packages/slope-build`, mai de `apps/web` ni de `map-engine`). `@jsquash/webp` descodifica el WebP Terrarium de Mapterhorn a node (wasm de 138 KB, sense binari natiu ni entrada a `onlyBuiltDependencies`) i serveix de `decodeImage` per a `dem-source`. T022 l'ha triat contra `sharp` amb una mesura sobre la tessel�la 13/4110/3021: mediana de 5,4 ms contra 10,6 ms en 15 descodificacions, mateixos bytes RGBA. El PNG de paleta de 4 bits i el PNG RGBA (`encodePng` per a `dem-source`) s'escriuen amb `node:zlib`; l'escriptor PMTiles és propi (T023, es comprova llegint-lo amb `pmtiles`).
**Storage**: localStorage per a l'estat de capes; arxius PMTiles de classes (una carpeta local, més tard R2)
**Testing**: Vitest (càlcul pur i pipeline, sense xarxa), Playwright (e2e, visual, rendiment) amb l'arxiu de prova
**Target Platform**: navegadors moderns d'escriptori i mòbil (WebGL2); la construcció corre al portàtil
**Performance Goals**: una petició i menys de 4 ms al fil principal per tessel·la de pendent; mapa fluid a 60 fps en moure'l
**Constraints**: sense servidor propi de tessel·les; pressupost de bundle 420 KB gzip; cost de servidor zero fins al desplegament

## Constitution Check

- I. El mapa té una zoom mínima (z5) i la capa només es mostra on pot ser fidel: per sota de Zmin s'amaga amb "Zoom in to see slope", i mai es mostra un pendent suavitzat que pugui amagar cares dretes. Fora de la cobertura la llegenda diu "No slope data here yet": un buit de dades no es pot llegir com a terreny pla o segur, així que el text no diu res del terreny i la capa no pinta res. La llegenda diu que el pendent no és risc d'allaus, i que on la dada és gruixuda les cares dretes i curtes poden llegir-se més planes; la regla de la vista allunyada es diu "Steepest class in each pixel when zoomed out". Cap text diu "conservative" ni "segur". Una font nova de risc: el pendent pintat és el de la data de construcció, no el d'avui; el manifest desa les versions de les fonts, i la llegenda ja diu la font. La fidelitat es mesura abans de publicar (T011, T018, T026). ✓
- II. Els colors `risc` són dels tokens i els posa el client a partir de l'índex de classe (no hi ha colors dins les tessel·les); la llegenda manté les xifres en mono. Cada canvi visible porta baseline. ✓
- IV. El càlcul és una funció pura amb proves unitàries, compartida per la construcció i la lectura puntual, i la paritat entre la fitxa i la tessel·la es prova a tots els píxels (SC-009). El pipeline té proves unitàries sense xarxa; la UI, Playwright amb l'arxiu de prova. ✓
- V. **Millora.** El client deixa de fer feina pesada: una petició d'uns 37 a 63 KB i 2 a 5 ms de descodificació (xifres de T014, mesurades només a z12 amb un PNG RGBA o un WebP del navegador; T019 les repeteix sobre les tessel·les reals), contra 14 a 98 peticions, 2 a 15 MB i de 0,18 a 6,4 s de CPU per tessel·la amb el càlcul al navegador. Es treuen els dos workers de càlcul. T014 va mesurar només la descodificació d'imatge (`createImageBitmap`), no la pujada a GPU ni el canvi de paleta; SC-001 i T019 mesuren el mateix i hi afegeixen el canvi de paleta. El fil principal només passa els bytes a MapLibre i canvia la paleta del PNG (uns bytes, sense tocar els píxels). La lectura puntual és el que queda de càlcul al client: una tessel·la per toc, 5 amb les veïnes; si el fallback sobreescalat (planet z12, sense arxiu regional) passa de 4 ms al fil principal, T032 el mesura i el mou a un worker. ✓
- VI. **Cost de servidor zero ara** (portàtil i arxiu de prova al repositori) i **nivell gratuït de Cloudflare R2 més tard** (uns 2 GB de dades per a Pirineus i Alps, sense cost de sortida; xifres del proveïdor, es confirmen a T034). La càrrega sobre l'endpoint gratuït de Mapterhorn baixa de 12 a 184 MB per pantalla a una baixada única per regió en construir (arxius sencers, no tessel·la a tessel·la). Dependència: Mapterhorn per construir, i Cloudflare quan es desplegui. Les dades derivades mantenen el crèdit de cada font (CNIG, IGN, swisstopo, etc.) a les metadades de l'arxiu i a l'atribució; la llicència de redistribució es revisa per font abans de publicar (T034). El pla B de Catalunya (T020) és una font més del mateix pipeline i ja no una segona infraestructura. ✓
- VII. **Un pipeline afegit i el càlcul del client retirat.** Es suma un paquet de construcció (cinc mòduls petits, una dependència dev que cal justificar) i un plugin de Vite per servir en local, i es treuen `protocol.ts`, `pool.ts`, `worker.ts` i la part de càlcul de `core.ts`, amb les seves proves (uns 400 línies de codi i uns 500 de tests). La capa de client passa a ser una lectura de PMTiles més un canvi de paleta. Cap taula de zoom per regió. Cost de manteniment que cal dir: cal reconstruir en canviar un llindar o quan Mapterhorn actualitzi una regió. Es mitiga amb la construcció incremental per ETag. ✓

## Project Structure

```text
packages/slope-build/                  # new (T022 to T025), node only
├── src/class-tile.ts      # DEM tile + 4 side neighbours -> class array (0..4), via map-engine pure modules
├── src/png.ts             # 4-bit palette PNG writer and reader (node:zlib)
├── src/reduce.ts          # steepest class 2x2 -> parent tile (T024)
├── src/pmtiles-writer.ts  # minimal PMTiles v3 writer with identical-tile dedupe (T023)
├── src/dem-reader.ts      # reads the cached regional archive, planet fallback via dem-source
├── src/regions.ts         # Pyrenees and Alps: bbox and list of z6 archives
├── src/manifest.ts        # sources (ETag), code and threshold hash, bbox, date
├── src/cli.ts             # pnpm slope:build --region pyrenees|alps [--force]
└── src/*.test.ts
packages/map-engine/src/slope/
├── terrarium.ts, slope.ts, pad.ts, classify.ts   # pure; kept, shared by build and readout
├── dem-source.ts          # DEM tile routing (T012); kept, used by build and readout
├── point.ts               # point readout; reads one z13 DEM tile (T032)
├── class-source.ts        # ubac-slope:// protocol: region archive -> class tile, coverage state (T029)
├── palette.ts             # swaps the PNG palette for the risc token colours (T030)
├── index.ts               # pure subpath export (must not import ../sources, which pulls maplibre) `@ubac/map-engine/slope` used by the build (T022)
└── (removed by T033: protocol.ts compute path, pool.ts, worker.ts, compute part of core.ts, browser-image.ts if unused)
packages/map-engine/src/layers/slope-layer.ts   # source minzoom Zp, layer minzoom Zmin (T029, T021)
packages/map-engine/src/coverage.ts            # Mapterhorn coverage tiles + attribution.json: source and resolution for a view (T016)
apps/web/vite-plugin-slope-data.ts             # serves UBAC_SLOPE_DIR with Range in dev and preview (T028)
apps/web/e2e/fixtures/slope/                   # committed fixture archive and its README (T027)
apps/web/src/ui/LayerToggle.tsx, SlopeLegend.tsx, PointReadout.tsx
apps/web/e2e/slope.spec.ts
```

## Design notes

- **Format de la tessel·la de classe** (T022): PNG de 4 bits amb paleta; índex 0 = menys de 30° (transparent), 1 a 4 = 30–35, 35–40, 40–45, ≥45. La paleta del fitxer és de marcador (colors neutres i diferents); els colors reals els posa el client. Mides mesurades a T014: 37,0 KB (z13), 48,5 (z12), 57,6 (z11), 63,2 (z10) amb el `deflate` del navegador; el WebP sense pèrdua pesa de 41 a 71 KB. Es tria el PNG per la mida (un 9 a 11 % menys) i perquè el node l'escriu sense cap llibreria. Les tessel·les idèntiques (totes planes) es desduplicuen a l'arxiu.
- **Colors al client** (T030): `raster-resampling` per defecte és lineal i desdibuixa les vores de classe per sobre de z13; T030 decideix `nearest` amb el baseline visual. El CRC32 dels troncs no té `node:zlib` al navegador: es compta al pressupost de bundle (uns 10 línies). MapLibre no té `raster-color` a la 6.22 (comprovat a les definicions de tipus). Camí previst: el protocol canvia els troncs `PLTE` i `tRNS` del PNG pels colors dels tokens (uns pocs bytes més un CRC32 escrit a mà), sense descodificar píxels, i MapLibre descodifica una imatge de paleta normal. Si es mostra fràgil, es descodifica, es pinten els píxels i es torna a codificar (uns 8 ms de codificació a l'escriptori segons T014, i s'hauria de passar a un worker; per això es prefereix el camí de la paleta). Els colors són `risc` de `@ubac/design-tokens`, mai al fitxer.
- **Regions i arxius** (T025): una regió és una tessel·la z6, com els arxius de Mapterhorn; z6 i z7 també hi caben (només z5 i menys travessen regions), de manera que Zp = 8 es justifica per mida (z8 i z9 afegeixen menys d'un 1 %) i per fidelitat (sota z8 el màxim pinta encara més de més, sense cap model), no per l'estructura de l'arxiu; T026 pot decidir una Zp diferent amb mesures. El nom és `slope-6-X-Y.pmtiles` a `UBAC_SLOPE_DIR`; el client en deriva el nom amb `X = x >> (z - 6)`. La caixa de cada regió (Pirineus 42,2 a 43,1 N i -2,0 a 3,4 E; Alps 43,8 a 48,0 N i 5,5 a 15,5 E, les de T014) limita les tessel·les que s'hi escriuen. Les xifres de T014: uns 3.470 tessel·les z13 als Pirineus (uns 190 MB, uns 2,5 min) i uns 31.700 als Alps (uns 1,7 GB, uns 23 min), un fil, sense baixada.
- **Incremental i repetible** (T025): el manifest conté, per regió, l'ETag i el `Last-Modified` de l'arxiu regional de Mapterhorn i del `planet.pmtiles` (si s'hi ha llegit el fallback), un resum de `slope.ts`, `pad.ts`, `classify.ts` i els llindars, la versió del format, la caixa i la data. La construcció fa una petició condicional (`If-None-Match`) i salta la regió si tot coincideix. L'arxiu es construeix com a `.tmp` i es canvia de nom en acabar, per no deixar mai un arxiu a mitges. L'ordre de les tessel·les i el cap de PMTiles són deterministes, sense dates dins els bytes (la data va al manifest), perquè dues execucions donin el mateix arxiu amb la mateixa versió de node: la sortida del deflate de zlib depèn de la versió, així que `.nvmrc` fixa node i el manifest en desa la versió. Entre versions de node es comparen classes, no bytes.
- **Errors** (T025): un error de xarxa, un 5xx o una tessel·la il·legible aturen la construcció (a diferència del client antic, que repetia el píxel de vora). Només es repeteix el píxel de vora on la veïna no existeix de veritat (vora del món o buit del DEM), i es compta al manifest. El fallback planet z12 sobreescalat (T012) només s'usa quan l'arxiu regional o la tessel·la tenen un 404 net.
- **Mida del píxel**: `40075016.686 × cos(lat) / (2^z × 512)` metres, amb la latitud del centre de la tessel·la (`tileCentreLatitude`); és la mateixa a la construcció i a la lectura.
- **Piràmide** (T024, `spec.md` decisió 11): z12 a Zp (proposta z8) amb el màxim 2x2 de classe; el DEM no es redueix mai. Fidelitat: pinta de més (1,7 vegades l'àrea 45+ real a z12 i 3,1 a 3,6 a z10, model sobre l'ICGC; no mesurat per sota); la llegenda ho diu. Mida: z9 i z8 afegeixen menys d'un 1 % a la piràmide (53,7 KB per tessel·la z13 d'àrea amb z10 a z13). La capa del client té `minzoom` = Zmin (constant, proposta 10 provisional) i la font `minzoom` = Zp i `maxzoom` = 13; per sobre de z13 MapLibre sobreescala. T026 mesura la sobrepintada a z8 a z12 en tessel·les reals i l'Alex confirma Zmin. Una regla intermèdia (pintar 45+ si el 10 % del bloc hi arriba) no s'ha mesurat i no es pot fer servir sense decisió de l'Alex.
- **Servei en local** (T028): un plugin de Vite amb `configureServer` i `configurePreviewServer` serveix `UBAC_SLOPE_DIR` a `/slope-data/` amb `Range`, `Content-Length`, `Accept-Ranges` i 404 per a arxius absents, sense cap dependència. El client llegeix `VITE_SLOPE_BASE_URL` (per defecte `/slope-data/`). Amb R2, només canvia aquesta URL i cal CORS (T034). L'e2e fa servir `UBAC_SLOPE_DIR=apps/web/e2e/fixtures/slope` a `playwright.config.ts`.
- **Cobertura** (T029, T031): una regió és present si l'arxiu respon; una tessel·la és present si `getZxy` la troba. La interfície comprova el centre i els quatre cantons de la vista (no només el centre: a la vora d'una regió, mitja pantalla sense pintar no es pot llegir com a terreny pla) i mostra el missatge si algun és fora; una tessel·la plana existent no el mostra. El protocol torna una tessel·la transparent i notifica "sense dades" si l'arxiu dóna 404 o la tessel·la falta (MapLibre no ha de reintentar), i un error de xarxa o un 5xx rebutja perquè MapLibre reintenti. 
- **Lectura puntual i paritat** (T032): sempre llegeix la tessel·la DEM z13 (`dem-source`) amb la vora de les veïnes, sigui quina sigui la zoom de la vista; `readoutZoom` passa a ser z13. La classe és `slopeClass(graus)`, la mateixa funció que la construcció, sobre la mateixa matriu Float32 (`slopeDegreesPadded`). Prova de paritat (SC-009): unitària sobre totes les posicions d'una graella de prova amb i sense veïnes, i e2e sobre l'arxiu de prova en 5 píxels fixos. A zoom menor que 13 la fitxa dóna una classe menor o igual que la del color. Risc conegut: si Mapterhorn ha actualitzat el DEM després de la construcció, poden diferir; el manifest ho fa traçable. El cost de l'overscale de la fallback a la lectura puntual (de 9 a 17 ms per tessel·la a node segons la revisió de la PR #51) passa a una vegada per toc; T032 el mesura abans de decidir si cal un worker.
- **Cobertura i atribució** (T016, T017): `attribution.json` (151 fonts a la data de l'estudi) es baixa una vegada per sessió. "La vista" és el punt central del llenç del mapa. Les tessel·les de cobertura (`coverage/{z}/{x}/{y}.mvt`, un `source` per polígon) donen la font del centre de la vista; si els polígons se superposen, guanya la més fina (suposat, Mapterhorn no ho documenta; T016 ho comprova). La URL de les tessel·les de cobertura no està confirmada: T016 comença per trobar-la (https://mapterhorn.com/data-access). Si la cobertura o `attribution.json` fallen, la llegenda diu "Source unknown" amb l'atribució genèrica de Mapterhorn i no inventa res. T016 no canvia amb l'opció B: la llegenda llegeix la cobertura en viu; la construcció desa a les metadades de l'arxiu una còpia de l'`attribution.json` i de les fonts de la regió (FR-020), de manera que més endavant el client podria llegir la font de les dades que realment pinta (no es fa ara).
- **Textos de la llegenda**: "Slope from {source}, {resolution}" (o "Slope from Copernicus GLO-30, 30 m"), "Steepest class in each pixel when zoomed out, so steep ground can look larger." (proposta; la segona part l'ha de validar l'Alex), "Zoom in to see slope" (per sota de Zmin), "No slope data here yet" (fora de la cobertura), "Short steep faces can read flatter where the data is coarse." i "Slope is not avalanche danger."
- **Zoom mínima del mapa** (T021): `minZoom` 5 a les opcions de `new MapLibreMap(...)` de `apps/web/src/map/MapView.tsx` (avui sense límit; la vista Europa és a z5,2, així que hi cap). El mapa fa servir `hash: true`: MapLibre retalla una zoom per sota del mínim, de manera que un enllaç directe o una vista desada per sota de z5 acaba a z5 sense error. És independent de Zmin i de la piràmide.
- **Catalunya** (T020, diferida): si l'issue 395 de Mapterhorn no avança en unes poques setmanes, una font més del pipeline: un adaptador que llegeix el GeoTIFF ICGC LiDAR 5 m (EPSG:25831), el posa a la graella Web Mercator z13 i fa servir el mateix `class-tile.ts`. Com que la lectura puntual ha de llegir el mateix DEM que la construcció, l'adaptador també escriu les tessel·les Terrarium z13 de Catalunya (WebP sense pèrdua, uns 10.000 tessel·les) a la mateixa carpeta de dades, i `dem-source.ts` hi encamina Catalunya. Llicència CC BY 4.0; l'atribució exacta es confirma a la pàgina del producte de l'ICGC. Les dades, amb la resta, a R2 a T034 (uns 2 GB, menys de 0,04 USD al mes segons T014, que el nivell gratuït pot cobrir).

## Codi de client que desapareix

Decisió (VII, el més simple): el client no ha de dur dos camins. El càlcul al navegador s'elimina del tot, en una tasca pròpia (T033) que va just després de T029, T030, T031 i T032, quan la capa nova i la fitxa ja funcionen sobre l'arxiu de prova, perquè mai quedi codi mort al repositori ni dues rutes que mantenir.

| Fitxer | Què passa | Quan |
| --- | --- | --- |
| `slope/protocol.ts` (càlcul `ubac-slope://`), `slope/pool.ts`, `slope/worker.ts` i els tests | Eliminats | T033 |
| `slope/core.ts` | `slopeTilePng` i la lògica del PNG eliminats; es queden `tileCentreLatitude`, `neighbourTile` i els tipus que fan servir la construcció, la lectura puntual i `dem-source` (es mouen a un fitxer més petit si cal) | T033 |
| `slope/browser-image.ts` | Eliminat si cap altre mòdul no el fa servir (`dem-source` descodifica i recodifica en el camí de la lectura puntual; es decideix a T032 si el camí s'hi queda) | T033 |
| `terrarium.ts`, `slope.ts`, `pad.ts`, `classify.ts` | Es queden (la construcció i la lectura puntual en depenen) | |
| `dem-source.ts`, `point.ts` | Es queden; `point.ts` llegeix sempre z13 (T032) | |
| `reduce.ts` (T015, mai escrit) | No s'escriu al client; passa a ser `packages/slope-build/src/reduce.ts` (T024) | |
| `layers/slope-layer.ts` | Es queda; `minzoom` i `maxzoom` canvien, i el test del `minzoom: 0` canvia (T029, T021) | |
| `apps/web/e2e/perf.spec.ts` | La mesura de temps de càlcul al fil principal es substitueix per la de descodificació i paleta (T019) | |

Fins que no arribi T033, el camí de càlcul antic continua al repositori però no s'hi connecta: T029 canvia el registre del protocol a `protocols.ts`, de manera que la capa ja no el fa servir.

## Complexity Tracking

Dues peces noves, totes dues només per a la construcció. 1) `@jsquash/webp`, devDependency nom�s de `packages/slope-build`: descodifica WebP a node (T022 el tria contra `sharp` amb la mesura de Technical Context i ho justifica al PR). 2) L'escriptor PMTiles propi (T023): el paquet `pmtiles` només llegeix, i les eines de Go o Python trencarien FR-015 (només node). Cap altra desviació de la constitució.
