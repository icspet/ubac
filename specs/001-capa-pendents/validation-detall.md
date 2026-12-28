# Validació de la capa de pendent: detall

El registre sencer de les mesures, tal com es van escriure. El resum i l'estat d'avui són a [validation.md](validation.md).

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

Executat el 2026-12-17 i revisat després de la revisió del PR 49. Es repeteix amb `pnpm validate:zc` (uns 35 minuts, cal xarxa i el Chromium de Playwright). L'script és `apps/web/validation/zc.validation.ts` i les referències són a `zc-refs.ts`. Amb `ZC_OUT=fitxer.json` desa els punts, i amb `ZC_IN=fitxer.json` només refà les taules a partir dels punts desats, sense xarxa. No s'ha canviat cap codi de producte. Cap referència no ha necessitat compte, clau ni servei de pagament.

## Decisió

**Decisió presa per l'Alex el 2026-12-18: Zc = z13 a tot arreu.** Vol que el color digui el pendent sobre trams d'uns 7 m (la branca de 5 m), perquè les cares curtes i dretes no s'han d'alisar. La llegenda ho diu. Les dues branques i l'evidència que segueixen es mantenen tal com es van mesurar.

**La zoom de càlcul depèn de l'escala a què vol dir alguna cosa el color. Això és una decisió de producte de l'Alex, i les mesures no la poden prendre per ell.** Cada zoom guanya just a l'escala que s'assembla a la seva mida de píxel: la cel·la és de 14,1 m a z12, 7,0 m a z13 i 3,5 m a z14 (a 42,5 N), i una finestra de Horn 3x3 en fa 42, 21 i 10 m.

| Si el color ha de dir el pendent a escala de... | Zc | Per què |
| --- | --- | --- |
| 5 m (finestra de 15 m, la de T010 i SC-002) | **z13** (z14 és defensable) | Referència centrada al píxel: error absolut mitjà z12 2,7°, z13 1,1°, z14 1,7°. z13 és clarament millor que z14 (guany 0,5°, interval 0,4 a 0,7) i que z12 |
| 15 m (finestra de 45 m, una línia llarga) | **z12** | Referència centrada al píxel: z12 0,5°, z13 2,6°, z14 4,1°. z12 és l'estat actual i faria innecessari tot el canvi d'alta resolució per al pendent (T012 i T013) |

**Proposta: z13 constant, només si el producte vol l'escala de 5 m.** No és una tria que valgui per a totes dues escales: a 15 m, z13 és pitjor que z12 (2,6° contra 0,5° amb la referència al píxel). Els motius per proposar els 5 m són que T010 i SC-002 ja hi treballen (finestra de 15 m, 3x3 a 5 m), i que les cares curtes i dretes són el que z12 alisa: a 5 m, z12 llegeix una classe per sota en 64 de 251 punts pintats (45 de 243 amb la referència centrada al píxel) i z13 en 33 (22 de 250); a 45+, el biaix és -3,7° a z12 i -1,2° a z13, i l'error màxim 31,3° contra 15,0°. A 5 m no hi ha taula per regió (constitució VII): cap regió no demostra que z14 hi sigui millor, i amb les tres regions de referència bona (Pirineus francesos, Alps francesos, Suïssa) z13 i z14 empaten en error mitjà (1,6° i 1,6° amb la referència al punt) i són una mica millor a z13 amb la referència al píxel (1,0° i 1,3°).

Si l'Alex tria 15 m, la resposta és z12, amb tot el que això implica: el pendent no necessita els arxius regionals de Mapterhorn i l'alta resolució no hi aporta. Si tria 5 m, z13 (cost de tessel·les filles quan el mapa és allunyat: 4 per tessel·la a z12 contra 16 amb z14).

**Confiança:** alta que la resposta depèn de l'escala; moderada que z13 sigui la millor opció a 5 m. En la direcció que importa (llegir una classe per sota), a 45+ amb 5 m no es pot distingir z13 de z14 (3 contra 2 punts amb la referència al píxel, p = 1,00; 7 contra 2 amb la referència al punt, p = 0,18). Aquesta mostra no pot dir res més sobre aquest cas.

## Resum, els dos blocs de punts

Error absolut mitjà en graus, i punts pintats (referència de 30° o més) que llegeixen una classe per sota entre parèntesis. "Totes" són els 400 punts; "bones" són els 240 de les regions amb referència bona (Pirineus francesos, Alps francesos, Suïssa). Els denominadors de classe inferior són de 243 a 251 (totes) i de 156 a 162 (bones), segons l'escala.

| Escala de la referència | Punts | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- | --- |
| 5 m, centrada al punt | totes | 3,1 (64) | 1,6 (33) | 1,9 (26) | 3,4 (50) |
| 5 m, centrada al punt | bones | 3,4 (44) | 1,6 (21) | 1,6 (15) | 3,3 (26) |
| 5 m, centrada al píxel | totes | 2,7 (45) | 1,1 (22) | 1,7 (21) | 3,4 (52) |
| 5 m, centrada al píxel | bones | 2,8 (23) | 1,0 (15) | 1,3 (10) | 3,3 (26) |
| 15 m, centrada al punt | totes | 1,4 (24) | 2,6 (37) | 4,1 (51) | 5,4 (67) |
| 15 m, centrada al punt | bones | 1,4 (11) | 2,7 (27) | 4,4 (35) | 5,7 (41) |
| 15 m, centrada al píxel | totes | 0,5 (8) | 2,6 (31) | 4,1 (49) | 5,4 (68) |
| 15 m, centrada al píxel | bones | 0,4 (3) | 2,7 (25) | 4,3 (34) | 5,7 (41) |

**El centrat de la referència no canvia el rànquing, però el fa més clar.** Ubac llegeix el píxel que conté el punt, que pot ser a mig píxel (7 m a z12, 3,5 m a z13, 1,8 m a z14) del centre d'una finestra de referència centrada al punt. Amb la referència centrada al píxel desapareix aquest desplaçament: a 5 m, z13 passa d'1,6° a 1,1° i z12 de 3,1° a 2,7°, i a 15 m z12 passa d'1,4° a 0,5°. Part de la distància entre z12 i z13 amb la referència al punt era desplaçament, però queda gairebé tota. Cap de les dues variants no és "la veritat": la primera respon "quin pendent té aquest punt" i la segona "quin pendent diu el píxel que es pinta".

## Mètode

**Ubac.** El valor d'Ubac és `createPointReader` de `@ubac/map-engine` (el camí de codi de l'app), sobre els arxius reals de Mapterhorn, a z12, z13, z14 i z15. El WebP es descodifica a Chromium com fa l'app. Les tessel·les z13 i més es llegeixen de l'arxiu regional `6-X-Y.pmtiles`. Tots els punts tenen tessel·la als quatre zooms.

**Punts.** 80 per regió, 400 en total, sense mirar la classe de la referència. Es treuen a l'atzar (generador mulberry32, llavor 20261217 més un desplaçament per regió) dins d'una caixa de muntanya de cada regió, i només es queden si:

1. l'altitud d'Ubac a z12 és igual o més gran que un mínim per regió (1.700 m a Catalunya i als Pirineus francesos, 1.900 m a Aragó, 2.000 m als Alps francesos, 2.200 m a Suïssa);
2. l'altitud d'Ubac a z12 varia 100 m o més en una creu de 300 m (màscara de relleu);
3. la referència té dada a tota la finestra que calen els càlculs (uns 100 m de costat al voltant del punt).

El pas 3 treu el que cau fora de Catalunya, d'Espanya, de la cobertura LiDAR HD o de la finestra d'una tessel·la de swissALTI3D, sense mirar el pendent. La màscara no mira la classe de la referència, però **sí que depèn d'Ubac**: l'altitud i el relleu surten del mateix lector que s'avalua, i a z12 el relleu de 300 m correlaciona amb el pendent que llegeix z12. Dona terreny més dret que una mostra de tot el territori. A més, el nombre de tirades fins a arribar a 80 punts depèn que els serveis responguin (el pas 3 es fa contra serveis en viu), de manera que la mateixa llavor reprodueix els mateixos punts només mentre els serveis donin les mateixes respostes. En dues execucions seguides, les 5 regions van necessitar les mateixes tirades (456, 351, 298, 200 i 324).

| Regió | n | Referència | <30 | 30-35 | 35-40 | 40-45 | 45+ | Altitud mitjana (m) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | ICGC LiDAR 5 m 2021-2023 | 40 | 18 | 10 | 4 | 8 | 2142 |
| Aragó | 80 | IGN MDT05 (IDEE WCS Elevacion25830_5) | 31 | 18 | 14 | 8 | 9 | 2354 |
| Pirineus francesos | 80 | IGN LiDAR HD MNT 0.5 m (WMS-R) | 26 | 16 | 14 | 8 | 16 | 2135 |
| Alps francesos | 80 | IGN LiDAR HD MNT 0.5 m (WMS-R) | 27 | 13 | 15 | 13 | 12 | 2482 |
| Suïssa | 80 | swissALTI3D 0.5 m | 25 | 17 | 15 | 4 | 19 | 2676 |
| Total | 400 | ICGC LiDAR 5 m 2021-2023; IGN MDT05 (IDEE WCS Elevacion25830_5); IGN LiDAR HD MNT 0.5 m (WMS-R); swissALTI3D 0.5 m | 149 | 82 | 68 | 37 | 64 | 2358 |

Les franges són la classe del pendent de referència a 5 m, centrada al punt. Entre els 400 punts, 149 (37 %) són per sota de 30° i 251 (63 %) són terreny pintat.

**Escales de la referència.** Una referència fina i un píxel de 14 m no mesuren el mateix. Per això hi ha diverses maneres de comparar, i totes es mostren.

- *Escala igualada* (matched): la referència es calcula a la mida de píxel de cada zoom (14,1 m a z12, 7,0 m a z13, 3,5 m a z14, 1,8 m a z15 a 42,5 N). Les 9 alçades del Horn 3x3 són la mitjana de la referència per cel·la, centrada al píxel que llegeix Ubac. Hi ha també una variant que mostreja al centre de cel·la sense fer la mitjana. Aquesta escala diu si el pipeline de Mapterhorn conserva la dada. No diu quina zoom és millor, perquè cada zoom es compara amb ell mateix.
- *Escala fixa*: Horn 3x3 amb cel·la de 5 m (finestra de 15 m, la de T010 i SC-002) i de 15 m (finestra de 45 m). Es calcula amb la mitjana per cel·la de la referència, i de dues maneres: centrat al punt, i centrat al centre del píxel que llegeix Ubac a cada zoom.

La pregunta de producte és a quina escala volem que el color digui el pendent, i l'escala igualada no ajuda a respondre-la. Totes les referències es llegeixen en una graella local que respecta la convergència de meridians i l'escala de cada projecció (diferències finites de la projecció). Les mètriques són: error absolut mitjà, biaix (Ubac menys referència), P90 i màxim de l'error absolut, classe igual, i classe inferior (Ubac mostra una classe per sota de la referència: la direcció que importa per a la constitució I). Les columnes "Pintat" només compten els punts on la referència és 30° o més.

**Estadística.** Les comparacions parella a parella (mateixos punts a dues zooms) donen el guany d'error absolut mitjà amb un interval del 95 % per remostreig (2.000 remostrejos, llavor fixa) i una prova de signes exacta bilateral sobre els punts on només una de les dues zooms llegeix una classe per sota. Els p-valors surten de l'script. Són moltes comparacions (4 escales, 2 parelles de zooms, 7 grups, 2 franges) sense correcció de comparacions múltiples: els p-valors orienten i no demostren. El remostreig tracta els punts com a independents, però són 80 per caixa i molts cauen a la mateixa vall o al mateix massís, així que els intervals són més estrets del que haurien de ser.

## Referències

| Regió | Referència | Consulta | Versió o data | Resolució | Origen respecte de la dada de Mapterhorn |
| --- | --- | --- | --- | --- | --- |
| Catalunya | ICGC, model d'elevacions del terreny LiDAR 5 m 2021-2023, COG | `https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif`, lectura per rang | fitxer del 2026-05-04 12:11:06 GMT | 5 m | **Diferent.** Mapterhorn serveix CNIG MDT02 i MDT05, no l'ICGC. Es manté així per decisió; la diferència és real i es nota (vegeu més avall) |
| Aragó | CNIG MDT05, pel WCS de l'IDEE | `https://servicios.idee.es/wcs-inspire/mdt`, cobertura `Elevacion25830_5`, WCS 2.0.1 | servei en viu, consultat el 2026-12-17, sense versió | 5 m | **Mateix productor, resolució menor.** Mapterhorn hi serveix MDT02 (2 m). **Feble** |
| Pirineus francesos i Alps francesos | IGN, MNT LiDAR HD, com a ràster | `https://data.geopf.fr/wms-r/wms`, capa `IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`, EPSG:2154, `image/x-bil;bits=32`, píxel de 0,5 m, Llicència Oberta 2.0 | servei en viu, consultat el 2026-12-17, sense versió | 0,5 m | **Mateix.** Mapterhorn hi serveix MNT LiDAR HD (`frhd*`) |
| Suïssa | swisstopo, swissALTI3D, COG de 0,5 m | STAC `https://data.geo.admin.ch/api/stac/v0.9/collections/ch.swisstopo.swissalti3d`, la tessel·la d'1 km més recent per punt: 100 tessel·les (9 del 2022, 64 del 2024, 27 del 2025), identificadors a la sortida de l'script | col·lecció actualitzada el 2026-09-26 | 0,5 m | **Mateix.** Mapterhorn hi serveix swissALTI3D (`swissalti3d`) |

Etiquetes GeoTIFF: s'ha comprovat que l'ICGC, la resposta del WCS de l'IDEE i el COG de swisstopo tenen `GTRasterTypeGeoKey` = 1 (pixel is area), així que `getOrigin()` és la vora de la cel·la i no hi ha desplaçament de mig píxel. La capa WMS de l'IGN no porta etiquetes: la finestra es demana amb una caixa explícita alineada a 0,5 m.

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
| --- | --- | --- | --- | --- | --- |
| Catalunya | -1.3 | 1.8 | -1.3 | 1.8 | 99.2 |
| Aragó | -1.3 | 1.4 | -1.2 | 1.4 | 4.4 |
| Pirineus francesos | -0.0 | 0.5 | +0.0 | 0.1 | 1.1 |
| Alps francesos | +0.0 | 0.4 | +0.0 | 0.1 | 1.4 |
| Suïssa | +0.1 | 0.8 | +0.1 | 0.2 | 2.2 |

LiDAR HD i swissALTI3D coincideixen amb Mapterhorn a 0,1 a 0,2 m de mitjana absoluta a z14. Catalunya és l'únic cas amb diferències grans, de 99 m en el pitjor punt (42,4144 N, 2,2126 E).

### Escala fixa de 5 m, centrada al punt

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | z12 | 80 | 3.0 | -0.2 | 7.8 | 20.1 | 62/80 | 9/80 | 40 | 3.0 | -1.3 | 26/40 | 9/40 |
| Catalunya | z13 | 80 | 1.6 | -0.2 | 3.4 | 12.7 | 68/80 | 6/80 | 40 | 1.7 | -0.5 | 32/40 | 6/40 |
| Catalunya | z14 | 80 | 1.7 | +0.2 | 3.8 | 10.7 | 68/80 | 7/80 | 40 | 1.9 | -0.0 | 29/40 | 7/40 |
| Catalunya | z15 | 80 | 2.9 | +0.6 | 6.4 | 10.2 | 57/80 | 9/80 | 40 | 3.6 | +0.3 | 21/40 | 9/40 |
| Aragó | z12 | 80 | 2.3 | -0.8 | 4.1 | 22.6 | 64/80 | 11/80 | 49 | 2.7 | -1.3 | 34/49 | 11/49 |
| Aragó | z13 | 80 | 1.5 | -0.1 | 3.1 | 7.2 | 70/80 | 6/80 | 49 | 1.4 | -0.2 | 39/49 | 6/49 |
| Aragó | z14 | 80 | 2.7 | +0.3 | 5.8 | 15.2 | 67/80 | 4/80 | 49 | 2.9 | +0.2 | 37/49 | 4/49 |
| Aragó | z15 | 80 | 4.1 | +0.2 | 8.5 | 19.3 | 47/80 | 15/80 | 49 | 4.9 | +0.1 | 20/49 | 15/49 |
| Pirineus francesos | z12 | 80 | 2.5 | -0.3 | 5.9 | 11.4 | 62/80 | 7/80 | 54 | 2.6 | -0.6 | 37/54 | 7/54 |
| Pirineus francesos | z13 | 80 | 1.7 | -0.1 | 3.8 | 11.1 | 67/80 | 6/80 | 54 | 1.6 | -0.1 | 43/54 | 6/54 |
| Pirineus francesos | z14 | 80 | 1.3 | +0.3 | 3.2 | 7.3 | 72/80 | 3/80 | 54 | 1.4 | +0.5 | 46/54 | 3/54 |
| Pirineus francesos | z15 | 80 | 2.9 | +0.5 | 6.9 | 18.4 | 59/80 | 8/80 | 54 | 3.1 | +0.3 | 35/54 | 8/54 |
| Alps francesos | z12 | 80 | 3.1 | +0.1 | 5.9 | 17.0 | 48/80 | 18/80 | 53 | 3.2 | -0.4 | 25/53 | 18/53 |
| Alps francesos | z13 | 80 | 1.3 | -0.1 | 3.2 | 5.8 | 67/80 | 8/80 | 53 | 1.3 | -0.2 | 42/53 | 8/53 |
| Alps francesos | z14 | 80 | 1.4 | +0.3 | 3.3 | 11.5 | 72/80 | 2/80 | 53 | 1.5 | +0.6 | 45/53 | 2/53 |
| Alps francesos | z15 | 80 | 2.9 | +1.2 | 4.8 | 27.3 | 63/80 | 9/80 | 53 | 2.9 | +1.3 | 37/53 | 9/53 |
| Suïssa | z12 | 80 | 4.5 | -1.7 | 10.3 | 31.3 | 51/80 | 19/80 | 55 | 5.3 | -2.7 | 29/55 | 19/55 |
| Suïssa | z13 | 80 | 2.0 | -0.5 | 5.7 | 15.0 | 68/80 | 7/80 | 55 | 2.1 | -0.9 | 43/55 | 7/55 |
| Suïssa | z14 | 80 | 2.2 | +0.3 | 5.2 | 23.6 | 62/80 | 10/80 | 55 | 2.5 | +0.1 | 38/55 | 10/55 |
| Suïssa | z15 | 80 | 4.1 | +1.4 | 10.6 | 17.4 | 59/80 | 9/80 | 55 | 4.2 | +1.4 | 37/55 | 9/55 |
| Total | z12 | 400 | 3.1 | -0.6 | 6.5 | 31.3 | 287/400 | 64/400 | 251 | 3.4 | -1.3 | 151/251 | 64/251 |
| Total | z13 | 400 | 1.6 | -0.2 | 3.4 | 15.0 | 340/400 | 33/400 | 251 | 1.6 | -0.4 | 199/251 | 33/251 |
| Total | z14 | 400 | 1.9 | +0.3 | 4.6 | 23.6 | 341/400 | 26/400 | 251 | 2.0 | +0.3 | 195/251 | 26/251 |
| Total | z15 | 400 | 3.4 | +0.8 | 8.0 | 27.3 | 285/400 | 50/400 | 251 | 3.7 | +0.7 | 150/251 | 50/251 |
| Referències bones | z12 | 240 | 3.4 | -0.7 | 7.6 | 31.3 | 161/240 | 44/240 | 162 | 3.7 | -1.3 | 91/162 | 44/162 |
| Referències bones | z13 | 240 | 1.6 | -0.2 | 3.6 | 15.0 | 202/240 | 21/240 | 162 | 1.7 | -0.4 | 128/162 | 21/162 |
| Referències bones | z14 | 240 | 1.6 | +0.3 | 3.9 | 23.6 | 206/240 | 15/240 | 162 | 1.8 | +0.4 | 129/162 | 15/162 |
| Referències bones | z15 | 240 | 3.3 | +1.0 | 7.6 | 27.3 | 181/240 | 26/240 | 162 | 3.4 | +1.0 | 109/162 | 26/162 |

### Escala fixa de 5 m, centrada al píxel d'Ubac

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | z12 | 80 | 2.7 | -0.5 | 5.5 | 14.8 | 67/80 | 7/80 | 40 | 2.9 | -1.5 | 31/40 | 7/40 |
| Catalunya | z13 | 80 | 1.2 | +0.0 | 3.3 | 13.3 | 71/80 | 4/80 | 41 | 1.1 | -0.6 | 36/41 | 4/41 |
| Catalunya | z14 | 80 | 1.5 | +0.2 | 2.9 | 13.2 | 71/80 | 6/80 | 42 | 1.6 | -0.2 | 33/42 | 6/42 |
| Catalunya | z15 | 80 | 2.9 | +0.5 | 6.5 | 10.5 | 55/80 | 11/80 | 42 | 3.4 | +0.1 | 21/42 | 11/42 |
| Aragó | z12 | 80 | 2.4 | -0.9 | 6.2 | 11.4 | 59/80 | 15/80 | 46 | 2.8 | -1.7 | 27/46 | 15/46 |
| Aragó | z13 | 80 | 1.5 | -0.0 | 3.0 | 12.5 | 72/80 | 3/80 | 47 | 1.6 | -0.3 | 41/47 | 3/47 |
| Aragó | z14 | 80 | 2.8 | +0.2 | 5.7 | 14.3 | 65/80 | 5/80 | 48 | 2.9 | +0.1 | 35/48 | 5/48 |
| Aragó | z15 | 80 | 4.2 | +0.2 | 8.5 | 18.5 | 47/80 | 15/80 | 49 | 4.9 | +0.1 | 20/49 | 15/49 |
| Pirineus francesos | z12 | 80 | 2.5 | -0.4 | 6.8 | 10.6 | 64/80 | 7/80 | 56 | 2.4 | -0.4 | 40/56 | 7/56 |
| Pirineus francesos | z13 | 80 | 0.9 | -0.2 | 2.2 | 4.0 | 74/80 | 3/80 | 54 | 1.0 | -0.3 | 50/54 | 3/54 |
| Pirineus francesos | z14 | 80 | 1.1 | +0.3 | 3.1 | 5.4 | 73/80 | 3/80 | 54 | 1.1 | +0.3 | 47/54 | 3/54 |
| Pirineus francesos | z15 | 80 | 2.8 | +0.6 | 7.3 | 16.9 | 58/80 | 8/80 | 54 | 2.9 | +0.3 | 34/54 | 8/54 |
| Alps francesos | z12 | 80 | 2.2 | +0.1 | 4.5 | 13.3 | 63/80 | 6/80 | 52 | 2.3 | -0.0 | 37/52 | 6/52 |
| Alps francesos | z13 | 80 | 0.9 | -0.1 | 1.8 | 7.3 | 71/80 | 6/80 | 53 | 1.0 | -0.3 | 46/53 | 6/53 |
| Alps francesos | z14 | 80 | 1.1 | +0.3 | 2.5 | 11.0 | 75/80 | 2/80 | 53 | 1.2 | +0.5 | 48/53 | 2/53 |
| Alps francesos | z15 | 80 | 2.8 | +1.1 | 4.8 | 26.0 | 63/80 | 10/80 | 53 | 2.9 | +1.2 | 37/53 | 10/53 |
| Suïssa | z12 | 80 | 3.6 | -1.0 | 8.6 | 19.4 | 56/80 | 10/80 | 49 | 4.2 | -1.8 | 29/49 | 10/49 |
| Suïssa | z13 | 80 | 1.0 | -0.4 | 2.2 | 7.6 | 73/80 | 6/80 | 55 | 1.2 | -0.6 | 48/55 | 6/55 |
| Suïssa | z14 | 80 | 1.8 | +0.7 | 4.5 | 8.7 | 67/80 | 5/80 | 51 | 1.8 | +0.8 | 40/51 | 5/51 |
| Suïssa | z15 | 80 | 4.2 | +1.6 | 11.0 | 17.6 | 58/80 | 8/80 | 52 | 4.1 | +1.2 | 36/52 | 8/52 |
| Total | z12 | 400 | 2.7 | -0.5 | 6.3 | 19.4 | 309/400 | 45/400 | 243 | 2.9 | -1.0 | 164/243 | 45/243 |
| Total | z13 | 400 | 1.1 | -0.1 | 2.6 | 13.3 | 361/400 | 22/400 | 250 | 1.2 | -0.4 | 221/250 | 22/250 |
| Total | z14 | 400 | 1.7 | +0.3 | 4.3 | 14.3 | 351/400 | 21/400 | 248 | 1.7 | +0.3 | 203/248 | 21/248 |
| Total | z15 | 400 | 3.4 | +0.8 | 7.8 | 26.0 | 281/400 | 52/400 | 250 | 3.6 | +0.6 | 148/250 | 52/250 |
| Referències bones | z12 | 240 | 2.8 | -0.4 | 6.8 | 19.4 | 183/240 | 23/240 | 157 | 3.0 | -0.7 | 106/157 | 23/157 |
| Referències bones | z13 | 240 | 1.0 | -0.2 | 2.2 | 7.6 | 218/240 | 15/240 | 162 | 1.1 | -0.4 | 144/162 | 15/162 |
| Referències bones | z14 | 240 | 1.3 | +0.4 | 3.2 | 11.0 | 215/240 | 10/240 | 158 | 1.4 | +0.5 | 135/158 | 10/158 |
| Referències bones | z15 | 240 | 3.3 | +1.1 | 7.7 | 26.0 | 179/240 | 26/240 | 159 | 3.3 | +0.9 | 107/159 | 26/159 |

### Escala fixa de 15 m, centrada al punt

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | z12 | 80 | 1.4 | +0.3 | 3.0 | 13.4 | 66/80 | 7/80 | 39 | 1.3 | +0.2 | 28/39 | 7/39 |
| Catalunya | z13 | 80 | 2.4 | +0.3 | 7.3 | 17.4 | 72/80 | 4/80 | 39 | 2.2 | +0.6 | 33/39 | 4/39 |
| Catalunya | z14 | 80 | 3.4 | +0.7 | 9.4 | 20.2 | 65/80 | 8/80 | 39 | 3.2 | +0.9 | 27/39 | 8/39 |
| Catalunya | z15 | 80 | 4.6 | +1.1 | 9.8 | 24.1 | 54/80 | 11/80 | 39 | 4.9 | +0.9 | 19/39 | 11/39 |
| Aragó | z12 | 80 | 1.3 | +0.3 | 2.6 | 9.0 | 67/80 | 6/80 | 47 | 1.3 | +0.2 | 36/47 | 6/47 |
| Aragó | z13 | 80 | 2.5 | +1.0 | 6.1 | 14.1 | 63/80 | 6/80 | 47 | 2.3 | +0.7 | 34/47 | 6/47 |
| Aragó | z14 | 80 | 4.0 | +1.4 | 8.3 | 28.5 | 57/80 | 8/80 | 47 | 3.5 | +0.6 | 29/47 | 8/47 |
| Aragó | z15 | 80 | 5.3 | +1.3 | 11.8 | 24.0 | 48/80 | 15/80 | 47 | 5.6 | +0.4 | 22/47 | 15/47 |
| Pirineus francesos | z12 | 80 | 1.2 | +0.4 | 3.1 | 8.8 | 69/80 | 3/80 | 54 | 1.1 | +0.4 | 44/54 | 3/54 |
| Pirineus francesos | z13 | 80 | 2.5 | +0.6 | 6.7 | 14.0 | 62/80 | 8/80 | 54 | 2.5 | +0.9 | 39/54 | 8/54 |
| Pirineus francesos | z14 | 80 | 3.7 | +1.0 | 8.9 | 17.7 | 61/80 | 8/80 | 54 | 3.8 | +1.4 | 36/54 | 8/54 |
| Pirineus francesos | z15 | 80 | 4.9 | +1.2 | 12.2 | 19.6 | 49/80 | 13/80 | 54 | 4.9 | +1.2 | 26/54 | 13/54 |
| Alps francesos | z12 | 80 | 1.1 | +0.5 | 2.1 | 8.9 | 70/80 | 2/80 | 53 | 1.2 | +0.6 | 45/53 | 2/53 |
| Alps francesos | z13 | 80 | 2.3 | +0.3 | 5.1 | 13.3 | 53/80 | 11/80 | 53 | 2.6 | +0.4 | 30/53 | 11/53 |
| Alps francesos | z14 | 80 | 4.0 | +0.7 | 6.9 | 21.2 | 43/80 | 14/80 | 53 | 4.5 | +0.7 | 20/53 | 14/53 |
| Alps francesos | z15 | 80 | 5.0 | +1.6 | 8.6 | 32.5 | 44/80 | 15/80 | 53 | 5.3 | +1.6 | 21/53 | 15/53 |
| Suïssa | z12 | 80 | 1.9 | +0.3 | 3.5 | 19.7 | 68/80 | 6/80 | 50 | 2.1 | -0.2 | 40/50 | 6/50 |
| Suïssa | z13 | 80 | 3.4 | +1.5 | 7.7 | 32.2 | 57/80 | 8/80 | 50 | 3.3 | +0.7 | 32/50 | 8/50 |
| Suïssa | z14 | 80 | 5.3 | +2.3 | 11.3 | 37.3 | 46/80 | 13/80 | 50 | 5.6 | +1.6 | 23/50 | 13/50 |
| Suïssa | z15 | 80 | 7.3 | +3.5 | 19.9 | 40.0 | 45/80 | 13/80 | 50 | 7.4 | +2.2 | 24/50 | 13/50 |
| Total | z12 | 400 | 1.4 | +0.4 | 2.9 | 19.7 | 340/400 | 24/400 | 243 | 1.4 | +0.2 | 193/243 | 24/243 |
| Total | z13 | 400 | 2.6 | +0.8 | 6.0 | 32.2 | 307/400 | 37/400 | 243 | 2.6 | +0.7 | 168/243 | 37/243 |
| Total | z14 | 400 | 4.1 | +1.2 | 9.4 | 37.3 | 272/400 | 51/400 | 243 | 4.2 | +1.1 | 135/243 | 51/243 |
| Total | z15 | 400 | 5.4 | +1.7 | 11.8 | 40.0 | 240/400 | 67/400 | 243 | 5.6 | +1.3 | 112/243 | 67/243 |
| Referències bones | z12 | 240 | 1.4 | +0.4 | 2.9 | 19.7 | 207/240 | 11/240 | 157 | 1.4 | +0.3 | 129/157 | 11/157 |
| Referències bones | z13 | 240 | 2.7 | +0.8 | 5.8 | 32.2 | 172/240 | 27/240 | 157 | 2.8 | +0.7 | 101/157 | 27/157 |
| Referències bones | z14 | 240 | 4.4 | +1.4 | 9.7 | 37.3 | 150/240 | 35/240 | 157 | 4.6 | +1.2 | 79/157 | 35/157 |
| Referències bones | z15 | 240 | 5.7 | +2.1 | 13.2 | 40.0 | 138/240 | 41/240 | 157 | 5.9 | +1.7 | 71/157 | 41/157 |

### Escala fixa de 15 m, centrada al píxel d'Ubac

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | z12 | 80 | 0.6 | +0.1 | 0.9 | 12.3 | 76/80 | 2/80 | 40 | 0.5 | -0.1 | 38/40 | 2/40 |
| Catalunya | z13 | 80 | 2.2 | +0.3 | 7.5 | 13.8 | 74/80 | 1/80 | 38 | 2.0 | +0.5 | 35/38 | 1/38 |
| Catalunya | z14 | 80 | 3.4 | +0.7 | 9.1 | 17.8 | 63/80 | 8/80 | 39 | 3.2 | +0.8 | 25/39 | 8/39 |
| Catalunya | z15 | 80 | 4.6 | +1.1 | 10.2 | 22.9 | 52/80 | 12/80 | 40 | 4.7 | +0.7 | 18/40 | 12/40 |
| Aragó | z12 | 80 | 0.7 | +0.2 | 1.7 | 3.9 | 72/80 | 3/80 | 46 | 0.7 | +0.1 | 39/46 | 3/46 |
| Aragó | z13 | 80 | 2.6 | +1.0 | 5.8 | 17.4 | 65/80 | 5/80 | 47 | 2.1 | +0.4 | 36/47 | 5/47 |
| Aragó | z14 | 80 | 4.0 | +1.4 | 9.5 | 24.6 | 57/80 | 7/80 | 48 | 4.1 | +1.1 | 29/48 | 7/48 |
| Aragó | z15 | 80 | 5.3 | +1.3 | 11.5 | 25.7 | 48/80 | 15/80 | 46 | 5.2 | -0.1 | 22/46 | 15/46 |
| Pirineus francesos | z12 | 80 | 0.3 | +0.1 | 0.6 | 1.5 | 78/80 | 0/80 | 52 | 0.2 | +0.1 | 51/52 | 0/52 |
| Pirineus francesos | z13 | 80 | 2.5 | +0.6 | 6.0 | 19.0 | 63/80 | 8/80 | 53 | 2.5 | +0.7 | 39/53 | 8/53 |
| Pirineus francesos | z14 | 80 | 3.7 | +1.0 | 9.1 | 19.2 | 63/80 | 7/80 | 53 | 3.8 | +1.4 | 37/53 | 7/53 |
| Pirineus francesos | z15 | 80 | 4.9 | +1.2 | 12.0 | 19.6 | 49/80 | 13/80 | 54 | 4.9 | +1.3 | 26/54 | 13/54 |
| Alps francesos | z12 | 80 | 0.4 | +0.1 | 0.7 | 2.0 | 76/80 | 2/80 | 55 | 0.4 | +0.1 | 51/55 | 2/55 |
| Alps francesos | z13 | 80 | 2.3 | +0.2 | 5.4 | 11.0 | 56/80 | 10/80 | 54 | 2.6 | +0.3 | 33/54 | 10/54 |
| Alps francesos | z14 | 80 | 4.0 | +0.7 | 7.2 | 21.3 | 43/80 | 14/80 | 53 | 4.5 | +0.7 | 20/53 | 14/53 |
| Alps francesos | z15 | 80 | 5.0 | +1.6 | 8.5 | 33.0 | 44/80 | 15/80 | 53 | 5.3 | +1.6 | 21/53 | 15/53 |
| Suïssa | z12 | 80 | 0.5 | +0.2 | 1.2 | 3.3 | 78/80 | 1/80 | 50 | 0.6 | +0.2 | 48/50 | 1/50 |
| Suïssa | z13 | 80 | 3.2 | +1.3 | 7.2 | 18.8 | 58/80 | 7/80 | 51 | 3.7 | +1.2 | 33/51 | 7/51 |
| Suïssa | z14 | 80 | 5.3 | +2.4 | 11.7 | 33.2 | 45/80 | 13/80 | 50 | 5.7 | +1.7 | 22/50 | 13/50 |
| Suïssa | z15 | 80 | 7.3 | +3.6 | 20.0 | 40.9 | 46/80 | 13/80 | 50 | 7.5 | +2.2 | 25/50 | 13/50 |
| Total | z12 | 400 | 0.5 | +0.1 | 1.0 | 12.3 | 380/400 | 8/400 | 243 | 0.5 | +0.1 | 227/243 | 8/243 |
| Total | z13 | 400 | 2.6 | +0.7 | 6.3 | 19.0 | 316/400 | 31/400 | 243 | 2.6 | +0.6 | 176/243 | 31/243 |
| Total | z14 | 400 | 4.1 | +1.2 | 9.7 | 33.2 | 271/400 | 49/400 | 243 | 4.3 | +1.2 | 133/243 | 49/243 |
| Total | z15 | 400 | 5.4 | +1.8 | 12.0 | 40.9 | 239/400 | 68/400 | 243 | 5.6 | +1.2 | 112/243 | 68/243 |
| Referències bones | z12 | 240 | 0.4 | +0.1 | 0.8 | 3.3 | 232/240 | 3/240 | 157 | 0.4 | +0.1 | 150/157 | 3/157 |
| Referències bones | z13 | 240 | 2.7 | +0.7 | 6.0 | 19.0 | 177/240 | 25/240 | 158 | 2.9 | +0.7 | 105/158 | 25/158 |
| Referències bones | z14 | 240 | 4.3 | +1.4 | 9.7 | 33.2 | 151/240 | 34/240 | 156 | 4.7 | +1.3 | 79/156 | 34/156 |
| Referències bones | z15 | 240 | 5.7 | +2.1 | 13.3 | 40.9 | 139/240 | 41/240 | 157 | 5.9 | +1.7 | 72/157 | 41/157 |

### Escala igualada

Mitjana de les cel·les de la referència a la mida de píxel de cada zoom.

| Regió | Zoom | n | Error abs. mitjà | Biaix | P90 | Màx. | Mateixa classe | Classe inferior | Pintat (ref. 30+): n | Error abs. mitjà | Biaix | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | z12 | 80 | 0.6 | +0.1 | 0.9 | 12.2 | 77/80 | 2/80 | 41 | 0.5 | -0.2 | 39/41 | 2/41 |
| Catalunya | z13 | 80 | 1.0 | -0.0 | 1.9 | 13.3 | 74/80 | 4/80 | 41 | 0.9 | -0.4 | 37/41 | 4/41 |
| Catalunya | z14 | 80 | 1.4 | +0.1 | 2.8 | 11.4 | 71/80 | 6/80 | 40 | 1.5 | -0.2 | 31/40 | 6/40 |
| Catalunya | z15 | 80 | 3.0 | +0.5 | 6.4 | 10.4 | 56/80 | 10/80 | 40 | 3.3 | +0.3 | 20/40 | 10/40 |
| Aragó | z12 | 80 | 0.6 | +0.1 | 1.5 | 3.3 | 72/80 | 3/80 | 46 | 0.6 | -0.0 | 39/46 | 3/46 |
| Aragó | z13 | 80 | 1.6 | +0.2 | 3.2 | 12.7 | 71/80 | 3/80 | 47 | 1.7 | -0.1 | 40/47 | 3/47 |
| Aragó | z14 | 80 | 2.7 | +0.1 | 5.8 | 13.8 | 66/80 | 6/80 | 51 | 2.8 | +0.0 | 38/51 | 6/51 |
| Aragó | z15 | 80 | 4.0 | -0.2 | 8.9 | 16.2 | 50/80 | 15/80 | 52 | 4.8 | -0.2 | 25/52 | 15/52 |
| Pirineus francesos | z12 | 80 | 0.1 | +0.0 | 0.3 | 0.6 | 78/80 | 0/80 | 52 | 0.1 | +0.0 | 51/52 | 0/52 |
| Pirineus francesos | z13 | 80 | 0.1 | -0.1 | 0.3 | 0.5 | 80/80 | 0/80 | 56 | 0.1 | -0.1 | 56/56 | 0/56 |
| Pirineus francesos | z14 | 80 | 0.1 | +0.0 | 0.4 | 0.5 | 78/80 | 1/80 | 54 | 0.1 | +0.0 | 52/54 | 1/54 |
| Pirineus francesos | z15 | 80 | 0.1 | +0.0 | 0.3 | 0.5 | 80/80 | 0/80 | 55 | 0.1 | -0.0 | 55/55 | 0/55 |
| Alps francesos | z12 | 80 | 0.2 | +0.0 | 0.4 | 0.5 | 79/80 | 1/80 | 54 | 0.2 | +0.0 | 53/54 | 1/54 |
| Alps francesos | z13 | 80 | 0.1 | +0.0 | 0.3 | 0.6 | 78/80 | 1/80 | 55 | 0.1 | +0.0 | 53/55 | 1/55 |
| Alps francesos | z14 | 80 | 0.1 | +0.0 | 0.3 | 0.6 | 78/80 | 1/80 | 52 | 0.1 | +0.0 | 51/52 | 1/52 |
| Alps francesos | z15 | 80 | 0.1 | -0.0 | 0.3 | 0.4 | 77/80 | 2/80 | 52 | 0.1 | +0.0 | 49/52 | 2/52 |
| Suïssa | z12 | 80 | 0.2 | +0.0 | 0.3 | 0.7 | 78/80 | 1/80 | 51 | 0.1 | -0.0 | 49/51 | 1/51 |
| Suïssa | z13 | 80 | 0.2 | -0.0 | 0.3 | 0.5 | 80/80 | 0/80 | 52 | 0.1 | -0.0 | 52/52 | 0/52 |
| Suïssa | z14 | 80 | 0.1 | +0.0 | 0.3 | 0.5 | 80/80 | 0/80 | 52 | 0.1 | +0.0 | 52/52 | 0/52 |
| Suïssa | z15 | 80 | 0.2 | -0.0 | 0.4 | 0.5 | 78/80 | 1/80 | 56 | 0.2 | -0.1 | 54/56 | 1/56 |
| Total | z12 | 400 | 0.3 | +0.0 | 0.7 | 12.2 | 384/400 | 7/400 | 244 | 0.3 | -0.0 | 231/244 | 7/244 |
| Total | z13 | 400 | 0.6 | +0.0 | 1.4 | 13.3 | 383/400 | 8/400 | 251 | 0.5 | -0.1 | 238/251 | 8/251 |
| Total | z14 | 400 | 0.9 | +0.0 | 2.7 | 13.8 | 373/400 | 14/400 | 249 | 0.9 | -0.0 | 224/249 | 14/249 |
| Total | z15 | 400 | 1.5 | +0.1 | 4.6 | 16.2 | 341/400 | 28/400 | 255 | 1.6 | +0.0 | 203/255 | 28/255 |
| Referències bones | z12 | 240 | 0.2 | +0.0 | 0.4 | 0.7 | 235/240 | 2/240 | 157 | 0.1 | +0.0 | 153/157 | 2/157 |
| Referències bones | z13 | 240 | 0.1 | -0.0 | 0.3 | 0.6 | 238/240 | 1/240 | 163 | 0.1 | -0.0 | 161/163 | 1/163 |
| Referències bones | z14 | 240 | 0.1 | +0.0 | 0.3 | 0.6 | 236/240 | 2/240 | 158 | 0.1 | +0.0 | 155/158 | 2/158 |
| Referències bones | z15 | 240 | 0.2 | -0.0 | 0.3 | 0.5 | 235/240 | 3/240 | 163 | 0.1 | -0.0 | 158/163 | 3/163 |

Amb LiDAR HD i swissALTI3D l'error és de 0,1° a 0,2° a tots els zooms: les tessel·les de Mapterhorn z12 a z15 són la dada de la font reduïda a la mida del píxel, i Ubac la llegeix bé. Catalunya i Aragó pugen amb la zoom perquè la referència té cel·les de 5 m i un píxel de z14 (3,5 m) o z15 (1,8 m) ja no la pot resoldre: això és un límit de la referència, no un error d'Ubac. El mateix límit afecta la comparació a escala fixa de 5 m a z14 i z15 en aquestes dues regions (160 de 400 punts), i per això es dona també el bloc de regions amb referència bona. El mostreig puntual en comptes de la mitjana dona el mateix quadre (error absolut mitjà total 0,6°, 0,8°, 1,1° i 1,7° a z12, z13, z14 i z15).

### Error per franja de pendent

Franja de la referència, a escala fixa de 5 m centrada al punt. Cada cel·la: error absolut mitjà, biaix, màxim absolut (n). Cal llegir-ho amb la cautela habitual: triar per la referència fa que les franges extremes semblin tenir biaix per regressió cap a la mitjana, fins i tot amb un lector sense biaix.

| Regió | Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- | --- |
| Catalunya | <30 | 3.0, +1.0, 20.1 (40) | 1.5, +0.2, 12.7 (40) | 1.5, +0.5, 10.7 (40) | 2.3, +0.8, 10.1 (40) |
| Catalunya | 30-35 | 2.6, -0.2, 15.1 (18) | 1.0, -0.1, 3.3 (18) | 1.6, -0.0, 5.5 (18) | 3.3, +0.8, 9.4 (18) |
| Catalunya | 35-40 | 1.8, -0.2, 6.3 (10) | 1.2, +0.1, 6.0 (10) | 1.2, +0.0, 3.4 (10) | 3.4, -0.5, 6.2 (10) |
| Catalunya | 40-45 | 5.0, -3.3, 7.8 (4) | 3.0, -1.9, 7.6 (4) | 1.4, -1.3, 4.5 (4) | 3.1, -1.0, 7.0 (4) |
| Catalunya | 45+ | 4.3, -4.2, 8.9 (8) | 3.3, -1.6, 8.9 (8) | 3.7, +0.6, 8.9 (8) | 4.9, +0.9, 10.2 (8) |
| Aragó | <30 | 1.6, -0.1, 4.1 (31) | 1.6, +0.1, 7.2 (31) | 2.5, +0.5, 12.6 (31) | 2.9, +0.5, 10.6 (31) |
| Aragó | 30-35 | 1.7, -0.7, 8.5 (18) | 0.9, +0.0, 3.2 (18) | 2.1, +0.2, 5.8 (18) | 3.8, +0.3, 9.1 (18) |
| Aragó | 35-40 | 1.7, +0.1, 5.6 (14) | 1.6, -0.2, 2.9 (14) | 1.6, -0.5, 4.9 (14) | 3.9, -1.3, 11.8 (14) |
| Aragó | 40-45 | 6.2, -5.8, 22.6 (8) | 1.3, -1.0, 6.2 (8) | 3.9, +2.4, 15.2 (8) | 5.0, +2.9, 10.4 (8) |
| Aragó | 45+ | 3.1, -0.5, 9.4 (9) | 2.4, +0.2, 6.2 (9) | 5.3, -0.4, 13.8 (9) | 8.6, -0.7, 19.3 (9) |
| Pirineus francesos | <30 | 2.5, +0.2, 8.8 (26) | 1.8, +0.0, 11.1 (26) | 1.2, +0.0, 4.1 (26) | 2.6, +0.9, 8.4 (26) |
| Pirineus francesos | 30-35 | 1.4, -0.3, 5.6 (16) | 0.8, +0.3, 1.9 (16) | 0.5, +0.4, 1.8 (16) | 1.4, +0.4, 3.9 (16) |
| Pirineus francesos | 35-40 | 2.8, +0.9, 6.0 (14) | 1.0, -0.0, 2.5 (14) | 1.0, +0.5, 2.7 (14) | 1.4, +0.4, 3.7 (14) |
| Pirineus francesos | 40-45 | 1.7, +0.4, 7.3 (8) | 1.7, -0.2, 3.6 (8) | 1.9, -0.4, 7.3 (8) | 4.9, -0.2, 17.3 (8) |
| Pirineus francesos | 45+ | 4.0, -2.6, 11.4 (16) | 3.0, -0.5, 7.9 (16) | 2.4, +1.0, 4.9 (16) | 5.3, +0.3, 18.4 (16) |
| Alps francesos | <30 | 2.8, +1.0, 8.1 (27) | 1.2, +0.2, 3.4 (27) | 1.1, -0.2, 5.2 (27) | 2.8, +1.1, 27.3 (27) |
| Alps francesos | 30-35 | 1.8, -0.2, 4.5 (13) | 1.0, -0.1, 3.9 (13) | 1.2, +0.7, 3.9 (13) | 2.4, +0.5, 7.3 (13) |
| Alps francesos | 35-40 | 2.7, -0.3, 10.1 (15) | 0.8, -0.3, 2.0 (15) | 0.6, +0.2, 2.2 (15) | 1.4, +0.2, 4.0 (15) |
| Alps francesos | 40-45 | 3.0, +0.8, 9.4 (13) | 1.3, +0.9, 3.6 (13) | 2.3, +1.0, 11.5 (13) | 4.2, +1.6, 19.9 (13) |
| Alps francesos | 45+ | 5.7, -2.2, 17.0 (12) | 2.4, -1.4, 5.8 (12) | 2.1, +0.4, 5.3 (12) | 4.0, +3.2, 17.3 (12) |
| Suïssa | <30 | 2.7, +0.5, 12.4 (25) | 1.8, +0.2, 8.3 (25) | 1.8, +0.7, 8.1 (25) | 3.8, +1.4, 17.4 (25) |
| Suïssa | 30-35 | 4.7, -0.7, 22.3 (17) | 1.5, -0.4, 7.3 (17) | 2.3, -1.1, 23.6 (17) | 3.0, +1.5, 15.1 (17) |
| Suïssa | 35-40 | 2.5, -0.8, 5.5 (15) | 0.9, -0.1, 3.0 (15) | 1.6, +0.5, 5.0 (15) | 2.8, +1.0, 8.1 (15) |
| Suïssa | 40-45 | 4.3, +0.9, 8.6 (4) | 1.5, +0.7, 3.2 (4) | 1.6, -0.6, 4.4 (4) | 4.1, -0.7, 9.6 (4) |
| Suïssa | 45+ | 8.3, -6.8, 31.3 (19) | 3.6, -2.2, 15.0 (19) | 3.5, +1.0, 13.5 (19) | 6.4, +2.2, 16.9 (19) |
| Total | <30 | 2.5, +0.5, 20.1 (149) | 1.6, +0.1, 12.7 (149) | 1.6, +0.3, 12.6 (149) | 2.8, +0.9, 27.3 (149) |
| Total | 30-35 | 2.5, -0.4, 22.3 (82) | 1.0, -0.1, 7.3 (82) | 1.6, -0.0, 23.6 (82) | 2.8, +0.7, 15.1 (82) |
| Total | 35-40 | 2.3, -0.1, 10.1 (68) | 1.1, -0.1, 6.0 (68) | 1.2, +0.1, 5.0 (68) | 2.5, -0.0, 11.8 (68) |
| Total | 40-45 | 3.8, -1.2, 22.6 (37) | 1.6, -0.1, 7.6 (37) | 2.4, +0.6, 15.2 (37) | 4.4, +1.0, 19.9 (37) |
| Total | 45+ | 5.5, -3.7, 31.3 (64) | 3.0, -1.2, 15.0 (64) | 3.2, +0.7, 13.8 (64) | 5.8, +1.3, 19.3 (64) |
| Referències bones | <30 | 2.6, +0.6, 12.4 (78) | 1.6, +0.1, 11.1 (78) | 1.3, +0.2, 8.1 (78) | 3.1, +1.1, 27.3 (78) |
| Referències bones | 30-35 | 2.7, -0.4, 22.3 (46) | 1.1, -0.1, 7.3 (46) | 1.3, -0.1, 23.6 (46) | 2.3, +0.8, 15.1 (46) |
| Referències bones | 35-40 | 2.7, -0.1, 10.1 (44) | 0.9, -0.1, 3.0 (44) | 1.1, +0.4, 5.0 (44) | 1.9, +0.5, 8.1 (44) |
| Referències bones | 40-45 | 2.8, +0.7, 9.4 (25) | 1.5, +0.5, 3.6 (25) | 2.0, +0.3, 11.5 (25) | 4.4, +0.7, 19.9 (25) |
| Referències bones | 45+ | 6.2, -4.2, 31.3 (47) | 3.1, -1.4, 15.0 (47) | 2.7, +0.9, 13.5 (47) | 5.4, +1.8, 18.4 (47) |

La mateixa taula a escala igualada:

| Regió | Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- | --- |
| Catalunya | <30 | 0.7, +0.4, 12.2 (39) | 1.1, +0.4, 13.3 (39) | 1.4, +0.4, 10.9 (40) | 2.7, +0.8, 10.4 (40) |
| Catalunya | 30-35 | 0.4, +0.1, 2.0 (16) | 0.5, -0.1, 2.2 (19) | 1.1, +0.2, 3.6 (18) | 2.8, +1.0, 9.2 (16) |
| Catalunya | 35-40 | 0.4, -0.1, 1.4 (15) | 0.6, -0.0, 1.4 (10) | 0.6, +0.1, 1.2 (8) | 3.8, -0.1, 7.2 (14) |
| Catalunya | 40-45 | 0.2, +0.2, 0.5 (3) | 1.2, -0.6, 2.4 (5) | 1.5, -0.6, 2.9 (7) | 4.3, +2.1, 6.0 (3) |
| Catalunya | 45+ | 1.3, -1.2, 6.7 (7) | 2.1, -1.7, 11.0 (7) | 3.5, -0.8, 11.4 (7) | 3.4, -1.1, 9.8 (7) |
| Aragó | <30 | 0.6, +0.3, 3.0 (34) | 1.4, +0.5, 8.4 (33) | 2.5, +0.2, 11.9 (29) | 2.6, -0.1, 11.7 (28) |
| Aragó | 30-35 | 0.4, +0.1, 0.9 (19) | 0.6, +0.0, 2.2 (17) | 2.2, +0.1, 5.8 (21) | 3.9, +0.7, 9.3 (22) |
| Aragó | 35-40 | 0.7, -0.2, 1.5 (13) | 1.8, +0.5, 7.0 (15) | 1.7, -0.2, 5.0 (13) | 3.8, -2.5, 11.5 (12) |
| Aragó | 40-45 | 0.8, +0.3, 2.3 (6) | 1.3, -0.2, 2.3 (6) | 2.0, +0.0, 3.4 (6) | 4.2, -0.7, 10.0 (7) |
| Aragó | 45+ | 1.0, -0.3, 3.3 (8) | 3.9, -1.1, 12.7 (9) | 5.6, +0.3, 13.8 (11) | 8.1, +0.9, 16.2 (11) |
| Pirineus francesos | <30 | 0.2, +0.1, 0.6 (28) | 0.2, -0.1, 0.4 (24) | 0.2, +0.0, 0.5 (26) | 0.2, +0.1, 0.5 (25) |
| Pirineus francesos | 30-35 | 0.1, +0.0, 0.4 (13) | 0.1, -0.0, 0.5 (17) | 0.2, -0.0, 0.5 (17) | 0.1, -0.0, 0.5 (15) |
| Pirineus francesos | 35-40 | 0.1, -0.0, 0.3 (11) | 0.1, -0.1, 0.4 (17) | 0.1, +0.0, 0.4 (11) | 0.2, +0.0, 0.4 (17) |
| Pirineus francesos | 40-45 | 0.1, +0.0, 0.2 (14) | 0.1, -0.0, 0.2 (7) | 0.1, -0.0, 0.2 (10) | 0.1, -0.0, 0.2 (7) |
| Pirineus francesos | 45+ | 0.1, +0.0, 0.2 (14) | 0.1, -0.0, 0.2 (15) | 0.1, +0.0, 0.1 (16) | 0.1, +0.0, 0.2 (16) |
| Alps francesos | <30 | 0.2, -0.0, 0.4 (26) | 0.2, -0.0, 0.6 (25) | 0.2, +0.0, 0.6 (28) | 0.2, -0.0, 0.4 (28) |
| Alps francesos | 30-35 | 0.2, -0.0, 0.5 (18) | 0.2, -0.0, 0.3 (18) | 0.1, -0.0, 0.3 (8) | 0.2, +0.0, 0.4 (10) |
| Alps francesos | 35-40 | 0.2, +0.1, 0.4 (13) | 0.1, +0.1, 0.2 (13) | 0.1, +0.0, 0.3 (20) | 0.2, -0.1, 0.4 (18) |
| Alps francesos | 40-45 | 0.1, +0.0, 0.3 (9) | 0.1, -0.0, 0.4 (13) | 0.1, +0.0, 0.4 (10) | 0.1, +0.0, 0.3 (10) |
| Alps francesos | 45+ | 0.1, +0.0, 0.2 (14) | 0.1, +0.0, 0.2 (11) | 0.1, -0.0, 0.3 (14) | 0.1, +0.0, 0.3 (14) |
| Suïssa | <30 | 0.2, +0.0, 0.7 (29) | 0.2, +0.0, 0.5 (28) | 0.2, +0.0, 0.4 (28) | 0.2, +0.0, 0.5 (24) |
| Suïssa | 30-35 | 0.2, -0.0, 0.6 (18) | 0.2, -0.0, 0.4 (15) | 0.2, -0.0, 0.5 (15) | 0.2, -0.1, 0.5 (18) |
| Suïssa | 35-40 | 0.2, +0.0, 0.4 (10) | 0.2, -0.0, 0.5 (13) | 0.2, +0.1, 0.4 (10) | 0.2, -0.1, 0.4 (11) |
| Suïssa | 40-45 | 0.1, -0.1, 0.2 (6) | 0.1, -0.1, 0.2 (5) | 0.1, +0.1, 0.4 (9) | 0.1, +0.1, 0.4 (6) |
| Suïssa | 45+ | 0.1, +0.0, 0.3 (17) | 0.1, -0.0, 0.2 (19) | 0.1, -0.0, 0.3 (18) | 0.1, -0.0, 0.4 (21) |
| Total | <30 | 0.4, +0.2, 12.2 (156) | 0.7, +0.2, 13.3 (149) | 0.9, +0.2, 11.9 (151) | 1.3, +0.2, 11.7 (145) |
| Total | 30-35 | 0.3, +0.0, 2.0 (84) | 0.3, -0.0, 2.2 (86) | 0.9, +0.0, 5.8 (79) | 1.7, +0.4, 9.3 (81) |
| Total | 35-40 | 0.3, -0.1, 1.5 (62) | 0.6, +0.1, 7.0 (68) | 0.5, -0.0, 5.0 (62) | 1.5, -0.5, 11.5 (72) |
| Total | 40-45 | 0.2, +0.0, 2.3 (38) | 0.5, -0.1, 2.4 (36) | 0.6, -0.1, 3.4 (42) | 1.4, +0.1, 10.0 (33) |
| Total | 45+ | 0.3, -0.2, 6.7 (60) | 0.9, -0.4, 12.7 (61) | 1.4, -0.0, 13.8 (66) | 1.7, +0.0, 16.2 (69) |
| Referències bones | <30 | 0.2, +0.0, 0.7 (83) | 0.2, -0.0, 0.6 (77) | 0.2, +0.0, 0.6 (82) | 0.2, +0.0, 0.5 (77) |
| Referències bones | 30-35 | 0.2, -0.0, 0.6 (49) | 0.2, -0.0, 0.5 (50) | 0.1, -0.0, 0.5 (40) | 0.2, -0.0, 0.5 (43) |
| Referències bones | 35-40 | 0.2, +0.0, 0.4 (34) | 0.1, -0.0, 0.5 (43) | 0.1, +0.0, 0.4 (41) | 0.2, -0.0, 0.4 (46) |
| Referències bones | 40-45 | 0.1, -0.0, 0.3 (29) | 0.1, -0.0, 0.4 (25) | 0.1, +0.0, 0.4 (29) | 0.1, +0.0, 0.4 (23) |
| Referències bones | 45+ | 0.1, +0.0, 0.3 (45) | 0.1, -0.0, 0.2 (45) | 0.1, -0.0, 0.3 (48) | 0.1, -0.0, 0.4 (51) |

### Punts que llegeixen una classe per sota

Direcció que importa (constitució I). Punts on Ubac mostra una classe inferior a la de la referència, sobre els punts de cada franja, els 400 junts.

5 m, centrada al punt:

| Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- |
| 30-35 | 19/82 | 7/82 | 9/82 | 15/82 |
| 35-40 | 15/68 | 11/68 | 7/68 | 17/68 |
| 40-45 | 16/37 | 6/37 | 6/37 | 9/37 |
| 45+ | 14/64 | 9/64 | 4/64 | 9/64 |

5 m, centrada al píxel:

| Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- |
| 30-35 | 11/77 | 8/84 | 7/78 | 16/81 |
| 35-40 | 14/70 | 7/65 | 6/67 | 18/68 |
| 40-45 | 9/37 | 4/38 | 6/40 | 8/37 |
| 45+ | 11/59 | 3/63 | 2/63 | 10/64 |

15 m, centrada al punt:

| Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- |
| 30-35 | 9/85 | 8/85 | 17/85 | 21/85 |
| 35-40 | 6/68 | 10/68 | 12/68 | 18/68 |
| 40-45 | 2/32 | 9/32 | 11/32 | 13/32 |
| 45+ | 7/58 | 10/58 | 11/58 | 15/58 |

15 m, centrada al píxel:

| Franja de la referència | z12 | z13 | z14 | z15 |
| --- | --- | --- | --- | --- |
| 30-35 | 4/80 | 7/86 | 16/87 | 22/86 |
| 35-40 | 3/68 | 7/64 | 12/67 | 17/65 |
| 40-45 | 0/36 | 10/36 | 10/34 | 15/34 |
| 45+ | 1/59 | 7/57 | 11/55 | 14/58 |

### Comparació parella a parella

Mateixos punts a dues zooms. El guany és la diferència d'error absolut mitjà (positiu: la zoom nova s'acosta més a la referència), amb interval de confiança del 95 % per remostreig. "Només a z_x" són els punts pintats (referència de 30° o més) on només aquesta zoom llegeix una classe per sota, amb la prova de signes exacta bilateral. La fila "Referències bones" agrupa Pirineus francesos, Alps francesos i Suïssa.

z12 a z13, 5 m centrada al punt:

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | p (signes) | 45+: n | 45+ inferior només a z12 | Només a z13 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 3.0 | 1.6 | +1.4 (+0.7 to +2.2) | 40 | 3 | 0 | 0.25 | 8 | 1 | 0 | 1.00 |
| Aragó | 80 | 2.3 | 1.5 | +0.8 (+0.1 to +1.6) | 49 | 8 | 3 | 0.23 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 2.5 | 1.7 | +0.9 (+0.4 to +1.4) | 54 | 3 | 2 | 1.00 | 16 | 1 | 1 | 1.00 |
| Alps francesos | 80 | 3.1 | 1.3 | +1.8 (+1.3 to +2.4) | 53 | 11 | 1 | 0.01 | 12 | 2 | 1 | 1.00 |
| Suïssa | 80 | 4.5 | 2.0 | +2.5 (+1.7 to +3.6) | 55 | 14 | 2 | 0.00 | 19 | 3 | 0 | 0.25 |
| Total | 400 | 3.1 | 1.6 | +1.5 (+1.2 to +1.8) | 251 | 39 | 8 | 0.00 | 64 | 7 | 2 | 0.18 |
| Referències bones | 240 | 3.4 | 1.6 | +1.7 (+1.3 to +2.2) | 162 | 28 | 5 | 0.00 | 47 | 6 | 2 | 0.29 |

z12 a z13, 5 m centrada al píxel:

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | p (signes) | 45+: n | 45+ inferior només a z12 | Només a z13 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 2.7 | 1.2 | +1.5 (+0.9 to +2.0) | 40 | 5 | 0 | 0.06 | 8 | 2 | 0 | 0.50 |
| Aragó | 80 | 2.4 | 1.5 | +0.8 (+0.4 to +1.3) | 46 | 12 | 0 | 0.00 | 9 | 1 | 0 | 1.00 |
| Pirineus francesos | 80 | 2.5 | 0.9 | +1.6 (+1.1 to +2.1) | 56 | 7 | 3 | 0.34 | 16 | 4 | 0 | 0.13 |
| Alps francesos | 80 | 2.2 | 0.9 | +1.3 (+0.9 to +1.7) | 52 | 5 | 4 | 1.00 | 10 | 1 | 0 | 1.00 |
| Suïssa | 80 | 3.6 | 1.0 | +2.6 (+1.9 to +3.3) | 49 | 8 | 2 | 0.11 | 16 | 2 | 0 | 0.50 |
| Total | 400 | 2.7 | 1.1 | +1.5 (+1.3 to +1.8) | 243 | 37 | 9 | 0.00 | 59 | 10 | 0 | 0.00 |
| Referències bones | 240 | 2.8 | 1.0 | +1.8 (+1.5 to +2.2) | 157 | 20 | 9 | 0.06 | 42 | 7 | 0 | 0.02 |

z12 a z13, 15 m centrada al punt:

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | p (signes) | 45+: n | 45+ inferior només a z12 | Només a z13 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 1.4 | 2.4 | -1.0 (-1.6 to -0.6) | 39 | 3 | 0 | 0.25 | 8 | 1 | 0 | 1.00 |
| Aragó | 80 | 1.3 | 2.5 | -1.2 (-1.8 to -0.7) | 47 | 4 | 4 | 1.00 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 1.2 | 2.5 | -1.2 (-1.8 to -0.8) | 54 | 3 | 8 | 0.23 | 12 | 1 | 2 | 1.00 |
| Alps francesos | 80 | 1.1 | 2.3 | -1.3 (-1.7 to -0.8) | 53 | 0 | 9 | 0.00 | 12 | 0 | 3 | 0.25 |
| Suïssa | 80 | 1.9 | 3.4 | -1.5 (-2.3 to -0.6) | 50 | 3 | 5 | 0.73 | 17 | 0 | 0 | 1.00 |
| Total | 400 | 1.4 | 2.6 | -1.2 (-1.5 to -1.0) | 243 | 13 | 26 | 0.05 | 58 | 2 | 5 | 0.45 |
| Referències bones | 240 | 1.4 | 2.7 | -1.3 (-1.7 to -1.0) | 157 | 6 | 22 | 0.00 | 41 | 1 | 5 | 0.22 |

z12 a z13, 15 m centrada al píxel:

| Regió | n | Error abs. mitjà z12 | Error abs. mitjà z13 | Guany, interval 95 % | Pintats: n | Classe inferior només a z12 | Només a z13 | p (signes) | 45+: n | 45+ inferior només a z12 | Només a z13 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 0.6 | 2.2 | -1.6 (-2.2 to -1.1) | 40 | 1 | 0 | 1.00 | 7 | 0 | 0 | 1.00 |
| Aragó | 80 | 0.7 | 2.6 | -1.9 (-2.6 to -1.2) | 46 | 3 | 4 | 1.00 | 8 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 0.3 | 2.5 | -2.2 (-2.9 to -1.6) | 52 | 0 | 8 | 0.01 | 14 | 0 | 2 | 0.50 |
| Alps francesos | 80 | 0.4 | 2.3 | -2.0 (-2.4 to -1.5) | 55 | 1 | 8 | 0.04 | 13 | 0 | 3 | 0.25 |
| Suïssa | 80 | 0.5 | 3.2 | -2.7 (-3.4 to -2.0) | 50 | 0 | 6 | 0.03 | 17 | 0 | 1 | 1.00 |
| Total | 400 | 0.5 | 2.6 | -2.1 (-2.3 to -1.8) | 243 | 5 | 26 | 0.00 | 59 | 0 | 6 | 0.03 |
| Referències bones | 240 | 0.4 | 2.7 | -2.3 (-2.6 to -1.9) | 157 | 1 | 22 | 0.00 | 44 | 0 | 6 | 0.03 |

z13 a z14, 5 m centrada al punt:

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | p (signes) | 45+: n | 45+ inferior només a z13 | Només a z14 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 1.6 | 1.7 | -0.1 (-0.5 to +0.3) | 40 | 2 | 3 | 1.00 | 8 | 0 | 0 | 1.00 |
| Aragó | 80 | 1.5 | 2.7 | -1.2 (-1.9 to -0.6) | 49 | 4 | 2 | 0.69 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 1.7 | 1.3 | +0.4 (-0.0 to +0.8) | 54 | 6 | 3 | 0.51 | 16 | 3 | 1 | 0.63 |
| Alps francesos | 80 | 1.3 | 1.4 | -0.1 (-0.5 to +0.2) | 53 | 7 | 1 | 0.07 | 12 | 3 | 0 | 0.25 |
| Suïssa | 80 | 2.0 | 2.2 | -0.3 (-1.0 to +0.4) | 55 | 2 | 5 | 0.45 | 19 | 1 | 1 | 1.00 |
| Total | 400 | 1.6 | 1.9 | -0.3 (-0.5 to -0.0) | 251 | 21 | 14 | 0.31 | 64 | 7 | 2 | 0.18 |
| Referències bones | 240 | 1.6 | 1.6 | -0.0 (-0.3 to +0.3) | 162 | 15 | 9 | 0.31 | 47 | 7 | 2 | 0.18 |

z13 a z14, 5 m centrada al píxel:

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | p (signes) | 45+: n | 45+ inferior només a z13 | Només a z14 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 1.2 | 1.5 | -0.3 (-0.6 to +0.1) | 41 | 3 | 4 | 1.00 | 7 | 0 | 0 | 1.00 |
| Aragó | 80 | 1.5 | 2.8 | -1.2 (-1.7 to -0.8) | 47 | 3 | 5 | 0.73 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 0.9 | 1.1 | -0.2 (-0.4 to +0.0) | 54 | 3 | 3 | 1.00 | 15 | 0 | 1 | 1.00 |
| Alps francesos | 80 | 0.9 | 1.1 | -0.2 (-0.5 to +0.1) | 53 | 5 | 1 | 0.22 | 13 | 2 | 0 | 0.50 |
| Suïssa | 80 | 1.0 | 1.8 | -0.7 (-1.1 to -0.4) | 55 | 6 | 5 | 1.00 | 19 | 1 | 1 | 1.00 |
| Total | 400 | 1.1 | 1.7 | -0.5 (-0.7 to -0.4) | 250 | 20 | 18 | 0.87 | 63 | 3 | 2 | 1.00 |
| Referències bones | 240 | 1.0 | 1.3 | -0.4 (-0.6 to -0.2) | 162 | 14 | 9 | 0.40 | 47 | 3 | 2 | 1.00 |

z13 a z14, 15 m centrada al punt:

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | p (signes) | 45+: n | 45+ inferior només a z13 | Només a z14 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 2.4 | 3.4 | -1.0 (-1.4 to -0.6) | 39 | 1 | 5 | 0.22 | 8 | 0 | 0 | 1.00 |
| Aragó | 80 | 2.5 | 4.0 | -1.4 (-2.2 to -0.8) | 47 | 1 | 3 | 0.63 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 2.5 | 3.7 | -1.2 (-1.8 to -0.6) | 54 | 3 | 3 | 1.00 | 12 | 1 | 1 | 1.00 |
| Alps francesos | 80 | 2.3 | 4.0 | -1.7 (-2.3 to -1.2) | 53 | 2 | 5 | 0.45 | 12 | 2 | 1 | 1.00 |
| Suïssa | 80 | 3.4 | 5.3 | -1.9 (-2.8 to -1.1) | 50 | 0 | 5 | 0.06 | 17 | 0 | 2 | 0.50 |
| Total | 400 | 2.6 | 4.1 | -1.5 (-1.7 to -1.2) | 243 | 7 | 21 | 0.01 | 58 | 3 | 4 | 1.00 |
| Referències bones | 240 | 2.7 | 4.4 | -1.6 (-2.0 to -1.2) | 157 | 5 | 13 | 0.10 | 41 | 3 | 4 | 1.00 |

z13 a z14, 15 m centrada al píxel:

| Regió | n | Error abs. mitjà z13 | Error abs. mitjà z14 | Guany, interval 95 % | Pintats: n | Classe inferior només a z13 | Només a z14 | p (signes) | 45+: n | 45+ inferior només a z13 | Només a z14 | p (signes) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catalunya | 80 | 2.2 | 3.4 | -1.2 (-1.6 to -0.7) | 38 | 0 | 7 | 0.02 | 7 | 0 | 0 | 1.00 |
| Aragó | 80 | 2.6 | 4.0 | -1.4 (-2.0 to -0.8) | 47 | 1 | 3 | 0.63 | 9 | 0 | 0 | 1.00 |
| Pirineus francesos | 80 | 2.5 | 3.7 | -1.2 (-1.8 to -0.7) | 53 | 4 | 3 | 1.00 | 14 | 1 | 1 | 1.00 |
| Alps francesos | 80 | 2.3 | 4.0 | -1.7 (-2.2 to -1.1) | 54 | 1 | 5 | 0.22 | 12 | 1 | 1 | 1.00 |
| Suïssa | 80 | 3.2 | 5.3 | -2.2 (-3.1 to -1.3) | 51 | 0 | 6 | 0.03 | 15 | 0 | 2 | 0.50 |
| Total | 400 | 2.6 | 4.1 | -1.5 (-1.8 to -1.2) | 243 | 6 | 24 | 0.00 | 57 | 2 | 4 | 0.69 |
| Referències bones | 240 | 2.7 | 4.3 | -1.7 (-2.1 to -1.3) | 158 | 5 | 14 | 0.06 | 41 | 2 | 4 | 0.69 |

## Raonament

1. **L'escala decideix.** Passar de z12 a z13 millora l'error a 5 m (2,7° a 1,1° amb la referència al píxel; guany de +1,5° amb la referència al punt, interval +1,2 a +1,8) i l'empitjora a 15 m (0,5° a 2,6° al píxel). De z13 a z14, a 5 m z14 no millora z13 (1,1° contra 1,7° al píxel) i a 15 m empitjora (2,6° contra 4,1°). Cap zoom no guanya a les dues escales.
2. **A 5 m, z13.** Millor error mitjà que z12 i z14 en tots els blocs excepte un empat amb z14 a les regions bones amb la referència al punt (1,6° i 1,6°). La classe inferior no separa z13 de z14: 21 contra 14 punts només a una zoom (p = 0,31, referència al punt, totes) i 20 contra 18 (p = 0,87, referència al píxel). Contra z12, z13 llegeix per sota menys vegades (39 contra 8, p < 0,01, referència al punt).
3. **A 15 m, z12.** A 15 m la finestra de 3x3 de z12 (42 m) és la que s'assembla a la referència. La zoom més fina llegeix els esglaons i les roques que una finestra de 45 m no veu, i llegeix per sota més sovint (51 punts a z14 contra 24 a z12, referència al punt).
4. **Taula per regió.** A 5 m només es justificaria si una regió demostrés millora amb z14 de manera clara. No és el cas: el millor candidat és Pirineus francesos (z13 1,7° i z14 1,3° amb la referència al punt, l'interval toca zero) i amb la referència al píxel torna a z13 (0,9° i 1,1°). Aragó va al revés (1,5° contra 2,7°) amb una referència feble.
5. **Cost.** Amb Zc = z13, una tessel·la de pendent a z12 vol 4 tessel·les DEM filles, a z11 16 i a z10 64 (contra 16, 64 i 256 amb z14). Amb Zc = z12 no hi ha arxius regionals ni tessel·les filles noves. T014 ha de decidir Zmin amb la xifra que correspongui.

## Evidència feble

- **Dues de cinc regions tenen una referència que no és la de la dada.** Aragó (MDT05 de 5 m contra MDT02 de 2 m) i Catalunya (ICGC contra CNIG). Les dues són de 5 m, de manera que a z14 i z15 no poden resoldre el píxel. Són 160 de 400 punts, i són les que fan pujar l'error de z14 i z15 a 5 m. Part de l'avantatge de z13 sobre z14 amb tots els punts (1,6° contra 1,9° amb la referència al punt) ve d'aquest límit: amb les regions de referència bona és un empat (1,6° i 1,6°).
- **Mostra petita on importa.** 64 punts a 45+ en total, i entre 8 i 19 per regió. Les diferències de recompte de classe inferior entre z13 i z14 (7 contra 2 a 45+ amb la referència al punt) són indistingibles del soroll. Aquesta mostra no pot detectar una diferència petita en la direcció que més importa, ni a favor ni en contra de cap zoom.
- **Comparacions múltiples i punts agrupats.** Vegeu Mètode: sense correcció, i amb punts d'una mateixa vall que no són independents.
- **La màscara depèn d'Ubac i dels serveis.** Vegeu Mètode. El 63 % de punts pintats és una xifra d'aquesta màscara, no una proporció real de terreny.
- **El resultat anterior no es reprodueix.** `research-hires.md` deia que a Catalunya llisa la cua 45+ era pitjor a z14 (error màxim 17,2°) que a z12 (12,4°), i que a Aragó i als Pirineus francesos l'error pujava de z13 a z14. Aquí, a Catalunya 45+ el màxim és 8,9° a z12, z13 i z14 (8 punts, d'una altra mostra). A Aragó l'error puja de z13 a z14 (1,5° a 2,7°), però amb una referència feble. Als Pirineus francesos baixa (1,7° a 1,3°) amb LiDAR HD.
- **Només cinc regions.** Àustria, Itàlia, Escandinàvia i Andorra no s'han mesurat. Fora d'aquestes regions, qualsevol Zc és una suposició raonable i no una mesura.
- **Una sola data.** Els serveis IGN, IDEE i swisstopo són en viu i canvien sense avís. La mostra es pot refer amb la mateixa llavor, però no amb les mateixes dades.
- **No mesura** temps, mida ni mòbil: això és T014.

## Conseqüència per a les tasques següents

Si l'Alex tria 5 m: T013 i T014 fixen Zc = z13 (`maxzoom` de la capa de pendent a 13; límit de tessel·les filles de T014 amb 4 per tessel·la a z12). Si tria 15 m: Zc = z12, T012 i T013 perden el sentit per al pendent i caldria revisar-los. No es toca res més fins que ho decideixi.

# T014: zoom mínima de la capa (Zmin) i màxim de tessel·les filles

Executat el 2026-12-18 amb `pnpm validate:zmin` (cal xarxa i el Chromium de Playwright). Prototip a
`apps/web/validation/zmin.validation.ts` i `zmin.worker.ts`; no s'envia i no toca codi de producte
(T015).

## Decisió de l'Alex, 2026-12-18

**Opció B: tot el pendent es precalcula fora de línia en tessel·les de classe i el navegador deixa
de calcular pendent a partir del DEM.** De moment les tessel·les es guarden en aquest portàtil;
l'allotjament a Cloudflare R2 s'ajorna fins al desplegament. Motius que les mesures donen per a B
(l'anàlisi; l'Alex ha triat B després de veure aquestes xifres): el client llegeix 1 petició de 48 a 63 KB i triga de 2 a 5 ms a descodificar, contra 14
a 98 peticions, 2 a 15 MB i de 0,18 a 6,4 s de CPU per tessel·la amb l'opció A; i la càrrega sobre
l'endpoint gratuït de Mapterhorn (principi VI) baixa d'uns 12 a 184 MB per pantalla a una baixada
única en construir, amb els arxius regionals sencers.

**Zmin ja no la fixa el cost al client.** La piràmide de màxims precalculada fa barates les vistes
allunyades: una tessel·la costa el mateix a qualsevol zoom. Zmin i el nivell més baix de la
piràmide es triaran a la nova feina d'especificació (el límit passa a ser la fidelitat i la mida del
pipeline). Sobre la fidelitat: `research-hires.md`, secció 4, estima que el màxim de classe pinta 1,7
vegades l'àrea 45+ real a z12 i 3,1 a 3,6 a z10; és un model sobre l'ICGC de 5 m en tres finestres
de 4 km, no una mesura sobre tessel·les de Mapterhorn ni de T014, i només és un ordre de magnitud. La recomanació de Zmin = 12 i del
màxim de 4 tessel·les filles de sota era per a l'opció A i es conserva només com a evidència. El
`minZoom` del mapa provisional (T021) continua sent 5. La reestructuració de l'especificació i de
les tasques es fa a part, no en aquest PR.

## Evidència: recomanació per a l'opció A (càlcul al navegador), no adoptada

- **Zmin = 12.** Una tessel·la de pendent a z12 costa 4 tessel·les DEM filles a z13 (12 amb la
  vora de veïnes que demana Horn), 2,1 MB i 0,2 s de CPU d'escriptori. A z11 costa 32 tessel·les
  (5,2 MB) i en el mòbil emulat 5,3 s de baixada i 1,8 s de CPU per tessel·la; una pantalla de
  mòbil en 22 a 31 MB. A z10 són 96 tessel·les (15 MB) per tessel·la i 6,4 s de CPU al mòbil emulat.
- **Màxim de tessel·les filles: 4 de nucli (12 DEM amb la vora), no 16.** El límit provisional de 16
  deixaria entrar z11, que les mesures no sostenen al mòbil. Amb la vora, z11 ja són 32, així que
  el 16 provisional no deia el mateix que el que es baixa.
- **`minZoom` del mapa: 5** (T021), sense canvis. És independent de Zmin.
- Si l'Alex vol Zmin = 11, cal acceptar 32 tessel·les DEM (5,2 MB) per tessel·la i 22 MB per
  pantalla de mòbil; amb 4G emulat la pantalla triga uns 20 s a omplir-se.

## Com s'ha mesurat

Pendent a z12, z11 i z10 a partir de tessel·les z13 reals de Mapterhorn (arxius regionals
`6-X-Y.pmtiles`), en dos llocs: Aneto (Pirineus, `6-32-23`) i Mont Blanc (Alps, `6-33-22`). Per a
cada tessel·la: baixada amb 6 peticions en paral·lel (PMTiles, `cache: no-store`, és a dir
memòria cau buida), descodificació WebP amb `createImageBitmap`, Horn i classificació amb les
funcions de l'app (`padElevation`, `slopeDegreesPadded`, `slopeClass`), màxim de classe per píxel
de sortida (el que farà `reduce.ts`) i codificació PNG. Les tessel·les "amb vora" són les de
nucli (2^n per 2^n) més les 4 vores de veïnes de costat, sense les 4 cantonades (com fa
`padElevation` a T009, que les omple des del veí de costat): z12 4+8, z11 16+16, z10 64+32.

Emulació, no un mòbil real: Chromium sense capçalera, CDP `Emulation.setCPUThrottlingRate` 4x i
`Network.emulateNetworkConditions` (4G: 9 Mbps, 170 ms; Fast 3G: 1,6 Mbps, 562 ms). Troballa:
**l'estrangulament de CPU i de xarxa del CDP arriba al fil principal de la pàgina i no als
workers** (un bucle fix triga 118 ms al worker i 111 ms al fil principal sense límit; amb 4x, 120
ms al worker i 643 ms al fil principal). Per això les xifres de mòbil són de la mateixa funció
executada al fil principal amb l'estrangulament, i serveixen com a cost de CPU d'un fil de mòbil;
no representen el fil principal del mòbil, que a producció no farà aquest treball (constitució V).
Sonda de xarxa (una petició de rang d'1 MB a `planet.pmtiles`): al fil principal, 229 ms sense límit,
1.108 ms amb 4G emulat i 5.646 ms amb Fast 3G (coherent amb 9 i 1,6 Mbps més la latència); al
worker, 3.033 ms sense límit (primera connexió en fred), 300 ms amb 4G i 265 ms amb Fast 3G, és a
dir, tampoc s'estrangula.

## Per tessel·la de pendent (escriptori, worker; intervals entre Aneto i Mont Blanc, una execució cada un)

| Zoom | Filles + vora | Peticions | Descàrrega | Baixada | Descodif. total (mediana per tessel·la) | Horn total (mediana) | Màxim | CPU total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| z12 | 4 + 8 | 14 | 1,98 a 2,15 MB | 0,7 a 1,3 s | 81 a 96 ms (7 ms) | 63 a 65 ms (15 ms) | 17 ms | 173 a 186 ms |
| z11 | 16 + 16 | 34 | 5,00 a 5,44 MB | 1,2 s | 235 a 245 ms (7 ms) | 264 a 286 ms (17 ms) | 49 a 55 ms | 554 a 596 ms |
| z10 | 64 + 32 | 98 | 14,7 a 15,4 MB | 2,2 a 2,9 s | 639 a 657 ms (6 ms) | 910 ms (14 ms) | 142 a 150 ms | 1.699 a 1.722 ms |

Les peticions inclouen la lectura de capçalera i directori de l'arxiu (2) i una per tessel·la. La
tessel·la DEM fa 153 a 190 KB. Horn costa 14 a 18 ms per tessel·la z13 i la descodificació WebP 6
a 7 ms. La baixada de l'escriptori no és de xarxa estrangulada.

## Mòbil emulat (4x CPU al fil principal, Aneto)

| Zoom | Baixada 4G | Baixada Fast 3G | Descodif. total | Horn total (mediana) | Màxim | CPU total |
| --- | --- | --- | --- | --- | --- | --- |
| z12 | 2,6 s | 12,2 s | 145 a 183 ms | 280 a 300 ms (72 a 78 ms) | 87 a 89 ms | 542 a 607 ms |
| z11 | 5,3 s | 27,5 s | 367 a 408 ms | 1.175 a 1.385 ms (74 a 86 ms) | 233 a 294 ms | 1.816 a 2.118 ms |
| z10 | 14,1 s | 73 s (calculat: 14,7 MB a 1,6 Mbps, no mesurat) | 1.064 ms | 4.616 ms (71 ms) | 739 ms | 6.448 ms |

Al fil principal d'un mòbil, un sol Horn (72 ms) ja supera 18 vegades els 4 ms de la constitució V:
el càlcul va als workers, com ja decideix T008. Aquí no s'ha pogut estrangular un worker; el cost
real en un worker de mòbil és entre la columna d'escriptori i aquesta.

## Per pantalla

Tessel·les de pendent visibles amb mapa pla i pitjor alineació, `ceil(amplada/512)+1` per
`ceil(alçada/512)+1`: escriptori 1440x900, 4x3 = 12; mòbil 390x844, 2x3 = 6. Amb inclinació de
60 graus se'n carreguen més i no s'ha mesurat. Les CPU per pantalla no són 12 o 6 vegades la CPU per
tessel·la mesurada: surten de costos unitaris (descodificació 7 ms per tessel·la DEM a l'escriptori i
11,5 ms al mòbil; Horn 15,5 i 73 ms per tessel·la de nucli; màxim 2 a 22 ms per fill; codificació 8 i
35 ms per tessel·la de pendent) multiplicats pels recomptes de cada cas, i per això difereixen una
mica del producte. Els totals són el producte de les xifres per
tessel·la (no una càrrega real de pantalla sencera, per no malmenar l'endpoint gratuït, constitució
VI), amb 160 KB per tessel·la DEM. "Independents" és com ho fa T009 avui (cada tessel·la baixa les
seves); "compartides" és la unió de tessel·les DEM de la pantalla, el mínim si T015 les
reaprofita.

| Zoom | Pantalla | DEM independents | MB | DEM compartides | MB | CPU (indep. / compart.) | Baixada 4G (compart.) | Baixada Fast 3G (compart.) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| z12 | escriptori | 144 | 23 | 76 | 12 | 2,0 s / 1,6 s | no estrangulat | no estrangulat |
| z11 | escriptori | 384 | 61 | 248 | 40 | 6,4 s / 5,4 s | | |
| z10 | escriptori | 1.152 | 184 | 880 | 141 | 21,8 s / 19,9 s | | |
| z12 | mòbil | 72 | 11,5 | 44 | 7 | 3,3 s / 3,0 s | 6 s | 35 s |
| z11 | mòbil | 192 | 31 | 136 | 22 | 10,8 s / 10,2 s | 19 s | 109 s |
| z10 | mòbil | 576 | 92 | 464 | 74 | 39,3 s / 38,0 s | 66 s | 371 s |

La CPU és suma de fils; amb dos workers el temps de paret és la meitat com a mínim. Per
comparació, a z13 o més una pantalla d'escriptori són uns 12 x 5 = 60 tessel·les (uns 10 MB).
Només z12 es manté dins d'un ordre de magnitud d'això; z11 és 4 a 6 vegades més i z10 15 a 18.

## Principis

- **V (fil principal sota 4 ms, feina pesada als workers):** compleix si tot el treball (baixada,
  descodificació, Horn, màxim) va a workers; el que queda al fil principal és passar els buffers
  (transferibles, sense còpia). Aquest cost de traspàs no s'ha mesurat a un protocol real (és
  feina de T015, que haurà d'ampliar `perf.spec.ts`). Memòria: a z10 el worker veu 96 tessel·les;
  si les manté descodificades són uns 96 MB de RGBA, així que T015 les ha de processar una a una.
- **VI (endpoint gratuït):** una pantalla d'escriptori a z11 baixa 40 a 61 MB i a z10 141 a 184 MB
  de Mapterhorn, contra uns 10 MB a z13. Zmin = 12 la deixa a 12 a 23 MB. Amb z11 el càrrec per
  usuari seria 4 a 6 vegades més per al servei gratuït.

## Primera lectura d'un arxiu regional

Mesurada a l'escriptori, sense estrangular (3 peticions): capçalera i directori arrel (1 petició,
16.384 B, 135 a 168 ms), i la primera tessel·la (2 peticions: directori de fulles i tessel·la, 254
a 298 ms; 10 a 11 KB de directori més la tessel·la). La segona tessel·la de la mateixa regió: 1
petició, 121 a 167 ms. Planet: igual (127 ms, 254 ms, 167 ms). És una vegada per regió z6 i sessió.
Les tres peticions van en sèrie: amb 170 ms de latència (4G) són uns 0,5 s i amb 562 ms (Fast 3G)
uns 1,7 s, **calculat, no mesurat** (aquesta lectura va passar pel worker, que no s'estrangula). Una
tessel·la z10 pot tocar dues regions z6: dues primeres lectures.

## Opció B: pendent precomputat fora de línia

Com a alternativa al càlcul al navegador: es calcula el pendent una vegada, amb el mateix codi
d'Ubac, a partir de z13 de Mapterhorn, i es guarden les classes com a tessel·les ràster en un
PMTiles a Cloudflare R2. Els nivells z12, z11, z10 (i inferiors) es construeixen amb el màxim de
classe 2x2. El client llegeix 1 tessel·la per tessel·la de pendent, sense descodificar DEM ni Horn.
**L'Alex l'ha triada el 2026-12-18** (vegeu dalt).

Mesurat en un bloc real: la tessel·la z10 d'Aneto (8x8 tessel·les z13, uns 28 per 28 km, 64
tessel·les, amb la vora de 32 més, 96 baixades, 14,7 MB). Terreny de molt de relleu, però és un sol bloc: les mides són un
ordre de magnitud i no un límit; dades alpines de més resolució (Suïssa, Àustria) poden fer
fitxers més grans.

| Format | z13 | z12 | z11 | z10 |
| --- | --- | --- | --- | --- |
| Classe, PNG amb paleta de 4 bits (mitjana, mín. a màx.) | 37,0 KB (19 a 50) | 48,5 KB (39 a 56) | 57,6 KB (54 a 60) | 63,2 KB |
| Classe, PNG amb paleta de 8 bits | 39,6 KB | 52,1 KB | 62,2 KB | 68,5 KB |
| Classe, WebP sense pèrdua (comprovat: 0 píxels diferents) | 40,9 KB | 54,5 KB | 65,2 KB | 71,3 KB |
| Graus, PNG gris de 8 bits (graus x 2, 0,5 graus de pas) | 152 KB (129 a 173) | | | |
| Graus, WebP sense pèrdua | 203 KB | | | |
| Referència: tessel·la DEM Terrarium | 153 KB | | | |

El PNG de paleta és el més petit, amb el `deflate` del navegador sense optimitzar (un optimitzador
dedicat podria guanyar una mica, no mesurat). Cap tessel·la del bloc és buida. Els graus en 8 bits
no estalvien res respecte del DEM: el pendent és tan soroll com l'altitud.

**Temps de construcció per tessel·la z13, un fil d'escriptori:** descodificació 8,7 ms (96
descodificacions per 64 tessel·les), Horn i classificació 18,3 ms, piràmide de màxims 0,6 ms,
codificació PNG de 4 bits 11,8 ms (més uns 4 ms dels nivells superiors): uns 44 ms.

**Mida total (extrapolada d'un sol bloc d'Aneto, ordre de magnitud).** Per àrea d'una tessel·la z13 la piràmide fa 53,7 KB (37,0 +
48,5/4 + 57,6/16 + 63,2/64). Una caixa gran, no una màscara de muntanya (inclou conques i plana,
que comprimeixen molt més):

| Àrea | Caixa | Tessel·les z13 | Mida (classes) | Construcció, un fil | Baixada de DEM (230 KB per tessel·la amb vora) |
| --- | --- | --- | --- | --- | --- |
| Pirineus | 42,2 a 43,1 N, -2,0 a 3,4 E | 3.472 | uns 190 MB | uns 2,5 min | uns 0,8 GB |
| Alps | 43,8 a 48,0 N, 5,5 a 15,5 E | 31.692 | uns 1,7 GB | uns 23 min | uns 7,3 GB |

Les tessel·les de graus a z13 sumarien 0,5 GB (Pirineus) i 4,8 GB (Alps).

**Cost al client per tessel·la de pendent, al costat de l'opció A.**

| | A, z12 | A, z11 | A, z10 | B, qualsevol zoom |
| --- | --- | --- | --- | --- |
| Peticions | 14 (12 sense l'arxiu) | 34 | 98 | 1 (+3 la primera vegada, com la primera lectura d'A) |
| Bytes | 2,1 MB | 5,2 MB | 15 MB | 37 KB (z13) a 63 KB (z10) |
| Baixada 4G emulat | 2,6 s | 5,3 s | 14,1 s | uns 0,2 s (170 ms de latència més 0,05 s de bytes, calculat) |
| CPU, escriptori | 0,18 s | 0,58 s | 1,7 s | 2 ms (WebP) a 3 ms (PNG de paleta) de descodificació |
| CPU, mòbil 4x | 0,54 s | 1,8 s | 6,4 s | 3 ms (WebP) a 4,6 ms (PNG de paleta) |
| Pantalla de mòbil (6 tessel·les) | 7 a 12 MB | 22 a 31 MB | 74 a 92 MB | 0,29 a 0,38 MB |

La descodificació de B és la d'una tessel·la ràster normal (`createImageBitmap`), sense worker
propi. Les xifres de descodificació de B són orientatives: es van mesurar només a z12, sobre un PNG
RGBA i un WebP del codificador del navegador (no sobre el PNG de paleta de `writePng`), i
`createImageBitmap` descodifica fora del fil estrangulat, així que el 4x del mòbil no hi arriba del
tot (a A el mateix pas passa d'1,8x, no de 4x). Amb B, MapLibre pot carregar les tessel·les directament amb `pmtiles://` si es guarden amb
els colors ja posats; Zmin deixa de dependre del cost de baixada i es podria baixar més (la
fidelitat a z10 és la del màxim, que sobrepinta, segons el model de `research-hires.md` secció 4 i no una mesura d'aquí, 1,7 a 3,6 vegades l'àrea 45+). La primera lectura
de l'arxiu R2 no s'ha mesurat (no existeix); s'espera el mateix ordre que el regional (3
peticions i uns 26 KB).

**Què implica B:**

- **Lectura puntual.** Mostra graus, i les tessel·les de graus de 8 bits pesen com el DEM (152
  KB), de manera que no estalvien res. B conservaria la lectura de 5 tessel·les DEM a z13 (T012) per a
  la lectura puntual, o mostraria només la classe. Les dues fonts podrien no coincidir als límits
  de classe si es canvia de dada.
- **Actualitzacions de Mapterhorn.** El client A veu les dades noves sense fer res. B congela el
  pendent a la data de construcció: cal vigilar `attribution.json` i els arxius regionals, i
  reconstruir. No s'ha mesurat quant sovint canvia Mapterhorn. També cal replicar les regles de
  Mapterhorn (arxiu regional o planeta amb sobreescala) a la construcció.
- **Atribució i llicència.** Les tessel·les són dades derivades de fonts nacionals sota llicències
  diferents (CC BY 4.0 i d'altres, `attribution.json`); cada tessel·la ha de dur l'atribució de la
  seva font i la llicència s'ha de revisar per font abans de publicar. No s'ha revisat cap llicència
  aquí.
- **Cost d'allotjament.** Uns 2 GB a R2 són menys de 0,04 USD al mes i la sortida és gratuïta (mateix
  ordre que el pla B de Catalunya, T020). Els 8 GB de baixada de DEM per construir els Alps s'han de
  fer amb els arxius regionals sencers, no tessel·la a tessel·la, pel principi VI.
- **Constitució.** VI: passem de "cost de servidor zero" a un allotjament propi petit i un
  proveïdor més (R2). VII: un pipeline de construcció per mantenir, com ja diu el pla per a T020.
  V: millora, el client deixa de fer feina pesada. I: la llegenda i el màxim de classe no canvien.
  Qualsevol canvi de llindar o de colors vol reconstruir.

## Límits

- Dos llocs d'alta muntanya (Aneto i Mont Blanc), una execució d'escriptori cada un; el mòbil emulat només a Aneto; la CPU varia fins a un 8 % entre llocs i la baixada fins a 2 vegades.
- Mòbil emulat: la CPU i la xarxa estrangulades només al fil principal. Cap dispositiu real.
- Totals de pantalla calculats a partir d'una tessel·la, no mesurats; inclinació no mesurada.
- Baixada de z10 amb Fast 3G i primera lectura estrangulada: calculades, no mesurades.
- Mapterhorn no té garantia de servei; la baixada depenia de l'endpoint gratuït i de la xarxa del
  dia.

# T025: construcció dels Pirineus i dels Alps

`pnpm slope:build --region pyrenees` i `--region alps`, 2026-12-18, al portàtil de l'Alex, node v24.14.0 (el valor de `.nvmrc` és 22; el manifest en desa la versió), carpeta de dades `C:/Users/aljua/ubac-data/slope`. Cap error ni reintent: 0 reintents en totes les execucions, concurrència 6.

## Com llegeix el DEM

Només les tessel·les z13 de cada bloc z8 i les seves veïnes de costat, amb peticions de rang a través de `pmtiles`, sense baixar mai un arxiu sencer (`6-32-23.pmtiles` fa 313,8 GB). Les tessel·les llegides es queden a `cache/` fins que canvia l'ETag de l'arxiu. Les regions són caixes, sense filtre de relleu: una caixa és honesta i acotada (uns 3.500 i 31.700 z13), un filtre demanaria un llindar d'elevació o de relleu que és una decisió de producte, i les tessel·les de terra plana s'emmagatzemen una sola vegada. Un arxiu z6 pot servir dues regions (`6-32-23` té els Pirineus de l'est i la vora de ponent dels Alps), de manera que es construeix amb les caixes de totes dues. Ho vam veure en llançar els Alps, que van sobreescriure l'arxiu dels Pirineus amb la vora; s'ha corregit i les xifres de sota són d'abans de la correcció només on es diu.

## Pirineus

| Arxiu | Mida | Tessel·les (z13) | Peticions | Baixada | Temps |
| --- | --- | --- | --- | --- | --- |
| `slope-6-31-23.pmtiles` | 31,5 MB | 1.772 (1.288) | 1.445 | 181,7 MB | 111 s |
| `slope-6-32-23.pmtiles` | 65,2 MB | 3.000 (2.184) | 2.285 | 278,7 MB | 193 s |
| Total | 96,7 MB | 4.772 (3.472) | 3.730 | 460,5 MB | 304 s |

Aquesta és la primera execució, en fred, abans de la correcció de l'arxiu compartit. Amb el codi final, reconstruït des de la memòria cau, `6-31-23` fa 31,5 MB en 76 s i `6-32-23` fa 68,5 MB (3.190 tessel·les, 2.310 z13, perquè hi ha la vora dels Alps) en 143 s, amb 9 peticions i 0,2 MB: el temps és de CPU. Les 3.472 tessel·les z13 coincideixen amb les 3.470 de T014. Estimació de T014: uns 190 MB i uns 0,8 GB de baixada. Mesura: uns 100 MB i 0,46 GB.

Segona execució: tot s'omet ("unchanged"), 5 peticions (un HEAD per font), 1,5 s, l'arxiu `6-32-23` té el mateix SHA-256.

## Alps

Els sis arxius z6 dels Alps es van construir tots, en una sola execució de 43 minuts (menys dels 90 de límit), amb el codi final.

| Arxiu | Mida | Tessel·les (z13) | Peticions | Baixada | Temps |
| --- | --- | --- | --- | --- | --- |
| `slope-6-32-22.pmtiles` | 2,2 MB | 438 (291) | 4 | 0,1 MB | 15 s |

Nota: la fila de `6-32-22` (4 peticions, 0,1 MB) i els totals d'aquesta taula, presentats com una sola execució, venen d'una memòria cau en part escalfada per l'execució anterior dels Alps, que vaig interrompre en veure que sobreescrivia `6-32-23`. Les xifres de baixada d'aquesta taula són per tant un mínim, no una baixada en fred.

| Arxiu | Mida | Tessel·les (z13) | Peticions | Baixada | Temps |
| --- | --- | --- | --- | --- | --- |
| `slope-6-32-23.pmtiles` | 68,5 MB | ja construït amb els Pirineus | | | |
| `slope-6-33-22.pmtiles` | 328,1 MB | 16.632 (12.416) | 12.585 | 1.425,6 MB | 985 s |
| `slope-6-33-23.pmtiles` | 110,7 MB | 7.200 (5.376) | 5.297 | 491,8 MB | 390 s |
| `slope-6-34-22.pmtiles` | 251,5 MB | 12.669 (9.409) | 9.288 | 1.033,2 MB | 816 s |
| `slope-6-34-23.pmtiles` | 10,7 MB | 5.485 (4.074) | 2.961 | 93,2 MB | 350 s |
| Total Alps | 771,7 MB amb `6-32-23` | | 30.140 | 3.043,8 MB | uns 2.556 s |

Estimació de T014: uns 1,7 GB i uns 7,3 GB de baixada. Mesura: 0,77 GB i 3,0 GB. El cap de `6-33-22` és de 328 MB, per sota dels 0,7 GB de tessel·les que preveia la nota de la revisió de #68. La memòria cau de disc de les dues regions fa 3,55 GB; l'ús màxim de disc és ben per sota dels 50 GB. Una segona execució dels Alps omet les sis regions amb 25 peticions i 0 MB.

## Proporció de classes (píxels z13)

| Arxiu | < 30° | 30° | 35° | 40° | 45° o més |
| --- | --- | --- | --- | --- | --- |
| `6-31-23` | 81,59 % | 8,96 % | 5,08 % | 2,07 % | 2,29 % |
| `6-32-23` | 75,64 % | 11,06 % | 6,97 % | 3,11 % | 3,22 % |
| `6-32-22` | 95,57 % | 2,18 % | 1,25 % | 0,44 % | 0,55 % |
| `6-33-22` | 75,72 % | 8,17 % | 6,82 % | 3,89 % | 5,39 % |
| `6-33-23` | 81,63 % | 7,76 % | 5,54 % | 2,52 % | 2,55 % |
| `6-34-22` | 76,18 % | 9,10 % | 6,87 % | 3,48 % | 4,37 % |
| `6-34-23` | 98,02 % | 1,13 % | 0,55 % | 0,20 % | 0,09 % |

## Tessel·les sense z13 regional i vores

`overscaledTiles` al manifest compta les tessel·les z13 que l'arxiu regional no té i que `dem-source` omple amb el planeta z12 sobreescalat: 0 a `6-31-23`, 124 a `6-32-23`, 180 a `6-33-23`, 666 a `6-34-22` i 2.402 a `6-34-23`. A `6-32-23` les 107 tessel·les absents dins la caixa són a la mar (golf de Roses i golf del Lleó, 42,5 a 43,0 N, 3,0 a 3,5 E); a la resta no s'ha mirat on són, però `6-34-23` és sobretot l'Adriàtic. El pendent d'aquestes tessel·les és el del planeta (més gruixut) i la llegenda ho ha de poder dir (T016 i T017). `edgeRepeats` és 0 a totes: cap veïna de costat falta de veritat.

## Punts coneguts (`pnpm --filter @ubac/slope-build exec vitest run --config vitest.validation.config.ts spot-check`)

Les expectatives es van escriure abans de mirar la sortida. Finestra al voltant del punt, a les tessel·les z13 dels arxius construïts:

| Punt | Classe al centre | Classe màxima | Píxels per classe (0/1/2/3/4) |
| --- | --- | --- | --- |
| Aneto, 42,6325 N 0,6564 E, ±15 px | 0 | 4 | 204/47/61/96/553 |
| Pic du Midi d'Ossau, 42,8506 N -0,4383 E, ±15 px | 0 | 4 | 543/172/74/47/125 |
| Cerdanya, Puigcerdà, 42,4325 N 1,9285 E, ±30 px | 0 | 2 | 3.673/36/12/0/0 |
| Val d'Aran, Vielha, 42,7020 N 0,7960 E, ±10 px | 0 | 0 | 441/0/0/0/0 |

La primera versió demanava zero píxels dretes a la finestra de Puigcerdà; hi surten 48 píxels de 3.721 (1,3 %), de la vora d'una terrassa del Segre. El criteri és ara: centre classe 0 i com a mínim el 95 % de la finestra a classe 0. El centre de l'Aneto és a classe 0 perquè és el cim, pla; al voltant el 61 % dels píxels és de 45° o més.

## Límits

No s'ha comparat byte a byte dues construccions completes amb el mateix codi (només la segona execució d'una regió omesa, que no reescriu res). Els temps són de CPU en gran part (la reconstrucció des de la memòria cau triga 219 s contra 304 s en fred als Pirineus). El `.nvmrc` fixa node 22 i la construcció s'ha fet amb 24.14 al portàtil.
# T025: segona construcció, amb les caixes ajustades a la graella z8

Decisió de l'Alex després de la revisió de #70: cada caixa s'eixampla cap enfora fins a la graella z8 (`snapToZp`), de manera que una tessel·la z8 es construeix sencera o gens. Abans, els pares z8 a z12 que travessaven la vora de la caixa tenien fills fora de l'àrea construïda i `reduceTile` els omplia amb classe 0, de manera que terreny real fora de la caixa es pintava com "menys de 30°". Ara cap pare té un fill fora de l'àrea construïda (un test ho comprova per a cada tessel·la z8 dels dos conjunts: tenen les 1.024 z13 o cap). Les xifres de dalt (primera construcció) queden com a registre de la caixa sense ajustar.

Caixes ajustades: 10.240 tessel·les z13 als Pirineus i 55.296 als Alps (abans uns 3.470 i 31.700). Execució del 2026-12-18, node v24.14.0, concurrència 6, 0 reintents, cap refús de l'endpoint. Codi amb el bloqueig `build.lock`, la fallada si l'arxiu construït fa 404, i temps màxim de 60 s per petició.

| Arxiu | Mida | Tessel·les (z13) | Peticions | Baixada nova | Temps |
| --- | --- | --- | --- | --- | --- |
| `slope-6-31-23.pmtiles` | 52,7 MB | 5.460 (4.096) | 2.699 | 222,5 MB | 347 s |
| `slope-6-32-23.pmtiles` | 112,1 MB | 10.920 (8.192) | 5.571 | 483,0 MB | 453 s |
| Total Pirineus | 164,8 MB | | 8.272 | 705,4 MB | 800 s |
| `slope-6-32-22.pmtiles` | 10,7 MB | 5.460 (4.096) | 3.879 | 301,0 MB | 197 s |
| `slope-6-33-22.pmtiles` | 343,2 MB | 21.840 (16.384) | 3.982 | 326,2 MB | 744 s |
| `slope-6-33-23.pmtiles` | 119,0 MB | 10.920 (8.192) | 2.201 | 103,3 MB | 353 s |
| `slope-6-34-22.pmtiles` | 278,5 MB | 21.840 (16.384) | 6.598 | 551,0 MB | 822 s |
| `slope-6-34-23.pmtiles` | 28,3 MB | 10.920 (8.192) | 2.939 | 196,8 MB | 374 s |
| Total Alps (amb `6-32-23`, ja construït) | 892,0 MB | | 19.609 | 1.478,3 MB | 2.490 s |

"Baixada nova" és el que va baixar aquesta execució: la memòria cau de disc ja tenia les tessel·les de la primera construcció, de manera que no és una baixada en fred. La memòria cau total és de 5,5 GB (límit de 50 GB, lluny). El temps és en part CPU: la construcció d'una regió amb la memòria cau plena va fer 76 s i 143 s als Pirineus de la primera construcció.

| Arxiu | < 30° | 30° | 35° | 40° | 45° o més | Tessel·les del planeta sobreescalat |
| --- | --- | --- | --- | --- | --- | --- |
| `6-31-23` | 91,43 % | 4,52 % | 2,31 % | 0,87 % | 0,87 % | 528 |
| `6-32-23` | 90,22 % | 4,84 % | 2,70 % | 1,12 % | 1,12 % | 1.020 |
| `6-32-22` | 98,99 % | 0,59 % | 0,25 % | 0,08 % | 0,08 % | 0 |
| `6-33-22` | 81,20 % | 6,49 % | 5,25 % | 2,96 % | 4,10 % | 0 |
| `6-33-23` | 87,48 % | 5,38 % | 3,73 % | 1,69 % | 1,71 % | 1.536 |
| `6-34-22` | 85,46 % | 5,76 % | 4,17 % | 2,06 % | 2,54 % | 1.708 |
| `6-34-23` | 97,53 % | 1,48 % | 0,67 % | 0,22 % | 0,10 % | 5.140 |

Les proporcions són més baixes que abans perquè les z8 senceres inclouen més terra plana i mar. `edgeRepeats` és 0 a totes. Segona execució de les dues regions: tot omès (8 peticions els Pirineus, 30 els Alps).

## Punts coneguts

| Punt | Centre | Classe màxima | Píxels per classe (0/1/2/3/4) |
| --- | --- | --- | --- |
| Aneto, ±15 px | 0 | 4 | 204/47/61/96/553 |
| Pic du Midi d'Ossau, ±15 px | 0 | 4 | 543/172/74/47/125 |
| Montsec, Congost de Mont-rebei (42,05 N 0,75 E), ±40 px | 0 | 4 | 5.773/521/195/32/40 |
| Cerdanya, Puigcerdà, ±30 px | 0 | 2 | 3.673/36/12/0/0 |
| Val d'Aran, Vielha, ±10 px | 0 | 0 | 441/0/0/0/0 |

El punt del Montsec és al sud de l'antiga vora de la caixa (42,2 N) i només es construeix des de l'ajust a z8: té tessel·les de classe, amb 72 píxels de 40° o més entre els 6.561 de la finestra, i no és transparent. Els altres punts no canvien.

# T026: zoom mínima de la capa (Zmin) i zoom base de la piràmide (Zp)

Executat el 2026-12-18 amb `pnpm --filter @ubac/web validate:zmin-pyramid` sobre els arxius construïts a `C:/Users/aljua/ubac-data/slope` (segona construcció de T025, caixes ajustades a z8), sense reconstruir res. Codi: `apps/web/validation/zmin-pyramid.validation.ts` i `packages/slope-build/src/overpaint.ts` (amb tests unitaris).

## Decisió de l'Alex, 2026-12-18

**Zmin = 10 i Zp = 8**, la recomanació d'aquesta mesura, confirmada per l'Alex el 2026-12-18. Constants a `packages/map-engine/src/slope/zooms.ts` (`SLOPE_MIN_ZOOM`, `SLOPE_PYRAMID_ZOOM`), on les llegiran T029 (la capa i la font) i T017 (la llegenda). No s'ha tocat cap arxiu ni `PYRAMID_ZOOM`.

- **Zmin = 10.** És el nivell més baix on l'àrea de 45° o més pintada queda per sota de 4 vegades la real en els quatre blocs d'alta muntanya (2,7 a 3,8 vegades) i en el conjunt dels set arxius (3,1). A z9 ja és de 4,0 a 6,3 vegades als blocs i a z8 de 5,5 a 10,2: el llindar de 4 vegades de la decisió 11 no es compleix a z8, i la regla "Zmin = 8 si z8 queda per sota de 4" no s'aplica. Excepció: als arxius sencers amb molta terra plana, on el 45+ és escàs i escampat, z10 passa de 4 vegades en quatre dels set. Els dos arxius sencers dels Pirineus queden a 4,3 i 4,4 (`6-31-23` 4,41, `6-32-23` 4,26), i els dos de la vora dels Alps a 4,7 i 5,5 (`6-34-23` 4,70, `6-32-22` 5,46). Zmin = 11 queda per sota de 3 vegades a tot arreu (1,9 a 2,8) i és l'alternativa si l'Alex prefereix la fidelitat a veure el massís sencer. La sobrepintada va en la direcció conservadora (mai amaga una cara dreta), i la llegenda ja diu que el terreny dret es pot veure més gran.
- **Zp = 8.** z8 i z9 junts fan 9,3 MB dels 900,7 MB dels set arxius (1,0 %; de 0,85 a 2,8 % per arxiu, més on hi ha més terra plana, que comprimeix millor a z13). Deixen baixar Zmin a 9 o 8 més endavant sense reconstruir (Zmin és una constant del client). Baixar a z7 o z6 no val la pena: no es mostrarien (Zmin 10) i pintarien de 7 a 21 vegades l'àrea 45+. Pujar Zp a 10 estalviaria aquests 9,3 MB i obligaria a reconstruir els arxius (uns 55 min, el que va trigar la segona construcció de T025 amb la memòria cau de disc plena), la fixture (`pnpm slope:fixture`) i el test que en fixa les zooms. Possible avantatge no mesurat: en una vista 3D inclinada MapLibre demana tessel·les de zoom més baixa per al terreny llunyà, fins a la `minzoom` de la font.

Què veuria l'usuari, amb el `minZoom` 5 del mapa: de z5 a z9,99 la capa no es pinta i la llegenda diu "Zoom in to see slope". A z10 (un píxel de tessel·la fa uns 55 m a 45° N) cada píxel mostra la classe més dreta dels uns 64 píxels z13 que conté, i el 45+ ocupa unes 3 vegades la seva àrea real. A z11 unes 2 vegades, a z12 unes 1,4, i de z13 en amunt l'àrea és la real. MapLibre arrodoneix la zoom per triar la tessel·la ràster, així que de z10 a z10,5 es veu el nivell z10.

## Mètode

Sobrepintada d'una classe a un nivell: l'àrea pintada d'aquella classe o més dreta (30+, 35+, 40+, 45+) sobre la mateixa àrea a z13. Un píxel de z13 − k cobreix 4^k píxels z13, i com que el bloc és el mateix a tots els nivells la ràtio és exacta, sense correcció de Mercator. Es compta "o més dreta" perquè una classe exacta pot perdre àrea en pujar, tapada per una de més dreta; el que importa és quanta àrea es veu almenys així de dreta. Cada bloc és una tessel·la z8 sencera (1.024 tessel·les z13, totes construïdes). z7 i z6 no són als arxius: es calculen aquí a partir del bloc z8 amb el `reduceTile` de la construcció, comptant només la seva petjada.

## Per bloc z8 (sobrepintada contra z13; * = calculat, no és a l'arxiu)

| Bloc | Àrea 30+ / 35+ / 40+ / 45+ a z13 |
| --- | --- |
| Aneto, 8/128/94 (`6-32-23`) | 33,2 / 19,1 / 9,6 / 5,1 % |
| Pic du Midi d'Ossau, 8/127/94 (`6-31-23`) | 20,3 / 10,7 / 5,1 / 2,7 % |
| Mont Blanc, 8/132/91 (`6-33-22`) | 33,4 / 21,6 / 12,1 / 7,0 % |
| Matterhorn, 8/133/91 (`6-33-22`) | 36,8 / 25,4 / 15,0 / 8,9 % |

Sobrepintada de 45+:

| Zoom | Aneto | Ossau | Mont Blanc | Matterhorn |
| --- | --- | --- | --- | --- |
| z12 | 1,45 | 1,45 | 1,36 | 1,33 |
| z11 | 2,27 | 2,28 | 1,98 | 1,89 |
| z10 | 3,67 | 3,77 | 2,98 | 2,74 |
| z9 | 5,97 | 6,31 | 4,57 | 3,97 |
| z8 | 9,35 | 10,22 | 6,85 | 5,50 |
| z7* | 13,42 | 15,38 | 9,51 | 6,95 |
| z6* | 17,06 | 21,21 | 11,83 | 7,96 |

Per classe, Aneto i Mont Blanc (30+ / 35+ / 40+ / 45+):

| Zoom | Aneto | Mont Blanc |
| --- | --- | --- |
| z12 | 1,17 / 1,26 / 1,36 / 1,45 | 1,15 / 1,21 / 1,29 / 1,36 |
| z11 | 1,44 / 1,67 / 1,98 / 2,27 | 1,39 / 1,55 / 1,77 / 1,98 |
| z10 | 1,79 / 2,28 / 2,98 / 3,67 | 1,70 / 2,04 / 2,52 / 2,98 |
| z9 | 2,21 / 3,08 / 4,47 / 5,97 | 2,05 / 2,66 / 3,62 / 4,57 |
| z8 | 2,60 / 3,98 / 6,40 / 9,35 | 2,38 / 3,33 / 5,00 / 6,85 |

Ossau: z10 2,02 / 2,55 / 3,27 / 3,77, z8 3,32 / 4,94 / 7,68 / 10,22. Matterhorn: z10 1,51 / 1,79 / 2,24 / 2,74, z8 1,93 / 2,61 / 3,87 / 5,50. La sobrepintada creix com més rara i estreta és la classe: on el 45+ és escàs (Ossau, 2,7 %) es veu més gran que on és abundant (Matterhorn, 8,9 %). El model de `research-hires.md` (1,7 a z12, 3,1 a 3,6 a z10) quadra amb la mesura a z10 i és una mica alt a z12 (1,33 a 1,45).

Mida per nivell dins el bloc (KB, suma de les tessel·les):

| Bloc | z13 | z12 | z11 | z10 | z9 | z8 | z8 + z9 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Aneto | 25.841 | 8.982 | 2.902 | 888 | 246 | 59 | 0,78 % |
| Ossau | 16.958 | 6.093 | 2.058 | 667 | 201 | 55 | 0,98 % |
| Mont Blanc | 25.633 | 8.780 | 2.788 | 837 | 231 | 57 | 0,75 % |
| Matterhorn | 25.070 | 8.340 | 2.514 | 711 | 182 | 40 | 0,60 % |

## Per arxiu sencer (tots els blocs z8 construïts)

Mida per nivell (MB, suma lògica; les tessel·les idèntiques es desen una vegada, per això la suma supera el fitxer):

| Arxiu | Fitxer | z13 | z12 | z11 | z10 | z9 | z8 | z8 + z9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `6-31-23` | 50,3 | 32,1 | 12,0 | 4,3 | 1,5 | 0,5 | 0,2 | 1,28 % |
| `6-32-23` | 106,9 | 69,0 | 25,3 | 8,8 | 3,0 | 1,0 | 0,3 | 1,20 % |
| `6-32-22` | 10,2 | 6,1 | 2,5 | 1,1 | 0,5 | 0,2 | 0,1 | 2,82 % |
| `6-33-22` | 327,3 | 218,3 | 75,1 | 24,0 | 7,4 | 2,2 | 0,6 | 0,85 % |
| `6-33-23` | 113,5 | 74,3 | 26,8 | 9,1 | 3,0 | 0,9 | 0,3 | 1,04 % |
| `6-34-22` | 265,6 | 175,0 | 61,7 | 20,4 | 6,6 | 2,0 | 0,6 | 0,98 % |
| `6-34-23` | 26,9 | 17,2 | 6,9 | 2,7 | 1,0 | 0,4 | 0,1 | 1,91 % |
| Total | 900,7 | 592,0 | 210,3 | 70,4 | 22,9 | 7,2 | 2,1 | 1,04 % |

z7 i z6 afegirien 5 tessel·les per arxiu, unes 0,3 MB: la mida no decideix Zp, la decideix la fidelitat.

Sobrepintada de 45+ per arxiu (la validació imprimeix també 30+, 35+ i 40+):

| Arxiu | z12 | z11 | z10 | z9 | z8 |
| --- | --- | --- | --- | --- | --- |
| `6-31-23` | 1,50 | 2,50 | 4,41 | 7,99 | 14,28 |
| `6-32-23` | 1,50 | 2,47 | 4,26 | 7,50 | 13,02 |
| `6-32-22` | 1,58 | 2,81 | 5,46 | 11,41 | 25,13 |
| `6-33-22` | 1,35 | 1,95 | 2,90 | 4,35 | 6,40 |
| `6-33-23` | 1,39 | 2,10 | 3,34 | 5,49 | 9,07 |
| `6-34-22` | 1,35 | 1,97 | 2,99 | 4,66 | 7,23 |
| `6-34-23` | 1,43 | 2,42 | 4,70 | 10,05 | 22,15 |
| Tots junts | 1,37 | 2,03 | 3,12 | 4,92 | 7,72 |

Tots junts, per classe (30+ / 35+ / 40+ / 45+): z12 1,17 / 1,23 / 1,30 / 1,37; z11 1,44 / 1,60 / 1,83 / 2,03; z10 1,83 / 2,17 / 2,67 / 3,12; z9 2,36 / 3,00 / 3,98 / 4,92; z8 3,02 / 4,06 / 5,85 / 7,72.

## Límits

- Sobrepintada d'àrea, no d'aspecte: no diu on es pinta de més (vores de cares, cingles aïllats). No s'ha mirat a la pantalla.
- Els arxius sencers inclouen planes i mar, on un píxel dret aïllat es fa gran; per això hi pinta més que als blocs de muntanya.
- Les tessel·les sobreescalades del planeta (T025) entren al compte com les altres.
- Que una vista inclinada demani nivells per sota de la zoom del mapa no s'ha comprovat aquí.

# T019: cost final de la capa precalculada (SC-001, SC-006) i bundle abans i després de T033

Executat el 2026-12-19. La part de `perf.spec.ts` (palet i descodificació, escriptori i mòbil) es
repeteix amb `pnpm --filter @ubac/web e2e perf`. Les xifres per pantalla són d'un script puntual
(no es guarda) que obre l'app amb l'arxiu real de `~/ubac-data/slope` servit per
`vite preview` (`UBAC_SLOPE_DIR`) i llegeix `performance.getEntriesByType('resource')` de la
pàgina. Les dades reals són les dues regions de T025 (Pirineus `6-32-23` i Alps `6-33-22`).

## Resultat

- **Petició i mida per tessel·la.** Una tessel·la de classe és una petició de rang. La
  tessel·la z13 de l'Aneto de l'arxiu de prova fa 37.263 bytes. Cada arxiu regional costa a més la
  capçalera i els directoris, una vegada per arxiu i sessió.
- **Palet al fil principal (límit de 4 ms, constitució V).** `recolourClassTile` fa de mediana
  0,1 ms per tessel·la a l'escriptori i 0,1 a 0,5 ms amb la CPU 4x més lenta (`ubac:slope-palette`,
  rellegint les mateixes tessel·les 10 vegades). El pic més alt va ser de 0,8 ms a l'escriptori i
  de 7,7 ms en una execució de mòbil emulat amb la CPU 4x, una sola tessel·la entre 22 en fred; la
  mediana no passa de 0,5 ms. Compleix.
- **Descodificació d'imatge** (`createImageBitmap` sobre els bytes de la tessel·la, com T014; la
  pujada a GPU queda fora, perquè el Chromium sense capçalera d'aquí va amb SwiftShader i no diria
  res d'un mòbil): mediana 2,0 a 2,3 ms a l'escriptori i 3,3 a 7,4 ms amb la CPU 4x. Els màxims
  són soroll de l'execució (7 a 10 ms a l'escriptori; fins a 425 ms una vegada al mòbil emulat).
  T014 donava 2 a 5 ms. El temps és el de l'espera, i el navegador descodifica fora del fil
  principal.

## Per pantalla (arxiu real, 1440x900 i Pixel 7 amb la CPU 4x, mapa tal com carrega després de la càrrega)

| Vista | Pantalla | Peticions de pendent | Bytes de pendent | Tessel·les amb dades | Palet: mediana, màxim |
| --- | --- | --- | --- | --- | --- |
| Aneto z13 | escriptori | 14 | 496 KB | 12 | 0,1 ms, 0,4 ms |
| Aneto z10 | escriptori | 14 | 738 KB | 12 | 0,1 ms, 0,4 ms |
| Aneto z13, inclinació 60 | escriptori | 27 | 1.125 KB | 25 | 0,1 ms, 0,5 ms |
| Mont Blanc z13 | escriptori | 24 | 785 KB | 21 | 0,1 ms, 0,4 ms |
| Mont Blanc z10 | escriptori | 12 | 595 KB | 10 | 0,1 ms, 0,5 ms |
| Mont Blanc z13, inclinació 60 | escriptori | 31 | 1.194 KB | 28 | 0,1 ms, 0,8 ms |
| Aneto z13 | mòbil | 8 | 255 KB | 6 | 0,3 ms, 1,4 ms |
| Aneto z10 | mòbil | 8 | 384 KB | 6 | 0,5 ms, 1,8 ms |
| Aneto z13, inclinació 60 | mòbil | 15 | 621 KB | 13 | 0,3 ms, 2,0 ms |
| Mont Blanc z13 | mòbil | 10 | 312 KB | 8 | 0,4 ms, 0,7 ms |
| Mont Blanc z10 | mòbil | 4 | 146 KB | 2 | 2,8 ms, 2,8 ms |
| Mont Blanc z13, inclinació 60 | mòbil | 16 | 584 KB | 13 | 0,6 ms, 0,9 ms |

Les peticions de pendent són les tessel·les amb dades més 2 a 3 de capçalera i directori. SC-006
demanava 0,3 a 0,4 MB per una pantalla de mòbil de 6 tessel·les: surten de 0,25 a 0,38 MB amb el
mapa pla (la cel·la de Mont Blanc z10 mòbil només té 2 tessel·les amb dades en el moment de
mesurar i és una mesura incompleta). Amb inclinació de 60 graus es carreguen el doble de
tessel·les (0,6 MB al mòbil, 1,1 a 1,2 MB a l'escriptori). Contra l'opció A (T014: de 14 a 98
peticions i de 2 a 15 MB per tessel·la, 12 a 23 MB per pantalla d'escriptori a z12), una pantalla
costa de 14 a 31 peticions i 0,5 a 1,2 MB. Aquestes xifres inclouen només `/slope-data/`; el
mapa base, el DEM del terreny i les tipografies hi són a part (41 a 81 peticions i 1,1 a 1,8 MB en
total a l'escriptori, 22 a 52 i 0,7 a 1,2 MB al mòbil, també amb xarxa real).

## Bundle abans i després de T033

| | JS gzip (`pnpm perf:budget`) | JS cru (`index-*.js`) | CSS gzip |
| --- | --- | --- | --- |
| Abans (`main` amb T029 a T032) | 370,4 KB | 1.347.445 bytes | 12,6 KB |
| Després (aquesta PR) | 370,6 KB | 1.348.190 bytes | 12,6 KB |

**El bundle no baixa.** T029 va deixar de registrar el protocol de càlcul i el bundler ja
n'havia tret el protocol, el pool i el worker (no hi havia cap xunk de worker de pendent). T033
treu codi mort del repositori, no bytes de l'app. Els 0,2 KB que hi ha de més són `hasClassTile`
(#108) i la mesura del palet. Cap pressupost canvia (420 KB de JS i 30 KB de CSS, gzip).

## Límits

- Mesures a un portàtil de Windows amb Chromium sense capçalera i SwiftShader; el mòbil és
  emulació de CPU 4x i de la mida de pantalla, no un telèfon. La xarxa és la d'aquí (arxius
  servits en local), de manera que no hi ha temps de baixada; hi ha peticions i bytes.
- La pujada a GPU no s'ha mesurat (vegeu dalt).
- Una execució per cel·la. Els pics del palet i de la descodificació varien d'una execució a una
  altra.
- Els scripts de validació antics `slope-icgc` i `ubac.ts` han passat de `browserDemDeps` a un
  `archiveDeps` local, i `real-tile.validation.ts` ja no compara amb `slopeTilePng`; el
  document T010 descriu l'execució d'abans.


---

# T018: SC-002 amb les tessel·les de classe z13

Executat el 2026-12-19 amb `pnpm validate:slope` (cal xarxa per a l'ICGC i les tessel·les construïdes
a `UBAC_SLOPE_DIR`). L'script és `apps/web/validation/slope-icgc.validation.ts`; substitueix el de
T010, que llegia el DEM a z12 (els resultats d'aquella execució són més amunt). Els punts són els
cinc de control de T010 (`points.ts`) i 48 de nous (`class-points.ts`).

## Veredicte

**SC-002 no passa amb les tessel·les de classe z13, i T010 (#9) es queda obert.** Els cinc punts de
control hi passen (el pitjor és a 1,7 graus de la classe de la tessel·la, Pedraforca). Dels 48 punts
nous, 43 hi passen i 5 fallen, de manera que 48 de 53 punts són dins la tolerància i 5 no.

Els cinc punts que fallen:

| Punt | Referència ICGC 5 m | Classe ICGC | Classe de la tessel·la | Graus fora de la classe |
| --- | --- | --- | --- | --- |
| Besiberri Sud 42.61691, 0.84447 | 39,2 | 35-40 | 45 o més | 5,8 |
| Pedraforca 42.24123, 1.69883 | 38,0 | 35-40 | 45 o més | 7,0 |
| Tuc de Colomers 42.65693, 0.96289 | 41,3 | 40-45 | 45 o més | 3,7 |
| Montsent de Pallars 42.67568, 1.25532 | 35,0 | 30-35 | menys de 30 | 5,0 |
| Comaloforno 42.58708, 0.81479 | 27,0 | menys de 30 | 35-40 | 8,0 |

Quatre dels cinc es llegeixen més drets a la tessel·la que a la referència (el pitjor, Comaloforno,
passa de menys de 30 a 35-40). Un es llegeix més pla (Montsent de Pallars, de 30-35 a menys de 30,
amb la referència a 35,0 graus). Sobre tots els punts, la classe de la tessel·la és per sota de la de
l'ICGC en 6 i per sobre en 6: no hi ha biaix cap avall en aquesta mostra, però un punt de 53 queda
cinc graus per sota (Montsent), i és la direcció que més importa (constitució I).

## Mètode

1. **Tessel·la.** La classe és el píxel z13 sota el punt, de `slope-6-X-Y.pmtiles` (construïts el
   2026-12-18 amb `pnpm slope:build`, node v24.14.0, hash de codi `f7b84ba8...`, fonts Mapterhorn
   `6-X-Y.pmtiles` i `planet.pmtiles` amb les etags del manifest). Es llegeix amb `readClassPng`.
2. **Referència.** El mateix que a T010: pendent de Horn sobre les 3x3 cel·les de 5 m del model
   ICGC LiDAR 2021-2023 al punt (fitxer del 2026-05-04).
3. **Tolerància.** Una tessel·la dona una classe, no graus. La tolerància de 3 graus de SC-002 s'aplica
   a la classe: un punt passa quan el pendent de referència és a menys de 3 graus de l'interval de la
   classe de la tessel·la (menys de 30, 30-35, 35-40, 40-45, 45 o més; els extrems són oberts).
   Dins l'interval la distància és 0 i és una coincidència exacta. Aquesta lectura es va fixar abans
   de veure els resultats i té tests a `class-tile-tolerance.test.ts`. SC-002 demana que el criteri
   valgui per a tots els punts; un sol punt fora el fa fallar.
4. **Punts nous.** Sense mirar cap classe ni cap pendent: sis punts per massís, en un disc de 2.500 m
   al voltant de vuit massissos dels Pirineus catalans, d'un generador amb llavor (20261219). Els
   centres són els dels punts de T010 (Pica d'Estats, Besiberri Sud, Puigmal, Pedraforca, Pla de
   Beret, Tuc de Colomers, Montsent de Pallars, Comaloforno). Un candidat sense cel·la ICGC (el
   massís és a la frontera i el model s'atura a Catalunya) se salta en l'ordre de sorteig, i es
   queden els primers sis amb dada: se'n van saltar 3. Això mira on hi ha referència, mai una classe.
   A diferència de T010, els punts no són cares llises: hi ha cingleres, canals, crestes i punts
   a prop d'un llindar de classe, que és on una cel·la de 7 m i una de 5 m es poden separar.

## Resultats

Pendent ICGC en graus. "Graus fora" és la distància del pendent ICGC a l'interval de la classe de la
tessel·la.

| Grup | Punt | Lat, lon | ICGC 5 m (graus) | Classe ICGC | Classe tessel·la | Graus fora | Dins de 3 graus |
| --- | --- | --- | --- | --- | --- | --- | --- |
| control | Pla de Beret ski area (Val d’Aran) | 42.70406, 0.93361 | 17.9 | <30 | <30 | 0.0 | yes |
| control | Besiberri Sud massif (Vall de Boi) | 42.60418, 0.84707 | 32.5 | 30-35 | 30-35 | 0.0 | yes |
| control | Puigmal (Ripolles) | 42.38453, 2.11863 | 37.9 | 35-40 | 35-40 | 0.0 | yes |
| control | Pedraforca (Bergueda) | 42.24084, 1.70193 | 43.3 | 40-45 | >=45 | 1.7 | yes |
| control | Pica d’Estats (Pallars Sobira) | 42.66680, 1.39902 | 49.9 | >=45 | >=45 | 0.0 | yes |
| random | Pica d’Estats | 42.67329, 1.38143 | 18.6 | <30 | <30 | 0.0 | yes |
| random | Pica d’Estats | 42.64637, 1.38744 | 18.2 | <30 | <30 | 0.0 | yes |
| random | Pica d’Estats | 42.65660, 1.39400 | 28.4 | <30 | <30 | 0.0 | yes |
| random | Pica d’Estats | 42.65342, 1.41065 | 33.0 | 30-35 | 30-35 | 0.0 | yes |
| random | Pica d’Estats | 42.67048, 1.39166 | 31.1 | 30-35 | 30-35 | 0.0 | yes |
| random | Pica d’Estats | 42.68120, 1.38312 | 25.4 | <30 | <30 | 0.0 | yes |
| random | Besiberri Sud | 42.58865, 0.84168 | 33.6 | 30-35 | 30-35 | 0.0 | yes |
| random | Besiberri Sud | 42.59990, 0.85135 | 31.6 | 30-35 | <30 | 1.6 | yes |
| random | Besiberri Sud | 42.62392, 0.85127 | 27.8 | <30 | <30 | 0.0 | yes |
| random | Besiberri Sud | 42.60529, 0.82979 | 21.0 | <30 | <30 | 0.0 | yes |
| random | Besiberri Sud | 42.61691, 0.84447 | 39.2 | 35-40 | >=45 | 5.8 | **no** |
| random | Besiberri Sud | 42.59203, 0.82901 | 66.6 | >=45 | >=45 | 0.0 | yes |
| random | Puigmal | 42.37236, 2.14160 | 35.2 | 35-40 | 35-40 | 0.0 | yes |
| random | Puigmal | 42.36331, 2.11815 | 26.1 | <30 | <30 | 0.0 | yes |
| random | Puigmal | 42.39441, 2.12827 | 12.8 | <30 | <30 | 0.0 | yes |
| random | Puigmal | 42.38572, 2.13346 | 27.1 | <30 | <30 | 0.0 | yes |
| random | Puigmal | 42.38890, 2.14440 | 31.2 | 30-35 | 30-35 | 0.0 | yes |
| random | Puigmal | 42.38446, 2.09132 | 10.7 | <30 | <30 | 0.0 | yes |
| random | Pedraforca | 42.23668, 1.72858 | 26.1 | <30 | <30 | 0.0 | yes |
| random | Pedraforca | 42.22156, 1.68683 | 33.1 | 30-35 | 30-35 | 0.0 | yes |
| random | Pedraforca | 42.23878, 1.70103 | 43.8 | 40-45 | 40-45 | 0.0 | yes |
| random | Pedraforca | 42.22129, 1.69673 | 18.3 | <30 | <30 | 0.0 | yes |
| random | Pedraforca | 42.24123, 1.69883 | 38.0 | 35-40 | >=45 | 7.0 | **no** |
| random | Pedraforca | 42.25160, 1.70124 | 33.3 | 30-35 | 30-35 | 0.0 | yes |
| random | Pla de Beret | 42.69426, 0.92474 | 25.7 | <30 | <30 | 0.0 | yes |
| random | Pla de Beret | 42.70925, 0.95219 | 7.8 | <30 | <30 | 0.0 | yes |
| random | Pla de Beret | 42.68394, 0.93794 | 41.2 | 40-45 | 35-40 | 1.2 | yes |
| random | Pla de Beret | 42.72191, 0.91860 | 15.2 | <30 | <30 | 0.0 | yes |
| random | Pla de Beret | 42.71158, 0.96171 | 9.3 | <30 | <30 | 0.0 | yes |
| random | Pla de Beret | 42.71406, 0.91882 | 37.6 | 35-40 | 35-40 | 0.0 | yes |
| random | Tuc de Colomers | 42.66928, 0.98319 | 6.4 | <30 | <30 | 0.0 | yes |
| random | Tuc de Colomers | 42.66110, 1.01055 | 35.8 | 35-40 | 30-35 | 0.8 | yes |
| random | Tuc de Colomers | 42.65693, 0.96289 | 41.3 | 40-45 | >=45 | 3.7 | **no** |
| random | Tuc de Colomers | 42.65491, 0.97230 | 21.5 | <30 | <30 | 0.0 | yes |
| random | Tuc de Colomers | 42.66050, 0.97949 | 18.8 | <30 | <30 | 0.0 | yes |
| random | Tuc de Colomers | 42.65503, 0.96771 | 23.1 | <30 | <30 | 0.0 | yes |
| random | Montsent de Pallars | 42.66910, 1.22093 | 18.4 | <30 | <30 | 0.0 | yes |
| random | Montsent de Pallars | 42.67568, 1.25532 | 35.0 | 30-35 | <30 | 5.0 | **no** |
| random | Montsent de Pallars | 42.68560, 1.24567 | 13.6 | <30 | <30 | 0.0 | yes |
| random | Montsent de Pallars | 42.66544, 1.24639 | 39.1 | 35-40 | 40-45 | 0.9 | yes |
| random | Montsent de Pallars | 42.65957, 1.22748 | 36.6 | 35-40 | 35-40 | 0.0 | yes |
| random | Montsent de Pallars | 42.69029, 1.21726 | 27.8 | <30 | <30 | 0.0 | yes |
| random | Comaloforno | 42.54995, 0.82519 | 45.4 | >=45 | 40-45 | 0.4 | yes |
| random | Comaloforno | 42.58708, 0.81479 | 27.0 | <30 | 35-40 | 8.0 | **no** |
| random | Comaloforno | 42.58165, 0.80847 | 14.1 | <30 | <30 | 0.0 | yes |
| random | Comaloforno | 42.56489, 0.82772 | 35.6 | 35-40 | 30-35 | 0.6 | yes |
| random | Comaloforno | 42.57507, 0.81804 | 0.3 | <30 | <30 | 0.0 | yes |
| random | Comaloforno | 42.58347, 0.82554 | 21.2 | <30 | <30 | 0.0 | yes |

- Punts: 53 (5 de control, 48 aleatoris).
- Coincidència exacta de classe: 41 de 53. Dins de 3 graus de la classe de la tessel·la: 48 de 53.
- Classe de la tessel·la per sota de l'ICGC: 6. Per sobre: 6.
- Distància més gran a la classe de la tessel·la: 1,7 graus als punts de control i 8,0 graus als
  aleatoris.

## Què vol dir

Als cinc punts de control, tots de cara llisa, la tessel·la compleix. Amb punts triats sense mirar
la referència, un 9 % (5 de 53) cau a més de 3 graus de la classe, i la causa més probable és la
mateixa de T010 i T011: una cel·la de 7 m amb finestra de Horn de 21 m i una de 5 m amb finestra de
15 m no veuen la mateixa cara quan el terreny és trencat. No s'ha investigat punt per punt si és la
font (Mapterhorn serveix MDT02 o MDT05 del CNIG, no el LiDAR de l'ICGC), la data del vol o la
posició del punt dins del píxel. No s'ha tocat l'algorisme ni el criteri.

Decisió que queda per a l'Alex: el criteri literal de SC-002 és "tots els punts". Si es vol un
criteri per proporció, cal escriure'l a l'especificació abans de tornar a mirar aquests números. La
capa és una ajuda de lectura: no diu que cap pendent sigui segur ni que sigui perillós.

## Límits

- Una sola mostra de 48 punts aleatoris. La llavor la fa repetible, però una altra llavor donaria
  altres punts i un recompte de fallades una mica diferent.
- La referència és un pendent calculat per nosaltres sobre el model oficial, no un mapa publicat
  (vegeu T010).
- Només Catalunya (l'ICGC no cobreix la resta dels Pirineus ni els Alps).
- 53 punts no donen un interval de confiança per a una taxa de fallada: 5 de 53 és el que s'ha mesurat.

---

# Targeta #128: els 5 punts que fallen de T018, z14 i vores suaus

Executat el 2026-12-21 amb `pnpm --filter @ubac/web exec vitest run --config vitest.validation.config.ts misses --silent=false` (els 5 punts) i `... z14.validation --silent=false` (z13 contra z14 sobre els 53 punts i la mida de z14). Scripts: `apps/web/validation/misses.validation.ts` i `z14.validation.ts`. Cal xarxa i els arxius construïts a `UBAC_SLOPE_DIR`.

## Veredicte

**SC-002 passa amb el criteri decidit per l'Alex el 2026-12-21: 53 de 53 punts, i T010 (#9) es tanca.** La referència es calcula amb la mateixa finestra de 21 m que Ubac. Amb la referència que es feia servir fins ara (15 m, al punt), fallen els mateixos 5 punts de T018. La diferència ve de dues coses sobre terreny trencat, la finestra (15 contra 21 m) i el lloc on es llegeix (el punt contra el centre del píxel z13, que pesa més), no d'una dada, una alineació, una vora o un codi vells. **Ens quedem a z13** (z14 no arreglava els 5 punts i passava de 200 MB). Les vores suaus es descarten.

## Les cinc hipòtesis, punt per punt

| Hipòtesi | Resultat |
| --- | --- |
| Font de Mapterhorn sota el punt | Els cinc són a `es2a`: MDT02 del CNIG, 2 m, segona cobertura 2015-2021 (`access_year` 2025). Hi ha també `es5a`, `es5c` (5 m) i `glo30` (30 m), però la més fina guanya. No és un problema de font gruixuda: la dada de Mapterhorn és més fina que la de l'ICGC (5 m). |
| Alineació de la graella z13 contra l'ICGC | Cap desplaçament. Sobre una finestra de 31x31 píxels z13 al voltant del punt, el desplaçament de la superfície ICGC que minimitza l'error d'altitud és (0, 0) en quatre punts (RMS 0,5 a 1,1 m) i 3,5 m en un eix a Pedraforca (RMS 9,0 m amb i sense el desplaçament). |
| Vores de tessel·la | Cap. Distància a la vora de la tessel·la: 175, 107, 45, 25 i 13 píxels; el més proper (Besiberri Sud, 13 px) hi té veïnes llegides, i la seva classe és la que dóna el codi actual. |
| Construcció vella | Cap. Es recalcula la classe de cada píxel amb el codi actual i les mateixes dades de Mapterhorn: coincideix amb la de l'arxiu en els cinc (classes 2, 4, 4, 0 i 4). El hash de codi del manifest és antic però el codi que compta no ha canviat. |

## Què passa de debò

La referència anterior llegia l'ICGC a la cel·la de 5 m del punt, amb una finestra de 15 m. La tessel·la diu el pendent al centre del píxel z13 (7 m) que conté el punt, amb una finestra de 21 m. Amb els mateixos 53 punts, separant les dues coses (`pnpm validate:slope` imprimeix la taula):

| Referència ICGC | Fora de 3 graus | Tessel·la per sota |
| --- | --- | --- |
| 15 m, al punt (anterior) | 5 | 6 |
| 21 m, al punt | 2 | 5 |
| 15 m, al centre del píxel | 0 | 1 |
| 21 m, al centre del píxel (SC-002) | 0 | 0 |

Totes dues pesen, i la posició dins del píxel més que la finestra. A Montsent de Pallars l'ICGC llegeix 35,0 graus amb 15 m al punt, 33,3 amb 21 m al punt, 29,8 amb 15 m al centre del píxel i 26,5 amb 21 m al centre del píxel.

Els cinc punts que fallaven, amb la mateixa dada de l'ICGC:

| Punt | ICGC 5 m (referència) | ICGC a la graella z13 | Mapterhorn z13 | ICGC a la graella z14 | Mapterhorn z14 |
| --- | --- | --- | --- | --- | --- |
| Comaloforno | 27,0 | 37,4 | 35,7 | 33,3 | 33,2 |
| Pedraforca | 38,0 | 59,2 | 64,9 | 57,4 | 63,8 |
| Besiberri Sud | 39,2 | 46,8 | 48,2 | 46,1 | 51,5 |
| Montsent de Pallars | 35,0 | 26,5 | 28,3 | 31,5 | 34,4 |
| Tuc de Colomers | 41,3 | 43,9 | 45,2 | 42,1 | 45,3 |

Una mateixa superfície dona 27 o 37 graus segons on i amb quina finestra es llegeix, perquè els cinc punts són al costat d'un canvi de pendent (cinglera, canal, cresta). Mapterhorn z13 s'acosta a l'ICGC remostrejat a z13 (diferències d'1,3 a 5,7 graus) i no a l'ICGC de 5 m (de 3,9 a 26,9). Pedraforca és, a més, un cas de dades: l'altitud difereix 7 m i l'RMS és de 9 m, i fins i tot l'ICGC remostrejat dona 59 graus contra 38 a 5 m. La causa és la finestra i la posició dins del píxel i, a Pedraforca, també el vol; no és un error del càlcul d'Ubac.

## z13 contra z14 (53 punts de T018, tots amb font de 2 m)

Referència de la finestra de 15 m, la que hi havia quan es va decidir. Error absolut mitjà en graus contra l'ICGC de 5 m, i punts que la classe de la tessel·la posa per sota de la de l'ICGC:

| Franja ICGC | Punts | Error z13 | Error z14 | Per sota z13 | Per sota z14 |
| --- | --- | --- | --- | --- | --- |
| <30 | 28 | 1,9 | 1,5 | 0 | 0 |
| 30-35 | 9 | 2,2 | 0,8 | 2 | 0 |
| 35-40 | 9 | 5,0 | 5,8 | 2 | 0 |
| 40-45 | 4 | 2,4 | 3,5 | 1 | 2 |
| >=45 | 3 | 2,7 | 1,6 | 1 | 1 |

Punts fora de 3 graus: 5 a z13 i 5 a z14 (z14 arregla Montsent, deixa Comaloforno a 3,0 que no és "menys de 3", i fa fallar Pedraforca 42.23878, 1.70103 amb 3,8). z14 millora les franges baixes, empitjora la 40-45 i la 35-40 en error mitjà, i deixa dos punts per sota de la classe a la franja 40-45, la direcció que importa (constitució I). Són pocs punts per franja (3 a 28), així que és un senyal i no una taxa.

## Mida de z14 (regla de l'Alex: només on la font és de 2 m o més fina)

Mostra de 22 tessel·les z13 amb font de 2 m o més fina, les dels punts de T018: les 4 filles z14 pesen 3,88 vegades la tessel·la z13 (de 3,4 a 4,3; 773 KB contra 3,0 MB). Aplicat als bytes z13 amb font fina de cada arxiu construït (3.404 de 4.096 tessel·les a `6-31-23` i 6.856 de 8.192 a `6-32-23`, el 97 % dels bytes):

| Arxiu | Mida ara | z14 afegiria | Total | Dins de 200 MB |
| --- | --- | --- | --- | --- |
| `slope-6-31-23` | 52,7 MB | uns 130 MB (13.616 tessel·les) | uns 180 MB | sí |
| `slope-6-32-23` | 112,1 MB | uns 272 MB (27.424 tessel·les) | uns 380 MB | no |
| Pirineus (els dos) | 164,8 MB | uns 400 MB | uns 570 MB | no |

La mostra és de zones amb punts de control (cares dretes) i per tant puja la ràtio; les tessel·les planes pesen poc i es desen una vegada, de manera que és un límit superior. Fins i tot amb la meitat de la ràtio, `6-32-23` seria uns 250 MB. A més, una tessel·la z14 absent a MapLibre no cau a la mare z13: caldria escriure també les filles z14 on la font és gruixuda (sobremostrejades) o un camí de lectura propi al client. CPU: uns 0,8 s per tessel·la z13 de filles (inclou la lectura de la xarxa); unes 27.400 filles a `6-32-23`: més de 90 minuts, i uns 4,3 GB de baixada més. Els Alps (`6-33-22` ja pesa 343 MB) no s'han mesurat: només els Pirineus decideixen.

**Decisió de l'Alex, 2026-12-21: ens quedem a z13 i no es construeix cap arxiu z14.**

## Vores suaus (FR-002, FR-012)

Es manté la classe a les tessel·les; la spec no canvia. Les dues condicions de l'Alex fallen:

1. **MapLibre no ho dibuixa sense codi propi.** MapLibre 6.23 només té `raster-resampling` (linear o nearest) i brillantor, contrast, matís i saturació: no hi ha `raster-color` ni una paleta aplicada després de la interpolació. Posar el llindar sobre graus interpolats demana una capa WebGL personalitzada o repintar cada tessel·la a un canvas amb la CPU.
2. **Suavitzar fa més petita una cara dreta.** Model: valors al centre de cada píxel, interpolació bilineal i llindar de 45 graus sobre el resultat. Un píxel sol de 47 graus entre 20 graus conserva l'1 % de la seva àrea per sobre de 45, i una cresta de 47 graus d'un píxel d'amplada, el 15 %. Amb la classe, les dues cares es pinten senceres. El llindar no es pot rebaixar per compensar-ho sense saber els veïns, i dilatar el màxim als veïns infla la cara en l'altra direcció.

## SC-002 amb la finestra de 21 m

Executat el 2026-12-21 amb `pnpm validate:slope`. Referència: la superfície ICGC LiDAR 5 m remostrejada de manera bilineal als 3x3 centres de píxel z13 al voltant del píxel del punt, pendent de Horn amb la mida de píxel z13. Marge: 3 graus fora de l'interval de la classe de la tessel·la. Mateixos punts, tessel·les i marge que a T018.

| | Finestra de 21 m (criteri) | Finestra de 15 m (anterior) |
| --- | --- | --- |
| Punts dins de 3 graus | 53 de 53 | 48 de 53 |
| Classe exacta | 50 de 53 | 41 de 53 |
| Classe de la tessel·la per sota de l'ICGC | 0 | 6 |
| Classe de la tessel·la per sobre | 3 | 6 |
| Distància més gran a la classe | 1,7 graus | 8,0 graus |

### Per sota de l'ICGC (constitució I)

Amb la finestra de 21 m, cap punt. Amb la de 15 m, sis, dins del marge o no:

| Punt | ICGC 15 m | ICGC 21 m | Tessel·la | Graus fora (15 m) |
| --- | --- | --- | --- | --- |
| Besiberri Sud 42.59990, 0.85135 | 31.6 | 27.8 | <30 | 1.6 |
| Pla de Beret 42.68394, 0.93794 | 41.2 | 39.6 | 35-40 | 1.2 |
| Tuc de Colomers 42.66110, 1.01055 | 35.8 | 34.8 | 30-35 | 0.8 |
| Montsent de Pallars 42.67568, 1.25532 | 35.0 | 26.5 | <30 | 5.0 |
| Comaloforno 42.54995, 0.82519 | 45.4 | 43.6 | 40-45 | 0.4 |
| Comaloforno 42.56489, 0.82772 | 35.6 | 34.1 | 30-35 | 0.6 |

El cas que més pesa és Montsent de Pallars (42.67568, 1.25532): a 15 m l'ICGC llegeix 35,0 graus i la tessel·la diu menys de 30. Al centre del píxel z13 la mateixa superfície llegeix 29,8 graus amb 15 m i 26,5 amb 21 m. Una cara curta i dreta més petita que el píxel o la finestra es pot pintar per sota del que és; SC-002 ara mesura Ubac contra la seva escala i no diu res per sota de 21 m.

Pedraforca 42.24123, 1.69883 passa (ICGC 59,2 i tessel·la 45 o més) perquè l'última classe és oberta, no perquè les fonts coincideixin: les superfícies difereixen (RMS 9 m) i Mapterhorn hi llegeix 64,9 graus.

### Tots els punts

| Group | Point | Lat, lon | ICGC 15 m window (deg) | ICGC 21 m window (deg) | Class ICGC | Class tile | Degrees outside tile class | Within 3 deg | Outside with the old 15 m window |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| control | Pla de Beret ski area (Val d’Aran) | 42.70406, 0.93361 | 17.9 | 19.5 | <30 | <30 | 0.0 | yes | 0.0 |
| control | Besiberri Sud massif (Vall de Boi) | 42.60418, 0.84707 | 32.5 | 32.2 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| control | Puigmal (Ripolles) | 42.38453, 2.11863 | 37.9 | 36.6 | 35-40 | 35-40 | 0.0 | yes | 0.0 |
| control | Pedraforca (Bergueda) | 42.24084, 1.70193 | 43.3 | 43.3 | 40-45 | >=45 | 1.7 | yes | 1.7 |
| control | Pica d’Estats (Pallars Sobira) | 42.66680, 1.39902 | 49.9 | 50.2 | >=45 | >=45 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.67329, 1.38143 | 18.6 | 18.3 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.64637, 1.38744 | 18.2 | 22.1 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.65660, 1.39400 | 28.4 | 26.1 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.65342, 1.41065 | 33.0 | 32.5 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.67048, 1.39166 | 31.1 | 32.9 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Pica d’Estats | 42.68120, 1.38312 | 25.4 | 26.6 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Besiberri Sud | 42.58865, 0.84168 | 33.6 | 33.6 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Besiberri Sud | 42.59990, 0.85135 | 31.6 | 27.8 | <30 | <30 | 0.0 | yes | 1.6 |
| random | Besiberri Sud | 42.62392, 0.85127 | 27.8 | 22.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Besiberri Sud | 42.60529, 0.82979 | 21.0 | 18.1 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Besiberri Sud | 42.61691, 0.84447 | 39.2 | 46.8 | >=45 | >=45 | 0.0 | yes | 5.8 |
| random | Besiberri Sud | 42.59203, 0.82901 | 66.6 | 64.4 | >=45 | >=45 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.37236, 2.14160 | 35.2 | 36.5 | 35-40 | 35-40 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.36331, 2.11815 | 26.1 | 25.2 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.39441, 2.12827 | 12.8 | 10.9 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.38572, 2.13346 | 27.1 | 27.1 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.38890, 2.14440 | 31.2 | 30.2 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Puigmal | 42.38446, 2.09132 | 10.7 | 17.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pedraforca | 42.23668, 1.72858 | 26.1 | 25.6 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pedraforca | 42.22156, 1.68683 | 33.1 | 32.8 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Pedraforca | 42.23878, 1.70103 | 43.8 | 39.2 | 35-40 | 40-45 | 0.8 | yes | 0.0 |
| random | Pedraforca | 42.22129, 1.69673 | 18.3 | 19.0 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pedraforca | 42.24123, 1.69883 | 38.0 | 59.2 | >=45 | >=45 | 0.0 | yes | 7.0 |
| random | Pedraforca | 42.25160, 1.70124 | 33.3 | 33.5 | 30-35 | 30-35 | 0.0 | yes | 0.0 |
| random | Pla de Beret | 42.69426, 0.92474 | 25.7 | 27.6 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pla de Beret | 42.70925, 0.95219 | 7.8 | 10.8 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pla de Beret | 42.68394, 0.93794 | 41.2 | 39.6 | 35-40 | 35-40 | 0.0 | yes | 1.2 |
| random | Pla de Beret | 42.72191, 0.91860 | 15.2 | 14.9 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pla de Beret | 42.71158, 0.96171 | 9.3 | 8.8 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Pla de Beret | 42.71406, 0.91882 | 37.6 | 38.3 | 35-40 | 35-40 | 0.0 | yes | 0.0 |
| random | Tuc de Colomers | 42.66928, 0.98319 | 6.4 | 7.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Tuc de Colomers | 42.66110, 1.01055 | 35.8 | 34.8 | 30-35 | 30-35 | 0.0 | yes | 0.8 |
| random | Tuc de Colomers | 42.65693, 0.96289 | 41.3 | 43.9 | 40-45 | >=45 | 1.1 | yes | 3.7 |
| random | Tuc de Colomers | 42.65491, 0.97230 | 21.5 | 21.6 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Tuc de Colomers | 42.66050, 0.97949 | 18.8 | 20.8 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Tuc de Colomers | 42.65503, 0.96771 | 23.1 | 22.6 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Montsent de Pallars | 42.66910, 1.22093 | 18.4 | 18.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Montsent de Pallars | 42.67568, 1.25532 | 35.0 | 26.5 | <30 | <30 | 0.0 | yes | 5.0 |
| random | Montsent de Pallars | 42.68560, 1.24567 | 13.6 | 15.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Montsent de Pallars | 42.66544, 1.24639 | 39.1 | 40.5 | 40-45 | 40-45 | 0.0 | yes | 0.9 |
| random | Montsent de Pallars | 42.65957, 1.22748 | 36.6 | 37.0 | 35-40 | 35-40 | 0.0 | yes | 0.0 |
| random | Montsent de Pallars | 42.69029, 1.21726 | 27.8 | 27.7 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Comaloforno | 42.54995, 0.82519 | 45.4 | 43.6 | 40-45 | 40-45 | 0.0 | yes | 0.4 |
| random | Comaloforno | 42.58708, 0.81479 | 27.0 | 37.4 | 35-40 | 35-40 | 0.0 | yes | 8.0 |
| random | Comaloforno | 42.58165, 0.80847 | 14.1 | 17.3 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Comaloforno | 42.56489, 0.82772 | 35.6 | 34.1 | 30-35 | 30-35 | 0.0 | yes | 0.6 |
| random | Comaloforno | 42.57507, 0.81804 | 0.3 | 0.3 | <30 | <30 | 0.0 | yes | 0.0 |
| random | Comaloforno | 42.58347, 0.82554 | 21.2 | 22.1 | <30 | <30 | 0.0 | yes | 0.0 |

## Límit de 200 MB per arxiu (SC-010)

L'Alex el va apujar a 512 MB el 2026-12-28 (#158), i tots els arxius hi caben.

Incompliment conegut amb les dades construïdes avui, sense z14: `slope-6-33-22.pmtiles` fa 343 MB i `slope-6-34-22.pmtiles` 278 MB (MB de 1.000.000 bytes). No s'arregla en aquesta targeta; queda com a seguiment per a l'Alex. Els altres cinc arxius són per sota del límit (el més gran, `6-33-23`, 119 MB).
