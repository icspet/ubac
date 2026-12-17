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
