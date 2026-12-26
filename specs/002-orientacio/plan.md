# Implementation Plan: Orientació (noms, bruixola i cercador)

**Branch**: `002-orientacio` | **Date**: 2026-12-18, aprovat per l'Alex el mateix dia | **Spec**: [spec.md](./spec.md)

Decisions de l'Alex del 2026-12-18 (`spec.md`, Decisions 1 a 9): opció A per als noms (extracte de Protomaps a z14 més `ubac-muntanya`), pistes neutres, sense itineraris d'esquí de muntanya, cota "3143 m", bruixola a dalt al centre que manté la inclinació, noms d'OSM tal com són, etiquetes sempre actives, Photon públic ara i índex propi a llarg termini, i els llindars de densitat proposats fins a la sessió amb l'Alex.

## Summary

Tres peces independents, cada una amb les seves tasques:

1. **Noms al mapa** (US1). Dos arxius PMTiles vectorials que cobreixen les regions construïdes (Pirineus i Alps), servits igual que el pendent (carpeta local amb peticions de rang ara, R2 després): a) un extracte del mapa base diari de Protomaps per a carreteres, pistes forestals, pobles, aigua i límits; b) una capa pròpia de muntanya, `ubac-muntanya`, construïda amb Planetiler i un esquema YAML (sense codi Java), amb cims amb cota, colls, serralades, valls, glaceres, paratges, refugis, estacions d'esquí, remuntadors i pistes, i amb les franges de zoom de la spec. La capa pròpia cal perquè el mapa base estàndard no té el que l'Alex demana (Recerca 2). L'estil viu a `packages/map-engine` amb els tokens; els glifs d'Atkinson es generen una vegada i es serveixen com a fitxers estàtics.
2. **Bruixola** (US3). Un control propi a dalt al centre que substitueix la `NavigationControl`: un botó rodó de 48 px amb les lletres N, E, S i W dretes i fixes i una agulla que gira amb el rumb per CSS `transform` (decisió 14 de la spec), sense renderitzar React a cada fotograma.
3. **Cercador** (US2). Un combobox propi (sense llibreria) que consulta el servei públic de Photon amb la caixa d'Europa i el biaix de la vista, i porta la càmera al resultat amb una regla per tipus. Reserva: Nominatim, només amb Enter.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), React 19; construcció de dades amb eines fora de línia (Planetiler, CLI `pmtiles`), sense codi nou al client per a elles
**Primary Dependencies**: maplibre-gl 6 i pmtiles 4 (ja hi són). Cap dependència nova al client. Eines noves només al portàtil de construcció: Planetiler 0.11 (Java 25 o posterior) i el CLI `pmtiles` de Protomaps (un binari de Go)
**Storage**: `basemap.pmtiles` i un `ubac-muntanya-<regió>.pmtiles` per regió a `UBAC_BASEMAP_DIR` (local) i R2 (desplegament); glifs PBF a `apps/web/public/glyphs/`
**Testing**: Vitest per a les funcions pures (estil, franges, ordre d'etiquetes, format de la cota, regla de càmera per tipus, normalització de resultats, rumb de la bruixola); Playwright per a l'e2e amb un arxiu de prova comès i respostes de cerca gravades; baselines visuals; mesura de rendiment a `perf.spec.ts`
**Target Platform**: navegadors moderns d'escriptori i mòbil (WebGL2)
**Performance Goals**: SC-005 (p95 de fotograma de 20 ms a l'escriptori i 40 ms al mòbil emulat en òrbita amb noms i pendent), SC-010 (15 KB gzip o menys de JS afegit)
**Constraints**: pressupost de bundle 420 KB gzip; cost afegit 0 EUR; cap crida a tercers fora del cercador

## Constitution Check

- I. Cap text diu "safe", "recommended" ni res semblant (FR-008); els remuntadors i les pistes no diuen si estan oberts; els itineraris d'esquí de muntanya d'OSM queden fora (decisió 3). Les etiquetes no són una capa de risc: no cal data ni butlletí, però la font (OSM) es cita a l'atribució. ✓
- II. Colors i lletres dels tokens; cap color càlid a etiquetes ni línies, i un test ho comprova (SC-012). Les pistes no fan servir els colors de dificultat, amb una excepció (#144): a la vista Relief, sense cap línia oberta, les de descens d'estació porten el color del seu grau (FR-022). La bruixola i el cercador es dissenyen abans amb `/ubac-mockups` i porten baseline visual. ✓
- IV. Les decisions d'estil i de càmera són funcions pures a `packages/map-engine` amb tests unitaris; el comportament visible té e2e sense xarxa externa (arxiu de prova i respostes gravades). ✓
- V. **Risc principal.** La col·locació d'etiquetes (`symbol`) de MapLibre i la detecció de col·lisions corren al fil principal, i amb relleu 3D i inclinació s'han de refer en cada moviment de càmera. La descodificació de tessel·les vectorials va als workers de MapLibre. Mitigació: franges de zoom i graella de densitat a la construcció (menys símbols per tessel·la), `symbol-sort-key`, cap etiqueta de línia (`symbol-placement: line`) fora de valls i glaceres. Mesura: SC-005 a `perf.spec.ts` amb i sense noms, abans de fixar les franges. ✓, condicionat a la mesura.
- VI. **Fonts noves**: OpenStreetMap (ODbL) via Protomaps i via la nostra construcció, i el servei Photon de komoot per a la cerca. Llicència: obra produïda d'ODbL, cal "© OpenStreetMap contributors" visible (FR-010). Crida nova a tercers: Photon rep el text que escriu l'usuari i el centre de la vista arrodonit a 0,1° (uns 10 km) i el zoom arrodonit a un enter, sense cookies; el motiu és FR-015 i es diu a FR-018. Cost: 0 EUR (Recerca 5). ✓
- VII. Cap dependència nova al client. Dues eines noves, totes dues només per construir dades al portàtil. Alternativa més simple descartada: el mapa base de Protomaps tal com és, perquè no compleix FR-001 ni FR-004 (Recerca 2). ✓

## Recerca

### 1. Etiquetes d'OSM que porten el que es vol

| Classe | Etiquetes d'OSM | Notes |
| --- | --- | --- |
| Cim | `natural=peak` amb `name`, `ele`, `prominence` (poc freqüent) | `ele` en metres, de vegades amb " m" o text; es llegeix com a número i si no, es descarta |
| Coll, port | `natural=saddle`, `mountain_pass=yes` (a nodes de camí) | "Port de la Bonaigua" és `mountain_pass=yes` (Photon, 2026-12-18) |
| Serralada | `natural=mountain_range` | Poc mapejat i amb geometries variades; es prova a la construcció |
| Vall | `natural=valley` (línia) | "Val Ferret" ho és; "Vall d'Incles" no ho està (cobertura desigual) |
| Glacera | `natural=glacier` amb `name` (sovint multipolígon) | "Gornergletscher" i "Grenzgletscher" són relacions `natural=glacier` |
| Alp, paratge | `place=locality`, `place=isolated_dwelling` | "Alpe Stofful Superiore" és `place=locality` |
| Poble, llogaret | `place=city`, `town`, `village`, `hamlet`, `neighbourhood` | "Pestarena" és `place=neighbourhood` |
| Refugi | `tourism=alpine_hut` (guardat), `tourism=wilderness_hut` (no guardat) | "Refugi de Colomèrs" és `tourism=alpine_hut` |
| Estació d'esquí | `landuse=winter_sports` amb `name` | "Ordino-Arcalís" ho és, amb caixa |
| Remuntador | `aerialway=cable_car`, `gondola`, `mixed_lift`, `chair_lift`, `drag_lift`, `t-bar`, `j-bar`, `platter`, `rope_tow`, `magic_carpet` | |
| Pista d'esquí | `piste:type=downhill` (i `nordic`), `piste:difficulty`, `piste:name` o `name` | `piste:type=skitour` queda fora (decisió 3) |
| Pista forestal | `highway=track`, `tracktype` | |

Les cotes de la spec (Aneto, Pica d'Estats, Dufourspitze) són les d'OSM a la data de construcció; l'e2e llegeix l'esperat de l'arxiu de prova, no d'una xifra escrita al test.

### 2. Què porta el mapa base estàndard de Protomaps

Comprovat al codi del perfil (`protomaps/basemaps`, `tiles/src/main/java/com/protomaps/basemap/layers/`, versió 4.15.2 de la construcció del 2026-12-18):

| Necessitat | Al mapa base estàndard? |
| --- | --- |
| Cims amb cota | Sí: capa `pois`, `kind=peak`, atribut `elevation` (enter, de `ele`). Però a partir de z13; només els cims amb molt trànsit a Wikipedia (QRank) baixen a z11 o z12 |
| Refugis | Sí, `kind=alpine_hut` i `wilderness_hut`, però a z15 |
| Remuntadors | Només `aerialway=cable_car` (capa `roads`, `kind=aerialway`, des de z11). Cap telecabina, telecadira ni teleesquí |
| Pistes d'esquí | No |
| Estacions d'esquí | Només com a POI genèric `winter_sports` a z15 |
| Colls, serralades, valls, noms de glacera | No |
| Pobles i llogarets | Sí, capa `places`: pobles des de z10 a z11, llogarets des de z11 a z12 |
| Pistes forestals | Sí, capa `roads`, `kind=path`, `kind_detail=track`, des de z12 |
| Carreteres, aigua, límits | Sí |

Conclusió: el mapa base estàndard serveix per a carreteres, pobles, aigua i límits, però no per a la muntanya. Amb ell sol, a la vista Pirineus (z11,6) no hi hauria quasi cap cim, cap telecadira ni cap refugi. Cal una capa pròpia.

### 3. Opcions per a les dades de noms

- **A (triada per l'Alex, decisió 1)**: extracte del mapa base de Protomaps (`pmtiles extract` amb la caixa de cada regió) més una capa pròpia `ubac-muntanya` amb Planetiler i un esquema YAML. El YAML de Planetiler ja té el que cal: `min_zoom` per expressió, `sort_key_descending` (per cota i, per desempatar, prominència), `point_label_grid` (límit de punts per cel·la de la graella a les zooms baixes, que dona la densitat relativa: el cim més alt de cada zona guanya, tant als Pirineus com als Alps), `polygon_point_on_surface` per als noms de glacera i d'estació. Carreteres i pobles els fa bé el mapa base (generalització i fusió de línies, que el YAML no fa).
- **B**: només una construcció pròpia amb Planetiler per a tot. Arxius més petits (sense edificis ni POI urbans), però les carreteres i els pobles els hauríem de fer i mantenir nosaltres.
- **C**: OpenFreeMap (esquema OpenMapTiles, allotjat i gratuït). Té cims amb cota des de z7 i tots els remuntadors, però no té pistes ni noms de vall, i cada tessel·la seria una crida a un tercer (constitució VI). Descartada.

Construcció de la capa pròpia: Planetiler llegeix un PBF de Geofabrik. Mides a 2026-12-18: `alps-latest.osm.pbf` 2,35 GB; per als Pirineus no hi ha extracte: `spain` (1,51 GB) més `france` (5,14 GB) més `andorra` (3,5 MB) amb `--bounds`, o una sola passada sobre `europe` per a les dues regions. La tasca de construcció tria el camí i en desa el temps.

### 4. Mida dels arxius

Extracte de Protomaps (construcció `20261218.pmtiles`, 140,5 GB el planeta). Mesura per mostreig: 40 tessel·les a l'atzar per zoom dins la caixa de cada regió, mitjana per nombre de tessel·les, llegit amb `pmtiles` des de node (script a la PR, no comès). Ordre de magnitud, no mida exacta:

| Regió (caixa de la spec 001) | z0 a z14 | z0 a z15 |
| --- | --- | --- |
| Pirineus (42,2 a 43,1 N, -2,0 a 3,4 E) | uns 210 MB | uns 360 MB |
| Alps (43,8 a 48,0 N, 5,5 a 15,5 E) | uns 2,7 GB | uns 5,1 GB |

Cada zoom de més dobla la mida (z15 són el 41 % dels Pirineus i el 47 % dels Alps, sobretot edificis). Proposta: `--maxzoom=14`, i MapLibre sobreescala per sobre. La capa pròpia `ubac-muntanya` només té punts i línies de muntanya; l'estimació és de desenes de MB per regió (no mesurada; la primera construcció la mesura i la desa aquí, SC-011).

Una pantalla de mòbil a z12 llegeix unes 6 tessel·les: amb 47 KB de mitjana a z12 als Alps, uns 0,3 MB del mapa base més la capa pròpia, dins SC-010.

**Mides reals (T004 i T005, 2026-12-19, `validation.md`).** Extracte de la construcció 20261218 a z0 a z14 amb `pmtiles extract --region`: les dues regions juntes fan 2.084.583.715 bytes (2,08 GB); els Pirineus sols, 154 MB (a z13, 88 MB; a z12, 49 MB), i els Alps, uns 1,93 GB per diferència. És menys que el mostreig (210 MB i 2,7 GB). La capa pròpia `ubac-muntanya` fa 6,65 MB als Pirineus i 35,7 MB als Alps, 42 MB en total, en lloc de les desenes de MB per regió que s'havien estimat. Entre els dos arxius de noms, unes 2,13 GB per a les dues regions.

**Construcció final (T014, 2026-12-21).** Amb les franges de la T013 i Planetiler 0.11 sobre Temurin 25:

| Arxiu | Mida | Tessel·les | Temps |
| --- | --- | --- | --- |
| `basemap.pmtiles` (Pirineus i Alps, z0 a z14) | 756.472.996 bytes (756 MB) | 186.883 | 111 s per treure capes |
| `ubac-muntanya-pyrenees.pmtiles` | 6.551.658 bytes (6,55 MB) | 16.818 | 698 s (llegeix `europe.osm.pbf`, 35,8 GB) |
| `ubac-muntanya-alps.pmtiles` | 34.538.628 bytes (34,5 MB) | 83.462 | 60 s (llegeix `alps.osm.pbf`) |

El mapa base ara només porta `places`, `roads` i `water`, les capes que l'estil dibuixa (`BASEMAP_LAYERS`, amb un test que ho compara amb l'estil). `pnpm basemap:extract` les treu després de `pmtiles extract`, copiant cada capa byte a byte; `--restrip` ho fa sobre l'arxiu ja baixat. Passa de 2,08 GB a 756 MB, un 36 %: les altres capes eren el 90 % dels bytes d'una pantalla a z12 sobre la plana (T012), però al conjunt de l'arxiu pesen menys perquè carreteres i aigua són grosses a z14. Les tres juntes fan uns 0,80 GB.

**Canvis respecte del que es va proposar:** Planetiler 0.11 demana Java 25 o posterior (no 21), els esquemes YAML llegeixen un sol PBF (els Pirineus es construeixen de `europe`, no de `spain` més `france` més `andorra`) i el manifest de l'extracte porta un `sha256` (el de Node) en lloc d'un `b3sum`, que Node no calcula.

### 5. Cost (constitució VI)

- Dades: pendent (uns 2 GB, spec 001) més mapa base a z14 (uns 2,9 GB) més capa pròpia (desenes de MB): uns 5 GB, dins els 10 GB gratuïts de R2 (xifres del proveïdor, es confirmen a T034). Si es passa, 0,015 USD per GB i mes: uns cèntims. Després de la T014, els noms fan 0,80 GB (mapa base 756 MB, muntanya 41 MB): amb el pendent, uns 2,8 GB, 0 EUR al mes. Les lectures de R2 (una petició de rang per tessel·la) tenen 10 milions al mes gratuïts.
- Cercador públic de Photon: 0 EUR.
- Total afegit: 0 EUR al mes. Nota: la documentació de Protomaps demana no enllaçar `build.protomaps.com` des de l'app i copiar l'arxiu al propi emmagatzematge; ho fem.

### 6. Llicències i atribució

- OSM: ODbL 1.0. Les tessel·les són una obra produïda: cal "© OpenStreetMap contributors" visible amb l'enllaç a https://www.openstreetmap.org/copyright. Si mai publiquem un índex de cerca propi (un fitxer de noms i coordenades extret d'OSM), això és una base de dades derivada i s'ha de publicar sota ODbL.
- Protomaps basemaps: el codi és BSD-3, les tessel·les ODbL; l'atribució del mapa base és la d'OSM, i es cita "Protomaps" per cortesia.
- Planetiler: Apache-2.0 (eina de construcció, no es distribueix).
- Photon: codi Apache-2.0, dades d'OSM (ODbL); "Search by Photon, © OpenStreetMap contributors" al cercador.
- Atkinson Hyperlegible Next i Mono: SIL OFL 1.1, permet convertir-les a glifs PBF i servir-les.

### 7. Cercador: Photon i reserva

- **Photon públic** (`https://photon.komoot.io/api`). Política literal: "You can use the API for your project, but please be fair - extensive usage will be throttled", i "We do not guarantee for the availability and usage might be subject of change in the future". No hi ha límit numèric publicat ni cal clau. Té autocompletat (cerca per prefix), `bbox` (restringeix; caixa d'Europa proposada: -25, 34, 45, 72), `lat`, `lon`, `zoom` i `location_bias_scale` (biaix cap a la vista), `limit`, `lang`, filtres `osm_tag` i `layer`. Retorna `osm_key`, `osm_value`, `countrycode` i, per a àrees, `extent` (la caixa).
- **Prova feta el 2026-12-18** (servei real, amb `bbox` d'Europa): "ordino arcalis" i "ordino arcal" donen "Ordino-Arcalís" (`landuse=winter_sports`, Andorra, amb caixa) primer; "pica d'estats" dona el cim primer; "aneto" el cim primer; "refugi de colomers" el refugi primer; "port de la bonaigua" el port primer; "baqueira" dona el llogaret primer (l'estació no surt als 3 primers: cal mirar-ho a SC-002). Temps de resposta des del portàtil: de 0,20 a 0,30 s, de 0,8 a 2,4 KB per resposta. Amb `lang=en`, "dufourspitze" torna "Monte Rosa" (nom en anglès): proposta, demanar els noms locals i posar el país en anglès al client amb `Intl.DisplayNames` a partir de `countrycode` (0 bytes de dependència).
- **Ús des del client**: 250 ms d'espera després de l'última tecla, 2 caràcters mínim, `AbortController` per a la consulta anterior, `limit=10` i se'n mostren 6 després d'una reordenació lleugera per tipus (estació, cim, coll, refugi, poble abans que carrers i comerços), memòria cau en memòria de la sessió per consulta. No es fa cap consulta en obrir l'app.
- **Privadesa**: el text que s'escriu i el centre de la vista arrodonit a 0,1° van a komoot GmbH (Alemanya, RGPD). Sense cookies ni identificadors. Ubac no desa les consultes. Es diu a l'atribució del cercador i a la PR, com demana la constitució VI.
- **Reserva**: Nominatim de l'OSMF. La seva política prohibeix l'autocompletat ("you must not implement such a service on the client side using the API"), limita a 1 petició per segon, demana identificar l'aplicació (Referer o User-Agent) i guardar els resultats. Per tant només es crida amb Enter, una vegada, quan Photon ha fallat, amb el Referer de l'app.
- **Més endavant** (decisió 8: l'opció a, en una spec a part): a) un índex propi estàtic de les regions, construït amb la mateixa capa `ubac-muntanya` (noms, tipus, punt, caixa), uns quants MB comprimits, carregat només en obrir el cercador; sense tercers i útil sense connexió al mòbil; només cobreix les regions construïdes; ODbL per a l'índex. b) Photon propi: el bolcat d'Europa pesa 13,5 GB comprimit (el planeta, 27,3 GB) i la documentació recomana SSD i 64 GB de RAM per al planeta; per a Europa, un servidor amb uns 16 a 32 GB de RAM, que costaria una part gran del límit de 50 EUR (estimació, no pressupostat).

### 8. Glifs

MapLibre necessita glifs PBF per dibuixar text a les capes `symbol`. Es generen una vegada amb `maplibre/font-maker` a partir dels fitxers de les fonts (Next Regular, Bold i Italic, i Mono Medium), rangs 0 a 255, 256 a 511 (llatí i llatí ampliat A, que cobreixen el català, el francès, l'alemany, l'italià i l'eslovè) i 8192 a 8447 (puntuació general: l'apòstrof tipogràfic i la ratlla mitjana dels noms d'OSM; sense el rang, MapLibre dona un 404 per cada nom que en porta), i es comet el resultat a `apps/web/public/glyphs/` (estimat uns 0,5 MB en total, fora del bundle de JS, es baixen només els rangs que calen). La cota fa servir Mono amb una secció de `format` a `text-field`.

## Project Structure

```text
packages/map-engine/src/labels/
├── zoom-bands.ts          # bands per class (FR-004), single source for style and build docs
├── label-layers.ts        # symbol and line layers for both archives, token colours only
├── peak-label.ts          # name + mono elevation text-field, elevation parsing and format ("3143 m")
├── sources.ts             # basemap and ubac-muntanya PMTiles sources per region, base URL
└── *.test.ts              # no warm colours, bands, sort keys, elevation format
packages/map-engine/src/camera.ts            # + flyToResult: zoom, pitch and fit by result type (FR-016)
packages/map-engine/src/geocode/
├── photon.ts              # request URL, response normalisation, type mapping, re-rank
├── nominatim.ts           # Enter-only fallback
└── *.test.ts              # recorded responses, no network
apps/web/src/ui/SearchBox.tsx                 # WAI-ARIA combobox, "/" shortcut
apps/web/src/ui/Compass.tsx                   # replaces the NavigationControl icon
apps/web/src/map/MapView.tsx                  # glyphs URL, label sources, compass
apps/web/public/glyphs/                       # generated PBF glyph ranges (committed)
apps/web/e2e/fixtures/basemap/                # small committed archives for CI (under 500 KB each)
apps/web/e2e/fixtures/geocode/                # recorded Photon responses
apps/web/e2e/labels.spec.ts, search.spec.ts, compass.spec.ts
packages/basemap-build/                       # node CLI around the two offline tools (T004, T005)
├── ubac-muntanya.yml      # Planetiler schema (build tool input)
├── src/regions.ts         # region polygons, shared boxes with packages/slope-build
├── src/muntanya.ts        # pnpm basemap:muntanya, runs Planetiler (Java 25)
├── src/extract.ts         # pnpm basemap:extract, runs pmtiles extract on a pinned daily build
├── src/manifest.ts        # sources (build date, PBF date, sha256), tool versions, sizes
└── src/*.test.ts          # arguments, polygons, manifest; no network
apps/web/vite-plugin-slope-data.ts            # T028 plugin, parametrised: prefix and env variable
```

## Design notes

- **Ordre de capes**: fons, ombrejat, pendent, línies (carreteres, pistes forestals, pistes d'esquí, remuntadors), etiquetes de línia (valls, glaceres), etiquetes de punt. Les línies són de 1 a 1,5 px, `grafit` 300 a 500, discontínues per a les pistes forestals i de punts per a les pistes d'esquí, perquè no tapin el pendent.
- **Text**: nom en `grafit` 50 i halo `grafit` 950 a un 85 % amb 1,5 px; cota en Mono 13 px a la línia de sota; noms de glacera en Next Italic `grafit` 200; pobles en Next Bold 15 px. `text-pitch-alignment: viewport` i `text-rotation-alignment: viewport` per mantenir-los drets; `text-anchor: top` per als cims (sempre a sota del triangle; no `text-variable-anchor`, que recalcula cada nom a cada fotograma). El triangle és una icona afegida amb `map.addImage` des d'un SVG petit, sense fitxer de sprite.
- **Franges i densitat**: `zoom-bands.ts` diu les zooms de cada classe; la construcció de `ubac-muntanya` les fa servir com a `min_zoom`, amb `point_label_grid` als cims de z9 a z12 i `sort_key_descending` per cota i després prominència (decisió 17). Al client, `symbol-sort-key` amb el mateix ordre i un `text-padding` més gran a les zooms baixes. SC-003 es mesura amb `queryRenderedFeatures` sobre les capes d'etiquetes a vistes fixes.
- **Etiquetes tapades pel relleu**: es comprova si la versió de MapLibre amaga els símbols darrere del terreny amb inclinació; si no, la tasca ho mesura i proposa reduir la densitat de les etiquetes llunyanes (SC-007).
- **Rendiment** (SC-005): `perf.spec.ts` afegeix una òrbita automàtica de 10 s amb `requestAnimationFrame` que desa els temps de fotograma i les tasques llargues (`PerformanceObserver` de `longtask`), amb i sense les capes de noms, a l'escriptori i al mòbil emulat. Les franges i els llindars no es fixen fins tenir aquesta mesura.
- **Bruixola**: un component a dalt al centre (decisió 5), fora de les cantonades de MapLibre; es treu la `NavigationControl` de `MapView.tsx`; escolta `rotate` i `pitch` i escriu `transform: rotate(-bearing deg)` a l'agulla, mai a les lletres (compositor, sense render de React). Clic: `map.resetNorth()` (no `resetNorthPitch`), de manera que la inclinació es manté. El rumb en text es dona al nom accessible ("Reset bearing to north, bearing 135°").
- **Cercador i bruixola a la fila de dalt**: a l'escriptori, marca i interruptor del pendent a l'esquerra, bruixola al centre i cercador a la dreta (uns 360 px, on hi havia la `NavigationControl`); al mòbil, la bruixola al centre sota la fila de dalt i el cercador com a botó de 48 px a la fila de dalt, que s'obre a amplada completa. La disposició final surt de `/ubac-mockups` (T001). La llista creix des del camp (180 a 240 ms, `prefers-reduced-motion` sense animació). Cada fila: nom, tipus en anglès i país, amb les xifres en Mono si n'hi ha. El resultat triat posa una marca d'accent i actualitza l'URL (el mapa ja fa servir `hash`).
- **Servei de dades en local**: es reutilitza el plugin de T028 (`apps/web/vite-plugin-slope-data.ts`, ja a `main`), que serveix qualsevol `*.pmtiles` d'una carpeta amb peticions de rang. Es parametritza amb el prefix i la variable d'entorn i es registra dues vegades: `/slope-data/` amb `UBAC_SLOPE_DIR` (sense canvis) i `/basemap-data/` amb `UBAC_BASEMAP_DIR`. El client llegeix `VITE_BASEMAP_BASE_URL` (per defecte `/basemap-data/`). Noms dels arxius: `basemap.pmtiles` (totes les regions, `pmtiles extract --region` accepta un multipolígon) i `ubac-muntanya-pyrenees.pmtiles` i `ubac-muntanya-alps.pmtiles` (Planetiler llegeix un polígon, T004). L'estil té una font de vector per arxiu i una capa de cims per font (decisió 18 de la spec, Alex, 2026-12-20), de manera que un arxiu que falta només treu els noms d'aquella regió i no cal fusionar res per al client.
- **Arxiu de prova**: un retall de cada arxiu (una o dues tessel·les a z10 i z12 sobre l'Aneto i la Pica d'Estats) per a l'e2e, menys de 500 KB cadascun, amb la comanda per tornar-lo a generar.

## Ordre

Les tasques, les dependències i les que es poden fer en paral·lel són a [tasks.md](./tasks.md). La primera tasca de dades (T004) construeix `ubac-muntanya` als Pirineus i en mesura la mida abans de fer-ne l'estil.

## Complexity Tracking

| Peça nova | Per què | Alternativa més simple descartada |
| --- | --- | --- |
| Planetiler (Java 25), només al portàtil | Cal la capa de muntanya amb les nostres franges (Recerca 2) | El mapa base de Protomaps tal com és: cims a z13, refugis a z15, sense telecadires ni pistes |
| CLI `pmtiles` (binari de Go), només al portàtil | Retallar el mapa base per regió | Baixar el planeta sencer (140 GB) |
| Glifs PBF comesos (uns 0,5 MB) | MapLibre no dibuixa text sense glifs | Glifs d'un tercer: trencaria la tipografia de marca i seria una crida externa |
| Crida a Photon | El cercador de FR-015 | Índex propi: només les regions; queda com a opció posterior |

La spec 001 va demanar que la construcció del pendent fos només node (FR-015 de 001). Aquí no s'aplica: aquestes eines no comparteixen codi amb el client i escriure un generador de tessel·les vectorials en node seria molta més feina (VII).
