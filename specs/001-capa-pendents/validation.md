# T010: pendent contra l'ICGC en punts de control dels Pirineus

Executat el 2026-12-17. Es repeteix amb `pnpm validate:slope` (cal xarxa i el Chromium de
Playwright). L'script és `apps/web/validation/slope-icgc.validation.ts` i els punts són a
`points.ts`. L'script surt amb error mentre la diferència més gran no baixi de 3 graus, i T010 es
marca només quan passi. L'estudi de resolució és a `research-hires.md` i es repeteix amb
`pnpm validate:hires`. Aquest document és en català perquè és per a l'Alex; els identificadors
tècnics i les taules es deixen com són.

## Veredicte

**La comprovació falla amb les dades actuals (Mapterhorn z12) i T010 es queda obert.** Es tornarà
a executar quan arribi la font d'alta resolució (llegir Mapterhorn a z13 i més, pendent fins a z14,
tal com diu `research-hires.md`).

**SC-002 falla.** L'especificació demana una diferència de menys de 3 graus en 5 punts de control.
Quatre punts hi passen (el pitjor, 2,3 graus). Pedraforca difereix +4,0 graus i cau a la classe
següent.

Els cinc punts no mostren cap biaix. Una comprovació amb 20 punts més (quatre per franja) suggereix
que el terreny més dret es llegeix més baix, però és un senyal feble i no una taxa mesurada:

- La franja de 45 graus i més té només 4 punts, dels quals 2 fallen.
- Els punts s'han triat per la classe de la referència ICGC, i la classe 45+ és oberta per dalt:
  un lector amb soroll sense biaix hi llegeix més baix per força (regressió cap a la mitjana). Per
  la mateixa raó, les franges baixes semblen llegir-se més altes.
- La mitjana de -6,3 graus que en surt és, per tant, un indici, i la mida de l'efecte real no es
  coneix. Cal més punts, triats sense mirar la referència, per mesurar-lo.

## Mètode

1. Es trien cinc punts als Pirineus catalans, un per franja: menys de 30, 30-35, 35-40, 40-45 i
   45 o més. A cada massís s'ha escanejat la graella ICGC de 5 m en uns 300 m al voltant del cim
   (script `apps/web/validation/scan-points.validation.ts`, `pnpm validate:scan`). La cel·la triada
   és a una cara llisa (el pendent varia menys de 3 graus en una finestra de 35 m) i prop del mig de
   la franja. El nom és el lloc anomenat més proper, no un punt aixecat. L'escaneig reprodueix les
   cel·les dels punts extra i tres dels cinc de control; Puigmal i Pica d'Estats venen d'una versió
   anterior de l'escaneig i l'script hi troba cel·les veïnes. Aquesta tria afavoreix la
   coincidència: una cara trencada, com una cinglera o una canal, compararia pitjor (vegeu
   `research-hires.md`).
2. Referència ICGC: es llegeix la cel·la de 5 m que conté el punt i es calcula el pendent de Horn
   sobre les 3x3 cel·les del voltant (finestra de 15 m). Horn és el mètode que fa servir Ubac, així
   que només canvia la dada.
3. Valor d'Ubac: `createPointReader` de `@ubac/map-engine` (la lectura de la fitxa de punt) a zoom
   DEM 12 (el més fi que llegeix l'app), sobre el mateix arxiu Mapterhorn amb el
   `browserDemDeps().getTile` de l'app. La descodificació WebP es fa a Chromium sense interfície
   amb les mateixes opcions que `browser-image.ts`. Els límits de classe surten de `slopeClass`.
4. Es compara el pendent en graus, la classe (límits inferiors 30, 35, 40, 45) i l'altitud (US2
   demana 30 m).

## Fonts i límits

| | Ubac | Referència |
| --- | --- | --- |
| Producte | Mapterhorn planet.pmtiles, WebP Terrarium, tessel·les de 512 px | ICGC "Model d'elevacions del terreny de Catalunya", LiDAR 5 m, 2021-2023 |
| URL | https://download.mapterhorn.com/planet.pmtiles | https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif |
| Versió | fitxer del 2026-09-11, etag `fa356a37f6efbb757fe00d1767bddf01-2650` | fitxer del 2026-05-04 |
| Resolució | z12, uns 14 m per píxel a 42,5 N | 5 m, EPSG:25831, nul -9999 |
| Pàgina del servei | https://mapterhorn.com | https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Elevations/Territorial-elevations/Elevation-models |

Límits que cal tenir presents:

- L'ICGC no publica cap mapa de classes de pendent per comparar. El "WMS Slopes above 20%"
  (`https://geoserveis.icgc.cat/icgc_mp20p5m/wms/service`) només diu si un punt passa del 20 %,
  uns 11,3 graus, i no serveix per provar de 30 graus amunt. El WCS del model d'elevacions
  (`geoserveis.icgc.cat/icc_mdt/wcs/service`) i l'antic WMS d'elevacions responen 404 i es retiren.
  Per tant, la referència és un pendent calculat per nosaltres sobre el model oficial de 5 m, no un
  mapa de pendents publicat.
- El píxel d'Ubac és unes tres vegades més ample que la cel·la ICGC, i la seva finestra 3x3 abasta
  uns 42 m contra 15 m. Les formes dretes i curtes (canals, cingleres, crestes) s'hi suavitzen i la
  cara es llegeix més baixa. La columna "ICGC 15 m" recalcula la referència amb cel·les cada 3
  (separació de 15 m, mostreig puntual i no mitjana per àrea) per separar resolució i dada.
- Mapterhorn no és un model sol. Segons `research-hires.md`, a Catalunya fa servir els models
  nacionals del CNIG: MDT02 (2 m) a Pla de Beret, Pedraforca i Puigmal, i MDT05 (5 m) a Pica
  d'Estats, i no fa servir el LiDAR de l'ICGC. A z12 el píxel és de 14 m, de manera que la dada fina
  s'hi remostreja. Les diferències venen del píxel i de la font.
- La graella ICGC és LiDAR 2021-2023 i les entrades de Mapterhorn tenen altres dates. No es
  tenen en compte la neu, els despreniments ni l'any de vol.
- L'altitud ICGC és el valor de la cel·la, sense interpolar.

## Resultats (SC-002)

Pendents en graus. La diferència és Ubac menys la referència ICGC de 5 m.

| Punt | Lat, lon | ICGC 5 m | ICGC 15 m | Ubac | Diferència | Classe ICGC / Ubac | Mateixa classe | Altitud ICGC / Ubac (dif., m) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pla de Beret ski area (Val d'Aran) | 42.70406, 0.93361 | 17.9 | 19.7 | 19.6 | +1.7 | <30 / <30 | sí | 1603 / 1604 (+1) |
| Besiberri Sud massif (Vall de Boi) | 42.60418, 0.84707 | 32.5 | 32.8 | 32.4 | -0.1 | 30-35 / 30-35 | sí | 2371 / 2372 (+1) |
| Puigmal (Ripolles) | 42.38453, 2.11863 | 37.9 | 35.6 | 35.7 | -2.3 | 35-40 / 35-40 | sí | 2859 / 2864 (+5) |
| Pedraforca (Bergueda) | 42.24084, 1.70193 | 43.3 | 43.3 | 47.3 | +4.0 | 40-45 / 45+ | **no** | 2399 / 2427 (+28) |
| Pica d'Estats (Pallars Sobira) | 42.66680, 1.39902 | 49.9 | 49.9 | 50.5 | +0.7 | 45+ / 45+ | sí | 3020 / 3020 (0) |

- Diferència absoluta més gran: 4,0 graus (límit 3). Diferència mitjana amb signe: +0,8 graus.
- Coincidència de classe: 4 de 5.
- Altitud: els cinc dins de 30 m (el més gran, 28 m, a Pedraforca).
- Pedraforca: Ubac llegeix 4,0 graus més alt en aquest punt i 28 m més alt. La columna ICGC 15 m
  és igual a la de 5 m, així que el suavitzat no ho explica. A Pedraforca, Mapterhorn serveix
  CNIG MDT02 (2 m) i l'ICGC és LiDAR d'un altre vol: el píxel de Mapterhorn té altituds diferents
  de la cel·la ICGC. Si l'explica la font, la data del vol o on cau el píxel de 14 m en una cara
  dreta, no s'ha investigat. Aquest punt es llegeix més alt, però a la mateixa muntanya la
  comprovació extra té una cara que es llegeix molt més baixa (vegeu sota).

## Punts addicionals

Vint cel·les més del mateix escaneig (quatre per franja, als cinc massissos), amb el mateix codi.
No compten per al veredicte i la seva lectura és un indici. L'script en imprimeix els valors un a
un.

| Classe ICGC | Punts | Mitjana Ubac menys ICGC | Absolut més gran | 3 graus o més de diferència |
| --- | --- | --- | --- | --- |
| menys de 30 | 4 | +0,6 | 2,4 | 0 |
| 30-35 | 4 | -0,1 | 1,0 | 0 |
| 35-40 | 4 | -1,3 | 4,2 | 1 |
| 40-45 | 4 | -1,6 | 4,0 | 1 |
| 45 i més | 4 | -6,3 | 12,4 | 2 |

Les dues desviacions grans de la franja 45 i més són a cares on l'ICGC llegeix 52,3 i 49,7 graus.
Ubac hi llegeix 39,9 i 40,6. A Pedraforca la cara passa de la classe 45+ a la 35-40, i a Puigmal
de la 45+ a la 40-45.

## Troballa per a una decisió de producte

A les cares més dretes, Ubac pot pintar una cara una o dues classes per sota del model ICGC de
5 m, i a la mostra ho fa més sovint que a l'inrevés. La causa probable és la resolució: un píxel de
14 m amb una finestra 3x3 fa la mitjana en 42 m. Amb 4 punts a la franja 45+ i la selecció per la
classe de la referència (regressió cap a la mitjana), això és un senyal i no una taxa mesurada.
Importa perquè la capa és el primer que mira una esquiadora, i llegir per sota el terreny més
dret és la direcció que més pot enganyar (constitució I).

No s'ha fet aquí: l'algorisme no es toca. Decisions que van a l'Alex, ja preses el 2026-12-17:

- llegir Mapterhorn d'alta resolució (z13 i més, pendent fins a z14) amb z12 de reserva;
- demanar a Mapterhorn que afegeixi el model ICGC;
- pintar la classe més alta de cada píxel quan el mapa és allunyat;
- dir la font i la resolució a la llegenda.

Cal repetir aquesta comprovació quan la font nova funcioni, amb més punts i sense triar-los per la
classe de la referència.

## Conclusió

En cares llises, Ubac coincideix amb el model ICGC de 5 m dins de 3 graus en quatre de cinc punts
de control, i coincideix en la classe en quatre de cinc. El cinquè, Pedraforca, és 4,0 graus més alt
i canvia de classe. Pel criteri de l'especificació (SC-002), la comprovació falla. Els punts
addicionals indiquen que el terreny de 45 graus i més pot llegir-se més baix, sense que se'n pugui
dir la mida. La capa de pendent és una ajuda de lectura basada en un model d'elevació amb píxel de
14 m a z12; no diu que cap pendent sigui segur ni que sigui perillós.


---

# T011: zoom de càlcul del pendent (Zc)

Executat el 2026-12-17. Es repeteix amb `pnpm validate:zc` (uns 35 minuts, cal xarxa i el Chromium de Playwright). L'script és `apps/web/validation/zc.validation.ts` i les referències són a `zc-refs.ts`. Amb `ZC_OUT=fitxer.json` desa els punts, i amb `ZC_IN=fitxer.json` només refà les taules a partir dels punts desats, sense xarxa. No s'ha canviat cap codi de producte. Cap referència no ha necessitat compte, clau ni servei de pagament.

## Decisió

**Zc = z13, una constant per a tot Europa. No hi ha taula per regió.**

- La zoom de càlcul és la tessel·la DEM més fina de la qual es calcula el pendent. Per sobre, MapLibre sobreescala.
- Contra una referència de 5 m, z13 té un error absolut mitjà d'1,6° i z14 d'1,9°, i la diferència (0,3°) és al límit del soroll. Contra una referència de 15 m, z13 té 2,6° i z14 4,1°, i aquí la diferència és clara. z12 és clarament pitjor que z13 contra els 5 m (3,1°) i millor contra els 15 m (1,4°).
- En punts que la referència situa a 30° o més, z14 llegeix una classe inferior menys sovint que z13 contra els 5 m (26 contra 33 de 251), però més sovint contra els 15 m (51 contra 37 de 243). Parella a parella, només la diferència de 15 m és més gran que el soroll, i juga a favor de z13 (7 punts només a z13 contra 21 només a z14, prova de signes exacta p = 0,01); la de 5 m no (21 contra 14, p = 0,31). A la classe 45+ contra els 5 m, z14 llegeix inferior en 2 punts que z13 no (contra 7 a l'inrevés, p = 0,18).
- Cap regió no demostra que z14 hi sigui millor. Pirineus francesos és la que s'hi acosta (guany de 0,4°, interval de -0,0 a +0,8). Aragó, Catalunya, Alps francesos i Suïssa van igual o millor a z13.
- z13 costa 4 vegades menys tessel·les DEM que z14 quan el mapa és allunyat (4 contra 16 a z12, 64 contra 256 a z10). Això abarateix Zmin (T014).
- Una taula per regió no es justifica (constitució VII): les diferències entre regions són dins de l'interval d'error de cada mostra, i dues de les referències són febles (vegeu "Evidència feble").

**Confiança: moderada.** Estic bastant segur que z13 no és pitjor que z14 en error mitjà, i que passar de z12 a z13 millora molt el que es llegeix contra una referència de 5 m. Estic menys segur que z13 sigui equivalent a z14 en la direcció que importa (llegir una classe per sota al terreny més dret): a 45+ i contra els 5 m, z14 en té 4 de 64 i z13 9 de 64, una diferència que amb aquests punts no es pot distingir del soroll. Si l'Alex decideix que l'escala bona per jutjar el pendent és la de 5 m i que llegir per sota a 45+ pesa més que el cost de tessel·les, z14 és defensable. Amb una escala de 10 a 15 m, z13 guanya sense dubte.

## Mètode

**Ubac.** El valor d'Ubac és `createPointReader` de `@ubac/map-engine` (el camí de codi de l'app), sobre els arxius reals de Mapterhorn, a z12, z13, z14 i z15. El WebP es descodifica a Chromium com fa l'app. Les tessel·les z13 i més es llegeixen de l'arxiu regional `6-X-Y.pmtiles`. Tots els punts tenen tessel·la als quatre zooms.

**Punts.** 80 per regió, 400 en total, sense mirar la classe de la referència. Es treuen a l'atzar (generador mulberry32, llavor 20261217 més un desplaçament per regió) dins d'una caixa de muntanya de cada regió, i només es queden si:

1. l'altitud d'Ubac a z12 és igual o més gran que un mínim per regió (1.700 m a Catalunya i als Pirineus francesos, 1.900 m a Aragó, 2.000 m als Alps francesos, 2.200 m a Suïssa);
2. l'altitud d'Ubac a z12 varia 100 m o més en una creu de 300 m (màscara de relleu, també d'Ubac, no de la referència);
3. la referència té dada a tota la finestra que calen els càlculs (uns 100 m de costat al voltant del punt).

El pas 3 treu el que cau fora de Catalunya, d'Espanya, de la cobertura LiDAR HD o de la finestra d'una tessel·la de swissALTI3D, sense mirar el pendent. La màscara dóna terreny més dret que una mostra a l'atzar de tot el territori. La distribució de classes és a la taula següent.

| Regió | n | Referència | <30 | 30-35 | 35-40 | 40-45 | 45+ | Altitud mitjana (m) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 80 | ICGC LiDAR 5 m 2021-2023 | 40 | 18 | 10 | 4 | 8 | 2142 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 80 | IGN MDT05 (IDEE WCS Elevacion25830_5) | 31 | 18 | 14 | 8 | 9 | 2354 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 80 | IGN LiDAR HD MNT 0,5 m (WMS-R) | 26 | 16 | 14 | 8 | 16 | 2135 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 80 | IGN LiDAR HD MNT 0,5 m (WMS-R) | 27 | 13 | 15 | 13 | 12 | 2482 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 80 | swissALTI3D 0,5 m | 25 | 17 | 15 | 4 | 19 | 2676 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 400 | ICGC LiDAR 5 m 2021-2023; IGN MDT05 (IDEE WCS Elevacion25830_5); IGN LiDAR HD MNT 0,5 m (WMS-R); swissALTI3D 0,5 m | 149 | 82 | 68 | 37 | 64 | 2358 |

Les franges són la classe del pendent de referència a 5 m en el punt. A cada regió es van fer entre 200 i 456 tirades per arribar a 80 punts (vegeu la sortida de l'script per al detall de rebutjos). Entre els 400 punts, 149 (37 %) són per sota de 30° i 251 (63 %) són terreny pintat.

**Escales de la referència.** Una referència fina i un píxel de 14 m no mesuren el mateix. Per això hi ha dues maneres de comparar, i totes dues es mostren.

- *Escala igualada* (matched): la referència es calcula a la mida de píxel de cada zoom (14,1 m a z12, 7,0 m a z13, 3,5 m a z14, 1,8 m a z15 a 42,5 N). Les 9 alçades del Horn 3x3 són la mitjana de la referència per cel·la, sobre la graella de píxels d'Ubac centrada al píxel que llegeix Ubac. Hi ha també una variant que mostreja al centre de cel·la sense fer la mitjana. Aquesta escala diu si el pipeline de Mapterhorn conserva la dada. No diu quina zoom és millor, perquè cada zoom es compara amb ell mateix.
- *Escala fixa*: Horn 3x3 amb cel·la de 5 m (finestra de 15 m, la de T010 i SC-002) i amb cel·la de 15 m (finestra de 45 m, l'escala d'una línia d'esquí), centrat al punt. Aquesta és la que mostra l'efecte de l'escala.

Cap de les dues és "la veritat". La pregunta de producte és a quina escala volem que el color digui el pendent. L'escala igualada no ajuda a triar Zc, i per això la decisió es basa en l'escala fixa. Totes les referències es llegeixen en una graella local que respecta la convergència de meridians i l'escala de cada projecció (diferències finites de la projecció). Les mètriques són: error absolut mitjà, biaix (Ubac menys referència), P90 i màxim de l'error absolut, classe igual, i classe inferior (Ubac mostra una classe per sota de la referència: la direcció que importa per a la constitució I). Les columnes "Pintat" només compten els punts on la referència és 30° o més.

## Referències

| Regió | Referència | Consulta | Versió o data | Resolució | Origen respecte de la dada de Mapterhorn |
| --- | --- | --- | --- | --- | --- |
| Catalunya | ICGC, model d'elevacions del terreny LiDAR 5 m 2021-2023, COG | `https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif`, lectura per rang | fitxer del 2026-05-04 12:11:06 GMT | 5 m | **Diferent.** Mapterhorn serveix CNIG MDT02 i MDT05, no l'ICGC. Es manté així per decisió; la diferència és real i es nota (vegeu més avall) |
| Aragó | CNIG MDT05, pel WCS de l'IDEE | `https://servicios.idee.es/wcs-inspire/mdt`, cobertura `Elevacion25830_5`, WCS 2.0.1 | servei en viu, consultat el 2026-12-17, sense versió | 5 m | **Mateix productor, resolució menor.** Mapterhorn hi serveix MDT02 (2 m). **Feble** |
| Pirineus francesos i Alps francesos | IGN, MNT LiDAR HD, com a ràster | `https://data.geopf.fr/wms-r/wms`, capa `IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`, EPSG:2154, `image/x-bil;bits=32`, píxel de 0,5 m, Llicència Oberta 2.0 | servei en viu, consultat el 2026-12-17, sense versió | 0,5 m | **Mateix.** Mapterhorn hi serveix MNT LiDAR HD (`frhd*`) |
| Suïssa | swisstopo, swissALTI3D, COG de 0,5 m | STAC `https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d`, la tessel·la d'1 km més recent per punt: 100 tessel·les (9 del 2022, 64 del 2024, 27 del 2025), identificadors a la sortida de l'script | col·lecció actualitzada el 2026-09-26 | 0,5 m | **Mateix.** Mapterhorn hi serveix swissALTI3D (`swissalti3d`) |

Arxius Mapterhorn llegits (`HEAD` el 2026-12-17):

| Arxiu | Mida (bytes) | Última modificació | etag |
| --- | --- | --- | --- |
| `planet.pmtiles` (z12) | 355 579 263 191 | 2026-09-11 | `fa356a37f6efbb757fe00d1767bddf01-2650` |
| `6-31-23.pmtiles` | 195 284 593 672 | 2026-09-12 | `5364afbca86c33efe2d16e0e27798023-1455` |
| `6-32-23.pmtiles` | 313 828 957 273 | 2026-09-12 | `02727c2912042b120694175173b99f02-2339` |
| `6-33-22.pmtiles` | 614 918 478 203 | 2026-09-13 | `6045fc990cc7fab8e5669290a7512ca5-4582` |
| `6-33-23.pmtiles` | 123 805 400 099 | 2026-09-13 | `b9f8221d3719cf4a518a1c8965b69a88-923` |

Què no s'ha pogut fer, dit clarament:

- **Aragó no té referència MDT02.** El CNIG només serveix MDT02 pel seu centre de descàrregues (sense servei OGC; el WCS de l'IDEE només té 5 m). La consulta d'un script a la seva API de fitxers va respondre 403, i no he insistit per altres vies. Per això Aragó es compara amb MDT05, que és del mateix productor però de 5 m contra els 2 m que serveix Mapterhorn. Si l'Alex vol una referència millor a Aragó, algú ha de baixar a mà unes quantes fulles MDT02 de la zona (Aneto, Posets, Monte Perdido) amb el navegador.
- **França: RGE ALTI no serveix de reserva.** A la primera passada, 11 de 160 punts francesos no tenien LiDAR HD i es va provar amb la capa `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES` (RGE ALTI) del mateix servei. Diferia de Mapterhorn entre 69 i 205 m d'altitud en 7 d'aquests 11 punts, mentre que el LiDAR HD coincideix amb Mapterhorn a menys d'1,5 m en tots els altres. No he investigat per què. La passada final fa servir només LiDAR HD i rebutja els punts sense dada. Això probablement explica que l'estudi anterior (`research-hires.md`), que feia servir el servei d'altimetria de l'IGN per cel·la propera, veiés l'error pujar amb la zoom als Pirineus francesos.
- **Catalunya fa servir una dada d'un altre productor** (ICGC, LiDAR 2021-2023) que no és la de Mapterhorn (CNIG). L'altitud difereix en -1,3 m de mitjana, i en un punt de 99 m.

## Resultats

Altitud d'Ubac menys la de la referència al centre del píxel. Serveix per comprovar que Ubac i la referència parlen del mateix terreny.

| Regió | z12 mitjana | z12 mitjana abs. | z14 mitjana | z14 mitjana abs. | z14 màx. abs. |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | -1,3 | 1,8 | -1,3 | 1,8 | 99,2 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | -1,3 | 1,4 | -1,2 | 1,4 | 4,4 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | -0,0 | 0,5 | +0,0 | 0,1 | 1,1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | +0,0 | 0,4 | +0,0 | 0,1 | 1,4 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | +0,1 | 0,8 | +0,1 | 0,2 | 2,2 |

LiDAR HD i swissALTI3D coincideixen amb Mapterhorn a 0,1 a 0,2 m de mitjana absoluta a z14. Catalunya és l'únic cas amb diferències grans, de 99 m en el pitjor punt (42,4144 N, 2,2126 E).

### Escala fixa de 5 m

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z12 | 80 | 3,0 | -0,2 | 7,8 | 20,1 | 62/80 | 9/80 | 40 | 3,0 | -1,3 | 26/40 | 9/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z13 | 80 | 1,6 | -0,2 | 3,4 | 12,7 | 68/80 | 6/80 | 40 | 1,7 | -0,5 | 32/40 | 6/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z14 | 80 | 1,7 | +0,2 | 3,8 | 10,7 | 68/80 | 7/80 | 40 | 1,9 | -0,0 | 29/40 | 7/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z15 | 80 | 2,9 | +0,6 | 6,4 | 10,2 | 57/80 | 9/80 | 40 | 3,6 | +0,3 | 21/40 | 9/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z12 | 80 | 2,3 | -0,8 | 4,1 | 22,6 | 64/80 | 11/80 | 49 | 2,7 | -1,3 | 34/49 | 11/49 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z13 | 80 | 1,5 | -0,1 | 3,1 | 7,2 | 70/80 | 6/80 | 49 | 1,4 | -0,2 | 39/49 | 6/49 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z14 | 80 | 2,7 | +0,3 | 5,8 | 15,2 | 67/80 | 4/80 | 49 | 2,9 | +0,2 | 37/49 | 4/49 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z15 | 80 | 4,1 | +0,2 | 8,5 | 19,3 | 47/80 | 15/80 | 49 | 4,9 | +0,1 | 20/49 | 15/49 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z12 | 80 | 2,5 | -0,3 | 5,9 | 11,4 | 62/80 | 7/80 | 54 | 2,6 | -0,6 | 37/54 | 7/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z13 | 80 | 1,7 | -0,1 | 3,8 | 11,1 | 67/80 | 6/80 | 54 | 1,6 | -0,1 | 43/54 | 6/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z14 | 80 | 1,3 | +0,3 | 3,2 | 7,3 | 72/80 | 3/80 | 54 | 1,4 | +0,5 | 46/54 | 3/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z15 | 80 | 2,9 | +0,5 | 6,9 | 18,4 | 59/80 | 8/80 | 54 | 3,1 | +0,3 | 35/54 | 8/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z12 | 80 | 3,1 | +0,1 | 5,9 | 17,0 | 48/80 | 18/80 | 53 | 3,2 | -0,4 | 25/53 | 18/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z13 | 80 | 1,3 | -0,1 | 3,2 | 5,8 | 67/80 | 8/80 | 53 | 1,3 | -0,2 | 42/53 | 8/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z14 | 80 | 1,4 | +0,3 | 3,3 | 11,5 | 72/80 | 2/80 | 53 | 1,5 | +0,6 | 45/53 | 2/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z15 | 80 | 2,9 | +1,2 | 4,8 | 27,3 | 63/80 | 9/80 | 53 | 2,9 | +1,3 | 37/53 | 9/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z12 | 80 | 4,5 | -1,7 | 10,3 | 31,3 | 51/80 | 19/80 | 55 | 5,3 | -2,7 | 29/55 | 19/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z13 | 80 | 2,0 | -0,5 | 5,7 | 15,0 | 68/80 | 7/80 | 55 | 2,1 | -0,9 | 43/55 | 7/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z14 | 80 | 2,2 | +0,3 | 5,2 | 23,6 | 62/80 | 10/80 | 55 | 2,5 | +0,1 | 38/55 | 10/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z15 | 80 | 4,1 | +1,4 | 10,6 | 17,4 | 59/80 | 9/80 | 55 | 4,2 | +1,4 | 37/55 | 9/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z12 | 400 | 3,1 | -0,6 | 6,5 | 31,3 | 287/400 | 64/400 | 251 | 3,4 | -1,3 | 151/251 | 64/251 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z13 | 400 | 1,6 | -0,2 | 3,4 | 15,0 | 340/400 | 33/400 | 251 | 1,6 | -0,4 | 199/251 | 33/251 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z14 | 400 | 1,9 | +0,3 | 4,6 | 23,6 | 341/400 | 26/400 | 251 | 2,0 | +0,3 | 195/251 | 26/251 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z15 | 400 | 3,4 | +0,8 | 8,0 | 27,3 | 285/400 | 50/400 | 251 | 3,7 | +0,7 | 150/251 | 50/251 |

### Escala fixa de 15 m

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z12 | 80 | 1,4 | +0,3 | 3,0 | 13,4 | 66/80 | 7/80 | 39 | 1,3 | +0,2 | 28/39 | 7/39 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z13 | 80 | 2,4 | +0,3 | 7,3 | 17,4 | 72/80 | 4/80 | 39 | 2,2 | +0,6 | 33/39 | 4/39 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z14 | 80 | 3,4 | +0,7 | 9,4 | 20,2 | 65/80 | 8/80 | 39 | 3,2 | +0,9 | 27/39 | 8/39 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z15 | 80 | 4,6 | +1,1 | 9,8 | 24,1 | 54/80 | 11/80 | 39 | 4,9 | +0,9 | 19/39 | 11/39 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z12 | 80 | 1,3 | +0,3 | 2,6 | 9,0 | 67/80 | 6/80 | 47 | 1,3 | +0,2 | 36/47 | 6/47 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z13 | 80 | 2,5 | +1,0 | 6,1 | 14,1 | 63/80 | 6/80 | 47 | 2,3 | +0,7 | 34/47 | 6/47 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z14 | 80 | 4,0 | +1,4 | 8,3 | 28,5 | 57/80 | 8/80 | 47 | 3,5 | +0,6 | 29/47 | 8/47 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z15 | 80 | 5,3 | +1,3 | 11,8 | 24,0 | 48/80 | 15/80 | 47 | 5,6 | +0,4 | 22/47 | 15/47 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z12 | 80 | 1,2 | +0,4 | 3,1 | 8,8 | 69/80 | 3/80 | 54 | 1,1 | +0,4 | 44/54 | 3/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z13 | 80 | 2,5 | +0,6 | 6,7 | 14,0 | 62/80 | 8/80 | 54 | 2,5 | +0,9 | 39/54 | 8/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z14 | 80 | 3,7 | +1,0 | 8,9 | 17,7 | 61/80 | 8/80 | 54 | 3,8 | +1,4 | 36/54 | 8/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z15 | 80 | 4,9 | +1,2 | 12,2 | 19,6 | 49/80 | 13/80 | 54 | 4,9 | +1,2 | 26/54 | 13/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z12 | 80 | 1,1 | +0,5 | 2,1 | 8,9 | 70/80 | 2/80 | 53 | 1,2 | +0,6 | 45/53 | 2/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z13 | 80 | 2,3 | +0,3 | 5,1 | 13,3 | 53/80 | 11/80 | 53 | 2,6 | +0,4 | 30/53 | 11/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z14 | 80 | 4,0 | +0,7 | 6,9 | 21,2 | 43/80 | 14/80 | 53 | 4,5 | +0,7 | 20/53 | 14/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z15 | 80 | 5,0 | +1,6 | 8,6 | 32,5 | 44/80 | 15/80 | 53 | 5,3 | +1,6 | 21/53 | 15/53 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z12 | 80 | 1,9 | +0,3 | 3,5 | 19,7 | 68/80 | 6/80 | 50 | 2,1 | -0,2 | 40/50 | 6/50 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z13 | 80 | 3,4 | +1,5 | 7,7 | 32,2 | 57/80 | 8/80 | 50 | 3,3 | +0,7 | 32/50 | 8/50 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z14 | 80 | 5,3 | +2,3 | 11,3 | 37,3 | 46/80 | 13/80 | 50 | 5,6 | +1,6 | 23/50 | 13/50 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z15 | 80 | 7,3 | +3,5 | 19,9 | 40,0 | 45/80 | 13/80 | 50 | 7,4 | +2,2 | 24/50 | 13/50 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z12 | 400 | 1,4 | +0,4 | 2,9 | 19,7 | 340/400 | 24/400 | 243 | 1,4 | +0,2 | 193/243 | 24/243 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z13 | 400 | 2,6 | +0,8 | 6,0 | 32,2 | 307/400 | 37/400 | 243 | 2,6 | +0,7 | 168/243 | 37/243 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z14 | 400 | 4,1 | +1,2 | 9,4 | 37,3 | 272/400 | 51/400 | 243 | 4,2 | +1,1 | 135/243 | 51/243 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z15 | 400 | 5,4 | +1,7 | 11,8 | 40,0 | 240/400 | 67/400 | 243 | 5,6 | +1,3 | 112/243 | 67/243 |

### Escala igualada

Mitjana de les cel·les de la referència a la mida de píxel de cada zoom.

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z12 | 80 | 0,6 | +0,1 | 0,9 | 12,2 | 77/80 | 2/80 | 41 | 0,5 | -0,2 | 39/41 | 2/41 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z13 | 80 | 1,0 | -0,0 | 1,9 | 13,3 | 74/80 | 4/80 | 41 | 0,9 | -0,4 | 37/41 | 4/41 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z14 | 80 | 1,4 | +0,1 | 2,8 | 11,4 | 71/80 | 6/80 | 40 | 1,5 | -0,2 | 31/40 | 6/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | z15 | 80 | 3,0 | +0,5 | 6,4 | 10,4 | 56/80 | 10/80 | 40 | 3,3 | +0,3 | 20/40 | 10/40 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z12 | 80 | 0,6 | +0,1 | 1,5 | 3,3 | 72/80 | 3/80 | 46 | 0,6 | -0,0 | 39/46 | 3/46 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z13 | 80 | 1,6 | +0,2 | 3,2 | 12,7 | 71/80 | 3/80 | 47 | 1,7 | -0,1 | 40/47 | 3/47 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z14 | 80 | 2,7 | +0,1 | 5,8 | 13,8 | 66/80 | 6/80 | 51 | 2,8 | +0,0 | 38/51 | 6/51 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | z15 | 80 | 4,0 | -0,2 | 8,9 | 16,2 | 50/80 | 15/80 | 52 | 4,8 | -0,2 | 25/52 | 15/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z12 | 80 | 0,1 | +0,0 | 0,3 | 0,6 | 78/80 | 0/80 | 52 | 0,1 | +0,0 | 51/52 | 0/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z13 | 80 | 0,1 | -0,1 | 0,3 | 0,5 | 80/80 | 0/80 | 56 | 0,1 | -0,1 | 56/56 | 0/56 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z14 | 80 | 0,1 | +0,0 | 0,4 | 0,5 | 78/80 | 1/80 | 54 | 0,1 | +0,0 | 52/54 | 1/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | z15 | 80 | 0,1 | +0,0 | 0,3 | 0,5 | 80/80 | 0/80 | 55 | 0,1 | -0,0 | 55/55 | 0/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z12 | 80 | 0,2 | +0,0 | 0,4 | 0,5 | 79/80 | 1/80 | 54 | 0,2 | +0,0 | 53/54 | 1/54 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z13 | 80 | 0,1 | +0,0 | 0,3 | 0,6 | 78/80 | 1/80 | 55 | 0,1 | +0,0 | 53/55 | 1/55 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z14 | 80 | 0,1 | +0,0 | 0,3 | 0,6 | 78/80 | 1/80 | 52 | 0,1 | +0,0 | 51/52 | 1/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | z15 | 80 | 0,1 | -0,0 | 0,3 | 0,4 | 77/80 | 2/80 | 52 | 0,1 | +0,0 | 49/52 | 2/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z12 | 80 | 0,2 | +0,0 | 0,3 | 0,7 | 78/80 | 1/80 | 51 | 0,1 | -0,0 | 49/51 | 1/51 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z13 | 80 | 0,2 | -0,0 | 0,3 | 0,5 | 80/80 | 0/80 | 52 | 0,1 | -0,0 | 52/52 | 0/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z14 | 80 | 0,1 | +0,0 | 0,3 | 0,5 | 80/80 | 0/80 | 52 | 0,1 | +0,0 | 52/52 | 0/52 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | z15 | 80 | 0,2 | -0,0 | 0,4 | 0,5 | 78/80 | 1/80 | 56 | 0,2 | -0,1 | 54/56 | 1/56 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z12 | 400 | 0,3 | +0,0 | 0,7 | 12,2 | 384/400 | 7/400 | 244 | 0,3 | -0,0 | 231/244 | 7/244 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z13 | 400 | 0,6 | +0,0 | 1,4 | 13,3 | 383/400 | 8/400 | 251 | 0,5 | -0,1 | 238/251 | 8/251 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z14 | 400 | 0,9 | +0,0 | 2,7 | 13,8 | 373/400 | 14/400 | 249 | 0,9 | -0,0 | 224/249 | 14/249 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | z15 | 400 | 1,5 | +0,1 | 4,6 | 16,2 | 341/400 | 28/400 | 255 | 1,6 | +0,0 | 203/255 | 28/255 |

Amb LiDAR HD i swissALTI3D l'error és de 0,1° a 0,2° a tots els zooms: les tessel·les de Mapterhorn z12 a z15 són la dada de la font reduïda a la mida del píxel, i Ubac la llegeix bé. Catalunya i Aragó pugen amb la zoom perquè la referència té cel·les de 5 m i un píxel de z14 (3,5 m) o z15 (1,8 m) ja no la pot resoldre: això és un límit de la referència, no un error d'Ubac. El mostreig puntual en comptes de la mitjana dona el mateix quadre (error absolut mitjà total 0,6°, 0,8°, 1,1° i 1,7° a z12, z13, z14 i z15).

### Error per franja de pendent

Franja de la referència, a escala fixa de 5 m. Cada cel·la: error absolut mitjà, biaix, màxim absolut (n). Cal llegir-ho amb la cautela habitual: triar per la referència fa que les franges extremes semblin tenir biaix per regressió cap a la mitjana, fins i tot amb un lector sense biaix.

| Regió | Franja de la referència | z12 | z13 | z14 | z15 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | <30 | 3,0, +1,0, 20,1 (40) | 1,5, +0,2, 12,7 (40) | 1,5, +0,5, 10,7 (40) | 2,3, +0,8, 10,1 (40) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 30-35 | 2,6, -0,2, 15,1 (18) | 1,0, -0,1, 3,3 (18) | 1,6, -0,0, 5,5 (18) | 3,3, +0,8, 9,4 (18) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 35-40 | 1,8, -0,2, 6,3 (10) | 1,2, +0,1, 6,0 (10) | 1,2, +0,0, 3,4 (10) | 3,4, -0,5, 6,2 (10) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 40-45 | 5,0, -3,3, 7,8 (4) | 3,0, -1,9, 7,6 (4) | 1,4, -1,3, 4,5 (4) | 3,1, -1,0, 7,0 (4) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 45+ | 4,3, -4,2, 8,9 (8) | 3,3, -1,6, 8,9 (8) | 3,7, +0,6, 8,9 (8) | 4,9, +0,9, 10,2 (8) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | <30 | 1,6, -0,1, 4,1 (31) | 1,6, +0,1, 7,2 (31) | 2,5, +0,5, 12,6 (31) | 2,9, +0,5, 10,6 (31) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 30-35 | 1,7, -0,7, 8,5 (18) | 0,9, +0,0, 3,2 (18) | 2,1, +0,2, 5,8 (18) | 3,8, +0,3, 9,1 (18) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 35-40 | 1,7, +0,1, 5,6 (14) | 1,6, -0,2, 2,9 (14) | 1,6, -0,5, 4,9 (14) | 3,9, -1,3, 11,8 (14) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 40-45 | 6,2, -5,8, 22,6 (8) | 1,3, -1,0, 6,2 (8) | 3,9, +2,4, 15,2 (8) | 5,0, +2,9, 10,4 (8) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 45+ | 3,1, -0,5, 9,4 (9) | 2,4, +0,2, 6,2 (9) | 5,3, -0,4, 13,8 (9) | 8,6, -0,7, 19,3 (9) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | <30 | 2,5, +0,2, 8,8 (26) | 1,8, +0,0, 11,1 (26) | 1,2, +0,0, 4,1 (26) | 2,6, +0,9, 8,4 (26) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 30-35 | 1,4, -0,3, 5,6 (16) | 0,8, +0,3, 1,9 (16) | 0,5, +0,4, 1,8 (16) | 1,4, +0,4, 3,9 (16) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 35-40 | 2,8, +0,9, 6,0 (14) | 1,0, -0,0, 2,5 (14) | 1,0, +0,5, 2,7 (14) | 1,4, +0,4, 3,7 (14) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 40-45 | 1,7, +0,4, 7,3 (8) | 1,7, -0,2, 3,6 (8) | 1,9, -0,4, 7,3 (8) | 4,9, -0,2, 17,3 (8) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 45+ | 4,0, -2,6, 11,4 (16) | 3,0, -0,5, 7,9 (16) | 2,4, +1,0, 4,9 (16) | 5,3, +0,3, 18,4 (16) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | <30 | 2,8, +1,0, 8,1 (27) | 1,2, +0,2, 3,4 (27) | 1,1, -0,2, 5,2 (27) | 2,8, +1,1, 27,3 (27) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 30-35 | 1,8, -0,2, 4,5 (13) | 1,0, -0,1, 3,9 (13) | 1,2, +0,7, 3,9 (13) | 2,4, +0,5, 7,3 (13) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 35-40 | 2,7, -0,3, 10,1 (15) | 0,8, -0,3, 2,0 (15) | 0,6, +0,2, 2,2 (15) | 1,4, +0,2, 4,0 (15) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 40-45 | 3,0, +0,8, 9,4 (13) | 1,3, +0,9, 3,6 (13) | 2,3, +1,0, 11,5 (13) | 4,2, +1,6, 19,9 (13) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 45+ | 5,7, -2,2, 17,0 (12) | 2,4, -1,4, 5,8 (12) | 2,1, +0,4, 5,3 (12) | 4,0, +3,2, 17,3 (12) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | <30 | 2,7, +0,5, 12,4 (25) | 1,8, +0,2, 8,3 (25) | 1,8, +0,7, 8,1 (25) | 3,8, +1,4, 17,4 (25) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 30-35 | 4,7, -0,7, 22,3 (17) | 1,5, -0,4, 7,3 (17) | 2,3, -1,1, 23,6 (17) | 3,0, +1,5, 15,1 (17) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 35-40 | 2,5, -0,8, 5,5 (15) | 0,9, -0,1, 3,0 (15) | 1,6, +0,5, 5,0 (15) | 2,8, +1,0, 8,1 (15) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 40-45 | 4,3, +0,9, 8,6 (4) | 1,5, +0,7, 3,2 (4) | 1,6, -0,6, 4,4 (4) | 4,1, -0,7, 9,6 (4) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 45+ | 8,3, -6,8, 31,3 (19) | 3,6, -2,2, 15,0 (19) | 3,5, +1,0, 13,5 (19) | 6,4, +2,2, 16,9 (19) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | <30 | 2,5, +0,5, 20,1 (149) | 1,6, +0,1, 12,7 (149) | 1,6, +0,3, 12,6 (149) | 2,8, +0,9, 27,3 (149) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 30-35 | 2,5, -0,4, 22,3 (82) | 1,0, -0,1, 7,3 (82) | 1,6, -0,0, 23,6 (82) | 2,8, +0,7, 15,1 (82) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 35-40 | 2,3, -0,1, 10,1 (68) | 1,1, -0,1, 6,0 (68) | 1,2, +0,1, 5,0 (68) | 2,5, -0,0, 11,8 (68) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 40-45 | 3,8, -1,2, 22,6 (37) | 1,6, -0,1, 7,6 (37) | 2,4, +0,6, 15,2 (37) | 4,4, +1,0, 19,9 (37) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 45+ | 5,5, -3,7, 31,3 (64) | 3,0, -1,2, 15,0 (64) | 3,2, +0,7, 13,8 (64) | 5,8, +1,3, 19,3 (64) |

La mateixa taula a escala igualada:

| Regió | Franja de la referència | z12 | z13 | z14 | z15 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | <30 | 0,7, +0,4, 12,2 (39) | 1,1, +0,4, 13,3 (39) | 1,4, +0,4, 10,9 (40) | 2,7, +0,8, 10,4 (40) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 30-35 | 0,4, +0,1, 2,0 (16) | 0,5, -0,1, 2,2 (19) | 1,1, +0,2, 3,6 (18) | 2,8, +1,0, 9,2 (16) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 35-40 | 0,4, -0,1, 1,4 (15) | 0,6, -0,0, 1,4 (10) | 0,6, +0,1, 1,2 (8) | 3,8, -0,1, 7,2 (14) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 40-45 | 0,2, +0,2, 0,5 (3) | 1,2, -0,6, 2,4 (5) | 1,5, -0,6, 2,9 (7) | 4,3, +2,1, 6,0 (3) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 45+ | 1,3, -1,2, 6,7 (7) | 2,1, -1,7, 11,0 (7) | 3,5, -0,8, 11,4 (7) | 3,4, -1,1, 9,8 (7) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | <30 | 0,6, +0,3, 3,0 (34) | 1,4, +0,5, 8,4 (33) | 2,5, +0,2, 11,9 (29) | 2,6, -0,1, 11,7 (28) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 30-35 | 0,4, +0,1, 0,9 (19) | 0,6, +0,0, 2,2 (17) | 2,2, +0,1, 5,8 (21) | 3,9, +0,7, 9,3 (22) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 35-40 | 0,7, -0,2, 1,5 (13) | 1,8, +0,5, 7,0 (15) | 1,7, -0,2, 5,0 (13) | 3,8, -2,5, 11,5 (12) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 40-45 | 0,8, +0,3, 2,3 (6) | 1,3, -0,2, 2,3 (6) | 2,0, +0,0, 3,4 (6) | 4,2, -0,7, 10,0 (7) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 45+ | 1,0, -0,3, 3,3 (8) | 3,9, -1,1, 12,7 (9) | 5,6, +0,3, 13,8 (11) | 8,1, +0,9, 16,2 (11) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | <30 | 0,2, +0,1, 0,6 (28) | 0,2, -0,1, 0,4 (24) | 0,2, +0,0, 0,5 (26) | 0,2, +0,1, 0,5 (25) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 30-35 | 0,1, +0,0, 0,4 (13) | 0,1, -0,0, 0,5 (17) | 0,2, -0,0, 0,5 (17) | 0,1, -0,0, 0,5 (15) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 35-40 | 0,1, -0,0, 0,3 (11) | 0,1, -0,1, 0,4 (17) | 0,1, +0,0, 0,4 (11) | 0,2, +0,0, 0,4 (17) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 40-45 | 0,1, +0,0, 0,2 (14) | 0,1, -0,0, 0,2 (7) | 0,1, -0,0, 0,2 (10) | 0,1, -0,0, 0,2 (7) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 45+ | 0,1, +0,0, 0,2 (14) | 0,1, -0,0, 0,2 (15) | 0,1, +0,0, 0,1 (16) | 0,1, +0,0, 0,2 (16) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | <30 | 0,2, -0,0, 0,4 (26) | 0,2, -0,0, 0,6 (25) | 0,2, +0,0, 0,6 (28) | 0,2, -0,0, 0,4 (28) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 30-35 | 0,2, -0,0, 0,5 (18) | 0,2, -0,0, 0,3 (18) | 0,1, -0,0, 0,3 (8) | 0,2, +0,0, 0,4 (10) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 35-40 | 0,2, +0,1, 0,4 (13) | 0,1, +0,1, 0,2 (13) | 0,1, +0,0, 0,3 (20) | 0,2, -0,1, 0,4 (18) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 40-45 | 0,1, +0,0, 0,3 (9) | 0,1, -0,0, 0,4 (13) | 0,1, +0,0, 0,4 (10) | 0,1, +0,0, 0,3 (10) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 45+ | 0,1, +0,0, 0,2 (14) | 0,1, +0,0, 0,2 (11) | 0,1, -0,0, 0,3 (14) | 0,1, +0,0, 0,3 (14) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | <30 | 0,2, +0,0, 0,7 (29) | 0,2, +0,0, 0,5 (28) | 0,2, +0,0, 0,4 (28) | 0,2, +0,0, 0,5 (24) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 30-35 | 0,2, -0,0, 0,6 (18) | 0,2, -0,0, 0,4 (15) | 0,2, -0,0, 0,5 (15) | 0,2, -0,1, 0,5 (18) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 35-40 | 0,2, +0,0, 0,4 (10) | 0,2, -0,0, 0,5 (13) | 0,2, +0,1, 0,4 (10) | 0,2, -0,1, 0,4 (11) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 40-45 | 0,1, -0,1, 0,2 (6) | 0,1, -0,1, 0,2 (5) | 0,1, +0,1, 0,4 (9) | 0,1, +0,1, 0,4 (6) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 45+ | 0,1, +0,0, 0,3 (17) | 0,1, -0,0, 0,2 (19) | 0,1, -0,0, 0,3 (18) | 0,1, -0,0, 0,4 (21) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | <30 | 0,4, +0,2, 12,2 (156) | 0,7, +0,2, 13,3 (149) | 0,9, +0,2, 11,9 (151) | 1,3, +0,2, 11,7 (145) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 30-35 | 0,3, +0,0, 2,0 (84) | 0,3, -0,0, 2,2 (86) | 0,9, +0,0, 5,8 (79) | 1,7, +0,4, 9,3 (81) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 35-40 | 0,3, -0,1, 1,5 (62) | 0,6, +0,1, 7,0 (68) | 0,5, -0,0, 5,0 (62) | 1,5, -0,5, 11,5 (72) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 40-45 | 0,2, +0,0, 2,3 (38) | 0,5, -0,1, 2,4 (36) | 0,6, -0,1, 3,4 (42) | 1,4, +0,1, 10,0 (33) |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 45+ | 0,3, -0,2, 6,7 (60) | 0,9, -0,4, 12,7 (61) | 1,4, -0,0, 13,8 (66) | 1,7, +0,0, 16,2 (69) |

### Punts que llegeixen una classe per sota

Direcció que importa (constitució I). Punts on Ubac mostra una classe inferior a la de la referència, sobre els punts de cada franja, els 400 junts.

| Franja de la referència | z12 | z13 | z14 | z15 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 30-35 | 19/82 | 7/82 | 9/82 | 15/82 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 35-40 | 15/68 | 11/68 | 7/68 | 17/68 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 40-45 | 16/37 | 6/37 | 6/37 | 9/37 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 45+ | 14/64 | 9/64 | 4/64 | 9/64 |

| Franja de la referència | z12 | z13 | z14 | z15 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 30-35 | 9/85 | 8/85 | 17/85 | 21/85 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 35-40 | 6/68 | 10/68 | 12/68 | 18/68 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 40-45 | 2/32 | 9/32 | 11/32 | 13/32 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || 45+ | 7/58 | 10/58 | 11/58 | 15/58 |

### Comparació parella a parella

Mateixos punts a dues zooms. El guany és la diferència d'error absolut mitjà (positiu: la zoom nova s'acosta més a la referència), amb interval de confiança del 95 % per remostreig (2.000 remostrejos, llavor fixa). "Només a z_x" són els punts pintats (referència de 30° o més) on només aquesta zoom llegeix una classe per sota.

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | 45+: n | 45+ inferior només a z12 | Només a z13 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 80 | 3,0 | 1,6 | +1,4 (+0,7 to +2,2) | 40 | 3 | 0 | 8 | 1 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 80 | 2,3 | 1,5 | +0,8 (+0,1 to +1,6) | 49 | 8 | 3 | 9 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 80 | 2,5 | 1,7 | +0,9 (+0,4 to +1,4) | 54 | 3 | 2 | 16 | 1 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 80 | 3,1 | 1,3 | +1,8 (+1,3 to +2,4) | 53 | 11 | 1 | 12 | 2 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 80 | 4,5 | 2,0 | +2,5 (+1,7 to +3,6) | 55 | 14 | 2 | 19 | 3 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 400 | 3,1 | 1,6 | +1,5 (+1,2 to +1,8) | 251 | 39 | 8 | 64 | 7 | 2 |

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | 45+: n | 45+ inferior només a z12 | Només a z13 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 80 | 1,4 | 2,4 | -1,0 (-1,6 to -0,6) | 39 | 3 | 0 | 8 | 1 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 80 | 1,3 | 2,5 | -1,2 (-1,8 to -0,7) | 47 | 4 | 4 | 9 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 80 | 1,2 | 2,5 | -1,2 (-1,8 to -0,8) | 54 | 3 | 8 | 12 | 1 | 2 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 80 | 1,1 | 2,3 | -1,3 (-1,7 to -0,8) | 53 | 0 | 9 | 12 | 0 | 3 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 80 | 1,9 | 3,4 | -1,5 (-2,3 to -0,6) | 50 | 3 | 5 | 17 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 400 | 1,4 | 2,6 | -1,2 (-1,5 to -1,0) | 243 | 13 | 26 | 58 | 2 | 5 |

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | 45+: n | 45+ inferior només a z13 | Només a z14 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 80 | 1,6 | 1,7 | -0,1 (-0,5 to +0,3) | 40 | 2 | 3 | 8 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 80 | 1,5 | 2,7 | -1,2 (-1,9 to -0,6) | 49 | 4 | 2 | 9 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 80 | 1,7 | 1,3 | +0,4 (-0,0 to +0,8) | 54 | 6 | 3 | 16 | 3 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 80 | 1,3 | 1,4 | -0,1 (-0,5 to +0,2) | 53 | 7 | 1 | 12 | 3 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 80 | 2,0 | 2,2 | -0,3 (-1,0 to +0,4) | 55 | 2 | 5 | 19 | 1 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 400 | 1,6 | 1,9 | -0,3 (-0,5 to -0,0) | 251 | 21 | 14 | 64 | 7 | 2 |

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | 45+: n | 45+ inferior només a z13 | Només a z14 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Catalonia | 80 | 2,4 | 3,4 | -1,0 (-1,4 to -0,6) | 39 | 1 | 5 | 8 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Aragon | 80 | 2,5 | 4,0 | -1,4 (-2,2 to -0,8) | 47 | 1 | 3 | 9 | 0 | 0 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Pyrenees | 80 | 2,5 | 3,7 | -1,2 (-1,8 to -0,6) | 54 | 3 | 3 | 12 | 1 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || French Alps | 80 | 2,3 | 4,0 | -1,7 (-2,3 to -1,2) | 53 | 2 | 5 | 12 | 2 | 1 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || Switzerland | 80 | 3,4 | 5,3 | -1,9 (-2,8 to -1,1) | 50 | 0 | 5 | 17 | 0 | 2 |
| Total || Suïssa || Alps francesos || Pirineus francesos || Aragó || Catalunya || All | 400 | 2,6 | 4,1 | -1,5 (-1,7 to -1,2) | 243 | 7 | 21 | 58 | 3 | 4 |

## Raonament

1. **z12 no es defensa.** Contra els 5 m, passar de z12 a z13 baixa l'error absolut mitjà de 3,1° a 1,6° (guany +1,5°, interval +1,2 a +1,8) i els punts pintats que llegeixen una classe per sota passen de 64 a 33 de 251. A 45+, l'error mitjà és -3,7° a z12 i -1,2° a z13. Això confirma la decisió de llegir els arxius regionals.
2. **z13 contra z14.** A l'escala de 5 m són gairebé iguals en error mitjà (1,6° contra 1,9°). A l'escala de 15 m, z13 és clarament més a prop (2,6° contra 4,1°, guany -1,5°, interval -1,7 a -1,2): a z14 una finestra de 3x3 mesura 10 m, i llegeix els esglaons i les roques que una línia de 15 m no veu.
3. **Direcció insegura.** La classe inferior no desempata. Contra els 5 m, z14 llegeix per sota en 26 punts i z13 en 33 (parella a parella, 14 contra 21, p = 0,31). Contra els 15 m, passa al revés: 51 contra 37 (21 contra 7, p = 0,01). A 45+, 4 contra 9 punts a l'escala de 5 m (2 contra 7, p = 0,18) i 11 contra 10 a la de 15 m (4 contra 3). Una zoom més fina no llegeix per sota menys de manera consistent.
4. **Taula per regió.** Només es justificaria si una regió demostrés millora amb z14 de manera clara. No és el cas: Pirineus francesos és el millor candidat (z13 1,7° i z14 1,3°) però l'interval toca zero i a 15 m perd igual que la resta. Aragó va al revés (1,5° contra 2,7°) amb una referència feble. Una taula amb 5 files tindria aquests mateixos dubtes a cada una.
5. **Cost.** Amb Zc = z13, una tessel·la de pendent a z12 vol 4 tessel·les DEM filles, a z11 16 i a z10 64 (contra 16, 64 i 256 amb z14). El document de T014 ha de decidir Zmin amb aquesta xifra.
6. **Escala del producte.** z13 vol dir una cel·la de 7,0 m i una finestra de Horn de 21 m. És l'escala més propera als 10 a 15 m d'una línia d'esquí, tot i que aquest estudi no ha mesurat què veu una esquiadora.

## Evidència feble

- **Dues de cinc regions tenen una referència que no és la de la dada.** Aragó (MDT05 de 5 m contra MDT02 de 2 m) i Catalunya (ICGC contra CNIG). Les dues són de 5 m, de manera que a z14 i z15 no poden resoldre el píxel. Són les dues on z14 queda pitjor, i no puc dir si és culpa de la dada o de la referència.
- **Mostra petita on importa.** 64 punts a 45+ en total, i entre 8 i 19 per regió. Les diferències de recompte de classe inferior entre z13 i z14 (2 contra 7 a 45+) són dins del soroll. Aquesta mostra no pot detectar una diferència petita en la direcció que més importa.
- **La màscara de relleu no és neutral.** Dona terreny més dret del que sortiria d'una mostra de tot el territori. El 63 % de punts pintats és una xifra d'aquesta màscara, no una proporció real de terreny.
- **L'escala no té una resposta correcta.** La decisió depèn d'escollir 5 m o 15 m com a referència del que vol veure l'usuari. He triat z13 perquè guanya clarament a 15 m, empata a 5 m i costa quatre vegades menys.
- **El resultat anterior no es reprodueix.** `research-hires.md` deia que a Catalunya llisa la cua 45+ era pitjor a z14 (error màxim 17,2°) que a z12 (12,4°), i que a Aragó i als Pirineus francesos l'error pujava de z13 a z14. Aquí, a Catalunya 45+ el màxim és 8,9° a z12, z13 i z14 (8 punts, d'una altra mostra). A Aragó l'error puja de z13 a z14 (1,5° a 2,7°), però amb una referència feble. Als Pirineus francesos baixa (1,7° a 1,3°) amb LiDAR HD.
- **Només cinc regions.** Àustria, Itàlia, Escandinàvia i Andorra no s'han mesurat. Fora d'aquestes regions, Zc = z13 és una suposició raonable i no una mesura.
- **Una sola data.** Els serveis IGN, IDEE i swisstopo són en viu i canvien sense avís. La mostra es pot refer amb la mateixa llavor, però no amb les mateixes dades.
- **No mesura** temps, mida ni mòbil: això és T014.

## Conseqüència per a les tasques següents

T013 i T014 fixen Zc = z13: `maxzoom` de la capa de pendent a 13, i el límit de tessel·les filles de T014 amb 4 per tessel·la a z12. No es toca res més. Si l'Alex decideix z14, canvia la constant i les xifres de T014 (16 a z12).
