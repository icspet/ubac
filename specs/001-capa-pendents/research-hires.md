# Recerca: dades de pendent d'alta resolució

Estudi previ a la decisió "fer la capa de pendent fidel amb dades de 5 m". Executat el 2026-12-17
amb les eines de `apps/web/validation/` (`hires.validation.ts`, `refs.ts`, `ubac.ts`). No s'ha
canviat cap codi de producte. El document és en català perquè és per a l'Alex; els identificadors
tècnics i les taules es deixen com són.

Es repeteix amb `pnpm validate:hires` (uns 2 minuts, cal xarxa i Chromium). Cap pas no ha
necessitat compte, clau ni servei de pagament.

## D'on surt cada dada

Mesurat per l'script (`pnpm validate:hires`, `pnpm validate:slope`): totes les taules de la
secció 3, la secció 4, la mida i el temps de descodificació de les tessel·les, i els 14,4 ms de
`slopeDegreesPadded`. L'script també imprimeix `content-length`, `last-modified` i `etag` dels
arxius Mapterhorn que llegeix, i la data de l'arxiu ICGC.

Llegit a mà de pàgines i respostes de servei, consultat el 2026-12-17 (poden canviar):

- Nombre d'arxius i de fonts de Mapterhorn (459 arxius a `download_urls.json`, 151 fonts a
  `attribution.json`), mida de `planet.pmtiles` (355,6 GB) i de `6-32-23.pmtiles` (313,8 GB).
- Fonts de cobertura per punt, de les tessel·les `coverage/{z}/{x}/{y}.mvt` (script temporal,
  no inclòs al repositori). Els polígons se superposen: he suposat que guanya la font més fina i
  no ho he confirmat amb Mapterhorn.
- Llicències (FAQ de Mapterhorn, `attribution.json`, condicions de reutilització de l'ICGC) i preus
  de Cloudflare R2 (https://developers.cloudflare.com/r2/pricing/).
- Mida de l'arxiu ICGC (4,37 GB, capçalera `Content-Length`) i estructura COG (compressió,
  pre-visualitzacions), llegides amb `geotiff` en un script temporal.
- Estimacions de nombre i mida de tessel·les per a Catalunya: càlcul a partir de l'àrea i de la mida
  mitjana mesurada, no d'un arxiu construït.

Versions de les dades llegides (els serveis en viu no en tenen d'estable):

| Dada | Versió |
| --- | --- |
| `planet.pmtiles` | 2026-09-11, etag `fa356a37f6efbb757fe00d1767bddf01-2650` |
| `6-32-23.pmtiles` (Pirineus) | 313 828 957 273 bytes, 2026-09-12, etag `02727c2912042b120694175173b99f02-2339` |
| `6-33-22.pmtiles` (Alps, Mont Blanc i Matterhorn) | 614 918 478 203 bytes, 2026-09-13, etag `6045fc990cc7fab8e5669290a7512ca5-4582` |
| `6-35-14.pmtiles` (Tromsø) | 16 833 805 949 bytes, 2026-09-13, etag `bc92396845f31bedc4f9b7a8c0c6a7e3-126` |
| ICGC LiDAR 5 m 2021-2023 | fitxer del 2026-05-04 |
| IGN altimetria, IDEE WCS, swisstopo `height` | serveis en viu, sense versió; consultats el 2026-12-17 |

## En resum

1. Mapterhorn ja serveix z13 a z17 als Pirineus i a bona part dels Alps, amb LiDAR nacional i
   models de 2 a 5 m, en tessel·les Terrarium WebP de 512 px dins d'arxius PMTiles regionals. Ubac
   els pot llegir sense allotjar res. El camí de codi (`createPointReader`, Horn) funciona igual.
2. Mapterhorn no fa servir dades de l'ICGC. A Catalunya fa servir els models nacionals del CNIG
   (MDT02 i MDT05). Per tant, "ICGC 5 m" no és el que serveix Mapterhorn, i els dos difereixen en
   terreny trencat (secció 3).
3. La resolució ajuda, però no igual a tot arreu. A Suïssa i a les cares trencades de Catalunya
   z14 guanya clarament. A Aragó i als Pirineus francesos l'error puja de z13 a z14. A les cares
   llises de Catalunya la mitjana millora, però l'error màxim de la franja 45+ és pitjor a z14
   (17,2 graus) que a z12 (12,4). No hi ha prou evidència per fixar z14 a tot arreu: és una
   pregunta oberta per a la tasca d'implementació.
4. Allunyat, calcular el pendent sobre un DEM reduït amaga la major part de la classe més alta (en
   un model sobre l'ICGC de 5 m, el 69 a 74 % de les cel·les 45+ desapareix a z10). Agafar la
   classe màxima per píxel de sortida no en perd cap, per construcció, i pinta 1,7 vegades l'àrea
   real a z12 i 3,1 a 3,6 a z10.
5. Recomanació aprovada per l'Alex: llegir Mapterhorn a la millor zoom que té, amb z12 de reserva,
   calcular el pendent fins a z13 o z14 (a decidir amb mesures, vegeu 5), classe màxima per píxel
   quan el mapa és allunyat, i dir la font i la resolució a la llegenda. Cost d'allotjament: zero.
   Peticions per tessel·la i temps de worker no canvien de manera apreciable.

## 1. Mapterhorn d'alta zoom

Fonts: https://mapterhorn.com/data-access, `https://download.mapterhorn.com/download_urls.json`,
`https://download.mapterhorn.com/attribution.json`.

- Disposició: `planet.pmtiles` conté z0 a z12 (el fitxer que Ubac llegeix avui). De z13 amunt hi ha
  un arxiu per tessel·la z6, de nom `6-X-Y.pmtiles`, amb `X = x >> (z - 6)` i `Y = y >> (z - 6)`.
  Tots els Pirineus, d'Aragó a la Cerdanya, són a `6-32-23.pmtiles` (z13 a z17).
- També hi ha un endpoint de tessel·la sola: `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`.
- On només hi ha el model global de 30 m no hi ha arxiu regional (el de Toubkal,
  `6-30-26.pmtiles`, no és a la llista). Un arxiu o una tessel·la que falten són el senyal per
  tornar a z12.
- Llicència: Mapterhorn no n'hi afegeix cap. Cada font conserva la seva i la majoria demanen
  atribució (https://mapterhorn.com/faq). Diu que l'ús comercial, la memòria cau i l'allotjament
  propi són permesos i que l'endpoint no té límit de peticions.
- Fonts als Pirineus segons la cobertura: Pla de Beret, Pedraforca, Puigmal, Aneto i Posets llisten
  `es2a` (MDT02, 2 m) i `es5a`/`es5c` (5 m); Pica d'Estats llista `es5a`/`es5c`; el vessant francès
  llista `frrgealti1metro`, `frrgealti5metro` i `frhd2154c` (LiDAR HD 0,5 m); els cims d'Andorra
  llisten `es5a`/`es5c` i també les franceses.
- Mida de tessel·la: de z12 a z15 passa de 157 a 182 KB a Pica d'Estats (+16 %) i de 155 a 185 KB
  al Matterhorn (+19 %); a z16, 187 i 208 KB. La mida creix poc, però creix.

## 2. Millor DEM obert per regió

Totes són a Mapterhorn (`attribution.json`), tret de les excepcions indicades. "Allotjar" vol dir
què hauríem de guardar nosaltres per llegir la font directament. Passant per Mapterhorn, res.

| Regió | Font a Mapterhorn | Resolució | Llicència | Format de la font | Notes |
| --- | --- | --- | --- | --- | --- |
| Catalunya | CNIG MDT02 (`es2a`..), MDT05 (`es5a`..) | 2 m, 5 m | CC BY 4.0, "scne.es" | GeoTIFF del CNIG | El LiDAR 5 m de l'ICGC no és a Mapterhorn (vegeu sota) |
| Resta d'Espanya (Aragó, Navarra, Picos, Sierra Nevada) | CNIG MDT02, MDT05, MDT50 (`esmdt50*`) | 0,5, 2, 5 m | CC BY 4.0 | GeoTIFF del CNIG, WCS `servicios.idee.es/wcs-inspire/mdt` | MDT50 només parcial |
| Andorra | `es5a`/`es5c` i polígons francesos la cobreixen | no verificada | CC BY 4.0 i Licence Ouverte | cap trobada | L'IGN diu que el seu MDT exclou les fulles d'Andorra. No he trobat cap DEM obert oficial andorrà. Cal tractar-la com a no verificada |
| França | RGE ALTI 1 m i 5 m, LiDAR HD 0,5 m (parcial) | 5 m a tot el país, 1 m i 0,5 m parcials | Licence Ouverte 2.0 | descàrregues de l'IGN, API d'altimetria | Atribució a l'IGN |
| Suïssa | swissALTI3D | 0,5 m | swisstopo Open Government Data | swisstopo, API `api3.geo.admin.ch/rest/services/height` | Atribució a swisstopo |
| Àustria | `at1` (BEV ALS-DGM), models d'1 m dels Länder (Kärnten, Salzburg, Oberösterreich), `at10` | 1 m, 10 m | CC BY 4.0 | descàrregues del BEV i dels Länder | Tirol i Vorarlberg no mirats |
| Itàlia | Aosta 2 m, Bozen 2,5 m (CC0), Lombardia 5 m, Piemonte 5 m, Trentino 5 m (CC BY 2.5), TINITALY 10 m | 2 a 10 m | CC BY 4.0, CC0, CC BY 2.5 | portals regionals | Veneto i Friuli no són a la llista |
| Alemanya (Alps) | Bayern 1 m | 1 m | segons la font | portal de Bayern | llicència no llegida |
| Eslovènia | `si` ARSO | 1 m | CC BY 4.0 | ARSO | |
| Noruega | `no` Kartverket | 1 m | CC BY 4.0 | Kartverket | Existeix tessel·la z13 a Tromsø |
| Suècia | `se` Lantmäteriet | 1 m | CC0 | Lantmäteriet | Existeix tessel·la z13 a Kebnekaise |
| Resta | `glo30` Copernicus | 30 m | llicència oberta de Copernicus | | reserva a z12 |

Només Catalunya, fora de Mapterhorn:

- ICGC "Model d'elevacions del terreny, LiDAR 5 m 2021-2023". GeoTIFF, EPSG:25831, float32, nul
  -9999, 53 800 x 52 400 cel·les, 4,37 GB, última modificació 2026-05-04,
  `https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif`.
  És un Cloud Optimized GeoTIFF: tessel·les de 512 px, deflate amb predictor 2, 8 nivells de
  pre-visualització (10 918 tessel·les a mida completa) i admet peticions de rang. L'estudi el va
  llegir amb `geotiff` sense baixar-lo. Les versions més fines (2 m, 1 m, 0,5 m) són a la mateixa
  carpeta.
- Llicència: la geoinformació de l'ICGC és CC BY 4.0 i cal citar la font en tots els casos
  (https://icgc.cat/en/Web/Help/Re-use-of-the-information). Les pàgines donen un exemple per a
  productes derivats. La redacció exacta per als models d'elevacions cal confirmar-la a la pàgina
  del producte abans de publicar.
- Els serveis antics s'han retirat o es retiren: el WCS del model (`icc_mdt`) i l'antic WMS
  d'elevacions responen 404; el WMS nou
  `https://geoserveis.icgc.cat/servei/catalunya/elevacions-territorial/wms` només retorna imatges
  ombrejades de 8 bits, no altituds.

### Afegir l'ICGC de 5 m a z13 i z14: feina i mida

- Dues vies. (a) Demanar a Mapterhorn que afegeixi el model ICGC com a font (accepten peticions de
  dades com a issues de GitHub, https://mapterhorn.com/faq). Cost per a nosaltres: un issue; el
  calendari és d'ells. L'Alex ja ho ha decidit. (b) Construir les tessel·les nosaltres: reprojectar
  a Web Mercator, codificar Terrarium, escriure tessel·les WebP sense pèrdua de 512 px i empaquetar
  en PMTiles per a z13 i z14. El pipeline de Mapterhorn és de codi obert i es podria reutilitzar;
  no l'he executat. Calen dies de feina de l'Alex, no hores, i uns 20 GB de disc per als fitxers
  intermedis (estimació).
- Mida, a partir de 160 a 170 KB per tessel·la mesurats: Catalunya fa uns 32 000 km² i una tessel·la
  z14 a 42,5 N en cobreix uns 3,25 km², així que unes 10 000 tessel·les, uns 1,7 GB a z14 i 0,4 GB
  a z13. Només els Pirineus serien una quarta part. Són estimacions pel nombre de tessel·les, no un
  arxiu construït.
- Allotjament segons la constitució VI (50 EUR al mes): Cloudflare R2 llista 0,0185 $ per GB i mes,
  sortida gratuïta, 0,36 $ per milió de lectures i un nivell gratuït de 10 GB i 10 milions de
  lectures. Dos GB costen menys de 0,04 $ al mes. L'allotjament no és l'obstacle. L'obstacle és
  mantenir un segon pipeline de tessel·les.

## 3. Fidelitat

Mètode. Valor d'Ubac: `createPointReader` (Horn sobre els 3x3 píxels del voltant del punt) a la
zoom DEM indicada, sobre els arxius reals, amb el WebP descodificat a Chromium com fa l'app.
Referència: Horn a 5 m de separació (finestra de 15 m) de la font oficial que diu cada taula. Les
franges són la classe de la referència, així que triar per la referència produeix regressió cap a
la mitjana (les franges baixes es llegeixen altes i les altes, baixes) fins i tot amb un lector
amb soroll i sense biaix. "Classe inferior" compta els punts on Ubac mostra una classe més baixa
que la referència, la direcció que importa per a la constitució I. El llindar de SC-002 és menys
de 3 graus.

Punts. Catalunya llisos: els 5 punts de control i els 20 extra de `validation.md` (25).
Catalunya trencats: 16 cel·les noves, dues per massís en vuit massissos (Pica d'Estats, Besiberri
Sud, Puigmal, Pedraforca, Pla de Beret, Tuc de Colomers, Montsent de Pallars, Comaloforno), triades
com les cel·les de més de 38 graus amb més dispersió de pendent en una finestra de 35 m. Són
cingleres, bandes de roca, parets de canal i, a Pla de Beret, talls d'una pista d'esquí. Els
centres de massís de l'escaneig són aproximats; les coordenades dels punts són exactes
(`points.ts`). L'escaneig es pot repetir amb `pnpm validate:scan`: reprodueix els 16 punts trencats i
els 20 extra, i tres dels cinc de control. Altres regions: una graella 3x3 amb 150 m de separació
al voltant de cada cim, sense triar per pendent.

Casos. (a) Mapterhorn z12. (b) Mapterhorn z13 a z16. (c) la graella ICGC de 5 m mostrejada de
manera bilineal puntual a la mida de píxel que tindria Ubac (14,1 m, 7,0 m i 3,5 m a 42,5 N), amb
el mateix Horn. El cas (c) és un mostreig puntual, no una mitjana per l'àrea del píxel com faria un
pipeline de tessel·les. La mitjana per àrea suavitza més i donaria pendents més baixos, així que
(c) és un indici de què aporta la dada, no una predicció del resultat.

### Catalunya, per franja, punts llisos (referència ICGC 5 m)

| Cas | Franja | n | Dif. mitjana | Mitjana abs. | Màx. abs. | Dins de 3 graus | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a) Mapterhorn z12 | menys de 30 | 5 | +0,9 | 1,4 | 2,4 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0,1 | 0,6 | 1,0 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | -1,5 | 1,9 | 4,2 | 4/5 | 4/5 | 1 |
| | 40-45 | 5 | -0,5 | 2,1 | 4,0 | 3/5 | 3/5 | 1 |
| | 45+ | 5 | -4,9 | 5,2 | 12,4 | 3/5 | 3/5 | 2 |
| | 30+ | 20 | -1,7 | 2,4 | 12,4 | 15/20 | 15/20 | 4 |
| b) Mapterhorn z14 | menys de 30 | 5 | -0,2 | 0,9 | 1,6 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0,1 | 0,8 | 1,7 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | +0,3 | 0,7 | 1,2 | 5/5 | 5/5 | 0 |
| | 40-45 | 5 | 0,0 | 1,8 | 2,6 | 5/5 | 4/5 | 0 |
| | 45+ | 5 | -3,1 | 5,0 | 17,2 | 4/5 | 4/5 | 1 |
| | 30+ | 20 | -0,7 | 2,1 | 17,2 | 19/20 | 18/20 | 1 |
| c) ICGC a píxel z12 | 30+ | 20 | -1,3 | 1,6 | 8,7 | 17/20 | 16/20 | 4 |
| c) ICGC a píxel z13 | 30+ | 20 | -0,8 | 1,1 | 4,6 | 18/20 | 18/20 | 2 |
| c) ICGC a píxel z14 | menys de 30 | 5 | -0,2 | 0,4 | 1,0 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0,3 | 0,4 | 1,2 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | 0,0 | 0,3 | 0,6 | 5/5 | 5/5 | 0 |
| | 40-45 | 5 | +0,2 | 0,3 | 1,1 | 5/5 | 5/5 | 0 |
| | 45+ | 5 | 0,0 | 0,6 | 1,4 | 5/5 | 5/5 | 0 |
| | 30+ | 20 | -0,1 | 0,4 | 1,4 | 20/20 | 20/20 | 0 |

Mapterhorn a altres zooms, fila 30+, punts llisos: z13 mitjana abs. 2,2 i 16/20 dins de 3 graus;
z15, 3,5 i 12/20; z16, 4,7 i 7/20. Atenció a la cua: a la franja 45+ de punts llisos, l'error màxim
és 12,4 graus a z12, 16,6 a z13 i 17,2 a z14. La mitjana millora amb la zoom, però el pitjor cas
no.

### Catalunya, punts trencats (16)

| Cas | Franja | n | Dif. mitjana | Mitjana abs. | Màx. abs. | Dins de 3 graus | Mateixa classe | Classe inferior |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a) Mapterhorn z12 | 35-40 | 3 | -16,1 | 16,1 | 17,6 | 0/3 | 0/3 | 3 |
| | 40-45 | 6 | -1,6 | 12,0 | 20,9 | 0/6 | 0/6 | 4 |
| | 45+ | 7 | -2,9 | 10,0 | 22,6 | 1/7 | 5/7 | 2 |
| | tots | 16 | -4,9 | 11,9 | 22,6 | 1/16 | 5/16 | 9 |
| b) Mapterhorn z13 | tots | 16 | -0,6 | 9,3 | 32,1 | 3/16 | 8/16 | 6 |
| b) Mapterhorn z14 | 35-40 | 3 | -2,3 | 2,3 | 3,2 | 2/3 | 3/3 | 0 |
| | 40-45 | 6 | -5,0 | 7,5 | 15,8 | 2/6 | 2/6 | 3 |
| | 45+ | 7 | +0,5 | 8,7 | 19,8 | 2/7 | 5/7 | 2 |
| | tots | 16 | -2,1 | 7,0 | 19,8 | 6/16 | 10/16 | 5 |
| b) Mapterhorn z15 | tots | 16 | -1,9 | 6,0 | 16,9 | 6/16 | 10/16 | 3 |
| b) Mapterhorn z16 | tots | 16 | -1,8 | 9,5 | 18,5 | 2/16 | 5/16 | 6 |
| c) ICGC a píxel z12 | tots | 16 | -4,1 | 11,5 | 22,4 | 1/16 | 5/16 | 9 |
| c) ICGC a píxel z13 | tots | 16 | 0,0 | 8,2 | 34,8 | 3/16 | 7/16 | 7 |
| c) ICGC a píxel z14 | 35-40 | 3 | -0,9 | 1,5 | 2,6 | 3/3 | 2/3 | 0 |
| | 40-45 | 6 | -4,0 | 4,7 | 13,6 | 4/6 | 4/6 | 2 |
| | 45+ | 7 | +1,4 | 3,1 | 8,6 | 4/7 | 6/7 | 1 |
| | tots | 16 | -1,0 | 3,4 | 13,6 | 11/16 | 12/16 | 3 |

Què en surt:

- A z12 el límit és el píxel de 14 m. L'ICGC remostrejat a la mateixa mida dona gairebé els mateixos
  errors (trencats: mitjana abs. 11,5 contra 11,9). Una dada millor no hi ajudaria.
- Passar a z14 ajuda en cares llises (30+ dins de 3 graus: 15/20 a 19/20) i redueix l'error mitjà
  absolut en cares trencades amb dades de Mapterhorn d'11,9 a 7,0 (un 41 % menys). Amb l'ICGC
  remostrejat amb mostreig puntual baixa a 3,4.
- En cares trencades, Mapterhorn z14 (7,0) és pitjor que l'ICGC a la mateixa mida de píxel (3,4).
  La diferència és la dada: CNIG MDT02/MDT05 contra LiDAR ICGC 2021-2023, amb anys de vol i
  processats diferents. Posar el model ICGC a les tessel·les podria aportar uns 3,6 graus de
  mitjana absoluta en terreny trencat a z14, però no s'ha provat en un arxiu construït i (c) fa
  servir mostreig puntual, de manera que és un indici, no una predicció.
- Anar més fi que z14 no millora. A z15 i z16 la finestra 3x3 passa a 5 m i 2,5 m i mesura blocs i
  esglaons, mentre la referència té 15 m. És més un desajust d'escala que un error, però una
  esquiadora que busca una línia de 30 graus vol l'escala de 10 a 15 m.
- Els 45+ trencats no queden resolts a z14: 2 de 7 punts llegeixen una classe inferior, i el pitjor
  cas és 19,8 graus. La resolució ho redueix, no ho elimina.

### Altres regions, Mapterhorn contra la font oficial (graelles 3x3 al voltant de cims)

Referència per regió: Aragó és `servicios.idee.es/wcs-inspire/mdt` cobertura `Elevacion25830_5`
(MDT05, 5 m); França és el servei d'altimetria de l'IGN `resource=ign_rge_alti_wld` mostrejat cada
1 m en 15 m i ajustat amb un pla (valors de la cel·la més propera, resolució variable segons la
font); Suïssa és el servei `height` de swisstopo, a 5 m. A Aragó la referència és MDT05 i
Mapterhorn hi serveix MDT02, i la finestra de ±17,5 m del WCS no està alineada amb la graella, així
que el píxel central pot quedar desplaçat uns metres. Per a Andorra no hi ha referència
independent.

| Regió | Punts | Zoom | Dif. mitjana (tots) | Mitjana abs. (tots) | Dins de 3 graus | Mateixa classe | Classe inferior | Mitjana abs. 30+ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aragó | 27 | z12 | -1,4 | 3,0 | 13/27 | 19/27 | 7 | 3,8 |
| | | z13 | +0,8 | 3,0 | 15/27 | 21/27 | 3 | 2,9 |
| | | z14 | +0,7 | 4,2 | 11/27 | 22/27 | 2 | 4,4 |
| | | z15 | 0,0 | 6,0 | 6/27 | 18/27 | 4 | 6,4 |
| Pirineus francesos | 26 | z12 | +4,2 | 5,2 | 15/26 | 19/26 | 1 | 5,0 |
| | | z13 | +3,1 | 5,6 | 9/26 | 18/26 | 2 | 5,2 |
| | | z14 | +2,5 | 6,6 | 7/26 | 18/26 | 3 | 6,3 |
| | | z15 | +1,6 | 6,3 | 7/26 | 17/26 | 4 | 6,4 |
| Alps francesos (La Meije) | 9 | z12 | -2,7 | 3,2 | 6/9 | 8/9 | 1 | 2,4 |
| | | z14 | -2,0 | 4,3 | 6/9 | 7/9 | 1 | 3,4 |
| Alps suïssos | 27 | z12 | -1,1 | 4,1 | 13/27 | 24/27 | 2 | 4,3 |
| | | z13 | -1,0 | 2,9 | 16/27 | 24/27 | 2 | 2,4 |
| | | z14 | +0,5 | 2,5 | 19/27 | 24/27 | 1 | 2,4 |
| | | z15 | +0,3 | 5,0 | 9/27 | 23/27 | 2 | 4,9 |

Dels punts suïssos, 20 són a la franja 45+ (graelles del Matterhorn, Jungfrau i Bernina): dins de
3 graus, z12 8/20, z13 12/20, z14 14/20, z15 4/20. Aquí la resolució paga: swissALTI3D és LiDAR de
0,5 m i la referència és un servei diferent sobre la mateixa font.

La imatge per regió, en poques línies:

- Suïssa: z14 és el millor (mitjana abs. 2,5; 45+ dins de 3 graus 14/20), z13 és quasi igual
  (2,9) i z15 empitjora (5,0).
- Catalunya, terreny trencat: z14 (7,0) millor que z13 (9,3) i que z12 (11,9). Catalunya, terreny
  llis: z14 millor en mitjana, però la cua 45+ no millora.
- Aragó: z13 i z12 empaten (3,0), z14 és pitjor (4,2; dins de 3 graus 15/27 a 11/27).
- Pirineus francesos: l'error creix amb la zoom (5,2, 5,6, 6,6). Alps francesos (només 9 punts):
  també (3,2, 3,9, 4,3).
- Andorra: sense referència.

No he provat que la culpa sigui de la referència. Aragó i França tenen una referència de resolució
o origen diferent de la dada de les tessel·les (MDT05 contra MDT02, RGE ALTI per cel·la propera
contra LiDAR HD), cosa que pot comptar, però també pot ser que a z14 la finestra de Horn sigui
massa petita per a la dada o que Mapterhorn hi tingui un problema. No ho sé. Dit d'una altra
manera: z14 no s'ha demostrat millor fora de Catalunya i Suïssa, i a Aragó i França les dades fan
pensar el contrari. Què més:

- El biaix mitjà positiu a les franges baixes franceses (menys de 30) és en part l'efecte de triar
  per la referència, ja explicat.
- Andorra: les lectures a z13 a z15 difereixen de la de z12 en 3,6 a 5,2 graus de mitjana absoluta
  en 18 cel·les, de manera que l'arxiu regional té contingut més fi que el planeta (z12 contra z12 és
  0,0 per construcció). No puc dir que sigui exacte.

## 4. Vista allunyada

Tres finestres de 4 km amb l'ICGC de 5 m (Pica d'Estats, Pedraforca, Besiberri Sud). El pendent a
resolució completa és Horn a 5 m. Per a cada zoom de vista, el píxel de sortida és un bloc de
cel·les (55 m a z10, 30 m a z11, 15 m a z12; la mida de bloc s'arrodoneix a cel·les senceres de
5 m).

Atenció: tot això és un model sobre l'ICGC de 5 m, no les tessel·les reals de Mapterhorn a z10 a
z12 (que ja arriben remostrejades pel seu pipeline). Serveix per veure l'ordre de magnitud.

- A, reduir el DEM: mitjana d'altituds per bloc i després `slopeDegrees` del motor sobre la
  graella gruixuda.
- B, resolució completa i després màxim: Horn a 5 m, i el pendent màxim de cada bloc fixa la
  classe. Que B pinti el 100 % de les cel·les 45+ és cert per construcció i no és un resultat.

Classe 45+ (A, B):

| Finestra | Zoom | Cel·les 45+ (5 m) | Part dibuixada com a 45+ | Àrea pintada 45+ sobre la real | Blocs amb cel·la 45+ dibuixats més baix |
| --- | --- | --- | --- | --- | --- |
| Pica d'Estats | z10 | 129 745 | A 27 %, B 100 % | A 0,50, B 3,06 | A 86 % |
| | z11 | 131 323 | A 47 %, B 100 % | A 0,69, B 2,35 | A 72 % |
| | z12 | 131 323 | A 67 %, B 100 % | A 0,85, B 1,67 | A 51 % |
| Pedraforca | z10 | 79 845 | A 31 %, B 100 % | A 0,46, B 3,63 | A 87 % |
| | z11 | 80 115 | A 48 %, B 100 % | A 0,68, B 2,55 | A 74 % |
| | z12 | 80 115 | A 65 %, B 100 % | A 0,84, B 1,73 | A 53 % |
| Besiberri Sud | z10 | 119 302 | A 26 %, B 100 % | A 0,70, B 3,38 | A 83 % |
| | z11 | 121 378 | A 50 %, B 100 % | A 0,87, B 2,45 | A 69 % |
| | z12 | 121 378 | A 69 %, B 100 % | A 0,93, B 1,69 | A 49 % |

Per a totes les classes de 30 amunt juntes (el terreny pintat), A en dibuixa el 74 al 75 % a z10
(Pica d'Estats, Pedraforca) i el 69 % a Besiberri; el 79 al 84 % a z11; el 86 al 91 % a z12. B
sobrepinta les classes 30 i més 1,45, 1,42 i 1,65 vegades a z10, i 1,18 a 1,31 vegades a z12.

Reduir el DEM perd la major part de la classe més alta quan el mapa és allunyat: a z10, de 7 de
cada 10 cel·les 45+ desapareixen. La classe màxima no en perd cap i a z12 pinta 1,7 vegades l'àrea
real 45+; a z10, entre 3,1 i 3,6: una línia de cel·les dretes es converteix en una banda ampla. Va
cap a pintar de més, no de menys, però no és neutre. No he mesurat una opció intermèdia, un llindar
sobre la part de cel·les dretes d'un bloc (per exemple pintar 45+ si el 10 % del bloc hi arriba),
que seria entre A i B. Val la pena mesurar-la abans de fixar la regla.

## 5. Recomanació

Aprovada per l'Alex el 2026-12-17: llegir Mapterhorn d'alta resolució amb z12 de reserva, demanar a
Mapterhorn que afegeixi el model ICGC (l'Alex obre l'issue), classe màxima per píxel quan el mapa és
allunyat, i font i resolució a la llegenda.

1. Font. Mantenir `planet.pmtiles` per a z0 a z12. Per a zoom de mapa 13 i més, enviar les
   peticions de tessel·la DEM a l'arxiu regional `6-X-Y.pmtiles` (càlcul de tessel·la a `ubac.ts`)
   i tornar a la tessel·la del planeta (sobreescalada) quan l'arxiu o la tessel·la no hi siguin.
   No calcular el pendent amb dades més fines que z14: z15 i z16 van pitjor a Catalunya, Aragó i
   Suïssa.
2. **Pregunta oberta per a la tasca d'implementació: calcular a z13 o a z14, potser per regió.**
   Les dades diuen: Suïssa i el terreny trencat de Catalunya guanyen a z14; Aragó i els Pirineus
   francesos empitjoren de z13 a z14; a Catalunya llisa, la cua 45+ és pitjor a z14 (17,2 graus)
   que a z12 (12,4). Cal mesurar-ho amb una referència adequada abans de publicar (una
   referència de la mateixa resolució i origen que la dada de les tessel·les, més punts, i punts
   no triats per la referència), i decidir si la zoom màxima de càlcul és una constant (z13 o z14)
   o una taula per regió amb dades de coberta.
3. No allotjar res en la primera versió. Cost: zero. Dependència: l'endpoint gratuït de Mapterhorn i
   Cloudflare. La seva FAQ permet l'allotjament propi si cal canviar. Allotjar només les franges de
   Pirineus i Alps a z13 i z14 serien desenes de GB, encara barat a R2 (uns 0,0185 $ per GB i mes).
4. Demanar a Mapterhorn el model LiDAR de l'ICGC. Resultat esperable segons el cas (c), amb les
   reserves de més amunt: l'error mitjà absolut en terreny trencat a Catalunya, de 7,0 cap a 3,4
   graus a z14. Costa un issue i no cal allotjar. Construir les nostres tessel·les és el pla B i és
   un pipeline per mantenir, cosa que les 5 hores setmanals de la constitució VII no afavoreixen.
5. Allunyat, calcular el pendent a z14 (o a la més fina disponible) i agafar la classe màxima per
   píxel de sortida quan el mapa és per sota de z12. Cal decidir el sobrepintat (1,7 vegades a z12;
   3,1 a 3,6 a z10) i mesurar un llindar per part de cel·les. És un canvi del protocol de
   tessel·les de pendent, no de les dades.
6. Costos mesurats a Chromium: una tessel·la de pendent necessita 5 tessel·les DEM (la central i 4
   veïnes) a qualsevol zoom, igual que ara. Mida mitjana de tessel·la, de 157 a 187 KB, així que
   uns 0,8 a 0,9 MB per tessel·la de pendent a z13 a z16 contra 0,8 MB a z12. Descodificació WebP a
   Chromium: 22,8 ms a z12, 24,3 ms a z14 i 24,7 ms a z15 per tessel·la (sense interfície, amb un
   viatge base64, així que és una cota superior). `slopeDegreesPadded` de 512x512: mediana de 14,4
   ms a Node, independent de la zoom. El cost afegit de l'alta zoom és uns quants mil·lisegons per
   tessel·la i una lectura més de capçalera i directori per regió z6. No s'ha cronometrat la
   primera lectura d'un arxiu regional.

### Fora de Catalunya

- Aragó, Navarra, resta d'Espanya: MDT02 i MDT05 a Mapterhorn. A z13 la fidelitat és comparable a
  z12 contra MDT05 (mitjana abs. 3,0 en tots dos) i z14 és pitjor (4,2). La referència té menys
  resolució que les tessel·les, així que no sé què val a z13 i z14.
- França: RGE ALTI 5 m a tot el país, 1 m i 0,5 m parcials, a Mapterhorn. La concordança amb el
  servei de l'IGN és feble a la meva prova i empitjora amb la zoom. Cal una referència millor
  abans de donar cap xifra.
- Andorra: no he trobat cap DEM obert oficial; hi ha tessel·les a z13 i difereixen de z12. Etiquetar
  com a no verificada.
- Suïssa, Àustria, Itàlia (regional), Eslovènia, Noruega, Suècia: dades d'alta resolució a
  Mapterhorn; Suïssa verificada a z13 i z14. Àustria, Itàlia, Noruega i Suècia no s'han mesurat:
  només he confirmat que la font hi és (hi ha tessel·les z13 a Tromsø i Kebnekaise, i la cobertura
  llista fonts al Grossglockner i als Dolomites).
- Altres llocs: z12 i 30 m. La reserva honesta és dir-ho.

### Què han de dir la llegenda i el mapa

- Cada vista mostra la resolució en ús, no una afirmació genèrica. Mapterhorn publica la cobertura
  en tessel·les vectorials amb un `source` per polígon; combinat amb `attribution.json` (la FAQ
  permet allotjar-ne una còpia) dona, per al centre de la vista, un text com "Slope from CNIG
  MDT02, 2 m, z14" o "Slope from Copernicus GLO-30, 30 m". Els polígons superposats necessiten una
  regla de quin guanya; he suposat el més fi i coincideix amb les dades suïsses, però Mapterhorn no
  ho documenta.
- Atribució per font al crèdit del mapa (CC BY 4.0 i les altres llicències de dalt), com demana la
  constitució.
- La llegenda manté "Slope is not avalanche danger." i hi afegeix la resolució i la regla de
  pintat, amb aquesta redacció: "Steepest class in each pixel when zoomed out". No s'hi ha de
  posar "conservative" ni cap paraula que suggereixi que és la banda segura.
- Mai no s'ha d'implicar que un pendent és segur ni que un pendent sense pintar és per sota d'un
  llindar. On la dada és de 30 m, cal dir que és gruixuda i que les cares dretes i curtes poden
  llegir-se més baixes; aquest estudi n'ha mesurat un error absolut màxim de 22,6 graus (mitjana -4,9) en cares trencades a
  z12.

## Límits d'aquest estudi

- 25 punts llisos i 16 trencats a Catalunya, 27 o menys per a les altres regions. Mostres petites;
  les franges tenen de 3 a 7 punts. Les xifres per franja són indicis, no taxes.
- Els punts llisos s'han triat per ser llisos i els trencats per ser difícils. El terreny real és
  entremig.
- La referència ICGC és una finestra de 15 m d'un model de 5 m. La pregunta de 30 graus d'una
  esquiadora pot viure a una altra escala.
- Les dates d'entrada de Mapterhorn difereixen de les de l'ICGC. Les diferències inclouen canvi real
  del terreny.
- No s'ha mesurat: latència de la primera càrrega dels arxius regionals, comportament a les vores
  dels arxius, temps en mòbil (només Chromium d'escriptori), Àustria, Itàlia, Noruega, Suècia,
  Alemanya.
