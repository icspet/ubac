# Pla: terreny sense dades

Spec: [spec.md](spec.md). Cap dependència nova ni cap font de dades nova.

## Per què una capa a part

Tornar una tessel·la grisa des del lector no serveix: a z10, un arxiu té la tessel·la si en té qualsevol filla, i la part que falta hi surt transparent. A més, una tessel·la que falla ha de continuar com a fallida perquè es pugui tornar a demanar. Per això el gris és una capa pròpia, just per sota dels colors de la vista. Els colors que hi hagi la tapen; on no n'hi ha, es veu.

## El que la capa sola no resol

Sota z13, «Winter» pintava neu i el filtre podia marcar com a coincident tot el requadre d'una tessel·la gruixuda, també la part sense cap tessel·la z13: allà les classes són transparents, igual que sota 30°. El gris de sota quedava tapat. Els dos pintors demanen ara els forats de la tessel·la a la mateixa funció i els deixen sense pintar.

## Peces que ja hi ha

| Peça | Aquí |
|---|---|
| `UNKNOWN_COLOUR` i `UNKNOWN_OPACITY` (`sun/paint.ts`) | Passen a un lloc comú i «Sun» els llegeix d'allà |
| `hasClassTile` (`slope/class-source.ts`) | Diu si hi ha una tessel·la llegint només l'índex |
| `createCoverageChecker` (`slope/coverage.ts`) | Memòria de cobertura per tessel·la z13 |
| `winterCoverage` (`layers/winter-layer.ts`) | La mateixa pregunta, amb pendent i bosc |
| `watchFailedTiles` (`reveal/reveal.ts`) | Les tessel·les que han fallat i encara són a la vista |
| `coveringTiles` (`TileCover`, `layers/slope-layer.ts`) | Les tessel·les que es veuen |
| `filterStatus` (`slope/filter-controls.ts`) | Ja té els textos de cap dada i d'una part |

## Codi

- `packages/map-engine/src/unknown/`, funcions pures amb proves abans:
  - De les tessel·les visibles a les zones que falten. Es baixa per la piràmide: si una tessel·la no hi és, cap filla no hi és, i és un sol rectangle. Si hi és, es miren les filles fins a z13. A partir de z13 mana la tessel·la z13 que la conté.
  - Els rectangles de germanes que falten totes s'ajunten en el de la mare.
  - De les tessel·les fallides als seus rectangles.
  - Sortida: GeoJSON i un resum (`none`, `part`, `all` per als forats; si hi ha lectures fallides).
- `packages/map-engine/src/layers/unknown-layer.ts`: una font GeoJSON i una capa `fill` per al mapa, que serveix a la vista activa. La recalcula quan el mapa s'atura i quan una tessel·la falla o arriba. Cancel·la la feina d'una vista anterior.
- El resum substitueix els 11 punts de `useSlopeCoverage` a «Slope» i «Winter»: una sola resposta per al mapa i la llegenda. El codi que quedi sense ús s'esborra. `viewSamplePoints` es queda, perquè `aerial/area.ts` el fa servir.
- `apps/web/src/ui/`: una entrada de llegenda compartida per a les vistes i «Sun», i la nota al panell d'una línia amb el patró de `ViewNotes`.

## Riscos

- **Moltes tessel·les a z9 i z10**: en una vista inclinada, el fons demana z8, amb 1.024 filles a z13 per tessel·la. La primera tasca mesura quantes preguntes i quants ms costa una pantalla de 1440 x 900 inclinada. Si passa de 4 ms seguits, es reparteix en trossos.
  Mesurat amb els arxius reals a 1440 x 900, z10, sense el mapa dibuixant, a tres vistes de 60° i 80°: entre 5.800 i 18.900 preguntes. Amb els índexs ja llegits, el tros més llarg és de 2,3 ms (3,4 ms amb la CPU frenada 4 vegades) i el total, entre 0,2 i 0,6 s. La primera passada, que descomprimeix i interpreta els índexs, arriba a 6,3 ms (27 ms frenada): passa del límit una vegada, perquè la lectura d'un índex no es pot trossejar.
- **JS**: 497,0 de 500 KB. Si el total passa de 500, es para i decideix l'Alex.
- **Tessel·la fallida al filtre**: el filtre porta el seu propi compte de tessel·les (`FilterTiles`). S'ha de mirar si la fallida també arriba a `watchFailedTiles`; si no, la llista surt del filtre.

## Proves

- Unitàries: forat a cada nivell de la piràmide, mare amb filles que falten, z14 i z15, forat i fallida alhora, resposta cancel·lada, índex que no es pot llegir.
- Playwright, mapa `real`: cobertura parcial amb els arxius de prova de `e2e/fixtures/slope` a z10, z12 i z14, llegint el color de punts a banda i banda del límit; lectures tallades i recuperades a cada vista.
- Playwright, mapa `light`: llegendes i panell a 390 px.
- Mirar-ho amb les dades reals: la vora de la zona coberta dels Pirineus i dels Alps.
