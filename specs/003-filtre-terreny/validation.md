# Validació: filtre del terreny

## SC-008: navegador o arxiu (T001, 2026-12-23)

**Decisió: calcular-ho al navegador amb la GPU (C).** Dos mòbils reals ho confirmen (al final). Amb les mateixes dades C pinta el mateix que la CPU i, amb el relleu ja a la memòria, triga un quart del que triga
llegir un arxiu. Calcular-ho amb la CPU (A) queda descartat: triga més del doble que l'arxiu.

La mesura té dues rondes: A contra B, i després C contra B (més avall).

### Què es compara

Dues builds de producció de la mateixa app (`main`, 42784cf), amb un prototip que no s'ha fusionat.

- **A, navegador**: el worker descodifica el relleu z13 de la tessel·la i dels quatre costats, calcula
  pendent i orientació amb la finestra de Horn de l'app i pinta.
- **B, arxiu**: el worker llegeix d'un PMTiles de prova un byte per píxel (tram de pendent i
  orientació, PNG de grisos) i pinta amb el mateix codi. L'altitud surt del relleu z13 que el mapa ja
  ha baixat.

A i B pinten el mateix: els bytes de pendent i orientació de les 6 tessel·les són iguals, hi ha els
mateixos 145.824 píxels marcats (176.488 sense altitud) i, amb el relleu compartit, les dues captures
no difereixen en cap píxel. Al cas «relleu en fred» les captures es diferencien en 10.478 píxels en 2
nivells de 255 com a màxim, i dues passades de la mateixa build també.

### Condicions

- Vista: `#13.2/42.633/0.655` (Aneto), sense inclinació, 6 tessel·les z13. Filtre: N i NE, de 30 a
  45°, des de 2.200 m.
- Mòbil simulat: 390 x 844, DPR 3, CPU 4 cops més lenta. L'eina de Chrome no alenteix els workers
  (un bucle de prova: 405 ms sense i 453 ms amb), així que el worker del filtre espera 3 cops el
  temps que ha treballat després de cada tessel·la.
- Xarxa simulada: HTTP/2 local, 10 Mbit/s compartits i 100 ms per petició, sense memòria cau HTTP.
  El relleu (còpia local dels trossos de Mapterhorn) i l'arxiu passen per la mateixa xarxa.
- Temps: des d'afegir el filtre fins al segon fotograma amb les 6 tessel·les pintades, amb les
  captures comprovades.
- 10 parells per cas, per torns (AB, BA), un navegador alhora. AMD Ryzen 7 8840HS, 15 GB, Windows 11,
  endollat. Chromium de Playwright amb GPU. Cap altre agent; VS Code i Chrome oberts. CPU al 6 %
  abans de començar. Els temps d'A surten en dos grups (uns 2,3 s i 3,3 s), segurament per la
  freqüència del processador.

### Què es comparteix de veritat

El relleu es dibuixa amb el pendent i sense, i a zoom 13,2 l'ombrejat ja ha baixat les 6 tessel·les
z13 de la vista. El pendent llegeix els seus arxius de classes, que el filtre no fa servir. Per tant
els casos «amb pendent» i «sense pendent» són gairebé iguals: A només baixa les 10 tessel·les veïnes
i B només l'arxiu.

La spec suposava que sense pendent el navegador hauria de baixar tot el relleu. Per cobrir-ho hi ha
un tercer cas, «relleu en fred»: el filtre llegeix el relleu pel seu compte. Aquest cas va sense
condició d'altitud, perquè B no hagi de baixar cap relleu.

### Temps fins a la vista pintada

Mediana (mínim i màxim) de 10 passades.

| Cas | A, navegador | B, arxiu | A respecte de B | Baixat A / B | Peticions A / B |
| --- | --- | --- | --- | --- | --- |
| Amb pendent | 2,35 s (2,26 a 3,40) | 1,11 s (1,05 a 1,34) | +112 % | 1,60 / 0,65 MB | 10 / 7 |
| Sense pendent | 2,42 s (2,27 a 3,34) | 1,12 s (1,05 a 1,40) | +117 % | 1,60 / 0,65 MB | 10 / 7 |
| Relleu en fred | 5,65 s (5,20 a 6,29) | 1,02 s (0,97 a 1,23) | +451 % | 4,93 / 0,65 MB | 32 / 7 |

El càlcul pesa tant com la xarxa. El temps de feina del worker del filtre, sumant les 6 tessel·les i
abans d'alentir-lo, és de 335 ms a A i 120 ms a B (cas amb pendent). Multiplicat per 4, el d'A ja
passa del temps total de B: una xarxa més ràpida no canviaria el resultat en aquesta simulació.

### Fil principal (límit de 4 ms)

Tasca més llarga del fil principal mentre es pinta, mediana (mínim i màxim), amb traça de Chrome i la
CPU alentida.

| Cas | A | B |
| --- | --- | --- |
| Amb pendent | 43 ms (27 a 77) | 20 ms (17 a 48) |
| Sense pendent | 49 ms (25 a 83) | 27 ms (20 a 53) |
| Relleu en fred | 42 ms (29 a 57) | 27 ms (20 a 47) |

Les dues passen dels 4 ms. La tasca inclou el dibuix del mapa i la mesura no separa la part del
filtre, o sigui que SC-004 queda per mesurar a T007.

### Canviar el filtre amb les dades a la memòria

Cap de les dues baixa res. Mediana (mínim i màxim) fins a la vista repintada.

| Cas | A | B |
| --- | --- | --- |
| Amb pendent | 195 ms (164 a 279) | 217 ms (169 a 310) |
| Sense pendent | 195 ms (168 a 294) | 206 ms (180 a 287) |
| Relleu en fred | 203 ms (187 a 260) | 176 ms (152 a 257) |

És el mateix codi a les dues, i les diferències queden dins la dispersió.

### Vista inclinada: forçar el fons a z13

`#13.2/42.633/0.655/0/60`, amb el pendent activat, 3 passades. Per defecte, amb una font de filtre que
només té z13, MapLibre demana 6 tessel·les i el fons queda sense filtre. Amb
`setSourceTileLodParams(1, 10)` en demana 30.

| | Tessel·les | Baixat | Temps (mediana) |
| --- | --- | --- | --- |
| A, per defecte | 6 | 1,60 MB | 3,30 s |
| A, fons a z13 | 30 | 7,67 MB | 11,17 s |
| B, per defecte | 6 | 0,65 MB | 1,41 s |
| B, fons a z13 | 30 | 6,41 MB (3,60 de relleu i 2,81 d'arxiu) | 5,85 s |

Els temps d'A amb el fons forçat van de 8,05 a 11,21 s. B també baixa relleu, per a l'altitud de les
tessel·les llunyanes. A la vista provada, mirant al nord, el fons forçat canvia pocs píxels (4.629 de
3 milions): les cares N i NE queden d'esquena a la càmera.

### Què no s'ha mesurat

- Cap mòbil real en aquesta ronda.
- Els servidors reals: la latència, la memòria cau i la CDN de Mapterhorn i de R2.
- Un sol lloc, una sola vista plana i un sol filtre. El relleu d'aquí fa uns 160 KB per tessel·la, més
  que els 104 de la spec.
- Més d'un worker, o calcular a la GPU. Totes dues coses poden escurçar A.
- La mida final de l'arxiu. El de prova fa 89 KB per tessel·la en 30 tessel·les d'alta muntanya, i
  té un índex petit: un arxiu real pot demanar una o dues peticions més.

## SC-008, segona ronda: la GPU contra l'arxiu (2026-12-23)

### Què és C

Un fragment shader WebGL2 calcula tram de pendent, orientació i coincidència amb la finestra de Horn,
en un `OffscreenCanvas` dins del worker, i torna cada tessel·la com a `ImageBitmap` a una font raster.
Una capa pròpia de MapLibre (`custom`) no s'estén sobre el relleu 3D (no és a `LAYERS_TO_TEXTURES`,
`render_to_texture.ts`, 6.23.0).

Les altures es resten com a enters i el pendent es compara com a gradient al quadrat amb la tangent de
cada límit, sense `atan`. El relleu es descodifica sense conversió de color ni alfa premultiplicat.

C no baixa els veïns: fa servir les tessel·les z13 que el mapa ja té i les altres de la mateixa vista.

En aquesta ronda B també torna un `ImageBitmap` en lloc d'un PNG, perquè les dues tinguin el mateix
camí de sortida (B passa d'1,11 a 1,01 s).

### Correcció

Cada píxel de la GPU comparat amb el càlcul d'A, en 62 tessel·les (16,3 milions de píxels).

| Entrades | Tram de pendent | Orientació | Marcats | On |
| --- | --- | --- | --- | --- |
| Les mateixes (quatre veïns) | 0 | 0 | 0 | |
| Només les de la vista, 6 tessel·les | 2.954 | 1.578 | 269 | a la vora exterior d'1 px |
| Només les carregades, 62 tessel·les | 11.777 | 6.404 | 196 | a la vora exterior d'1 px |

Amb les mateixes dades no hi ha cap diferència, tampoc a 30, 35, 40 i 45°. Sense un veí, la vora repeteix
el píxel del costat i s'equivoca: fins a 16° lluny del límit més proper a les 6 tessel·les i 22° a les
62. Cap píxel de l'interior canvia.

**La vora queda fora de pantalla a la vista plana, però no a la inclinada.** A la vista plana C i B
tenen els mateixos píxels de pantalla (l'única diferència en algunes captures és l'etiqueta
d'atribució oberta). A la vista inclinada per defecte difereixen 52 píxels, a la vora llunyana del bloc
pintat. El prototip no torna a pintar quan arriba un veí: la versió real ho ha de fer, o en moure el
mapa la vora equivocada entraria a la pantalla (FR-002).

### Temps

Mateixes condicions, 10 parells per cas, per torns (C B B C). Mediana (mínim i màxim).

| Cas | C, GPU | B, arxiu | C respecte de B | Baixat C / B | Peticions C / B |
| --- | --- | --- | --- | --- | --- |
| Amb pendent | 0,24 s (0,22 a 0,82) | 1,01 s (1,00 a 1,03) | -77 % | 0 / 0,65 MB | 0 / 7 |
| Sense pendent | 0,25 s (0,25 a 0,30) | 1,03 s (1,01 a 1,05) | -75 % | 0 / 0,65 MB | 0 / 7 |
| Relleu en fred | 1,46 s (1,42 a 1,48) | 0,94 s (0,91 a 0,96) | +56 % | 0,99 / 0,65 MB | 8 / 7 |

El primer cop que un navegador compila el shader, C triga més. Amb un navegador nou a cada passada i
sense memòria cau de shaders (cas amb pendent, 10 parells): C 0,85 s i B 1,02 s de mediana.

| Cas | Tasca més llarga C / B | Canviar el filtre C / B |
| --- | --- | --- |
| Amb pendent | 19 / 26 ms | 32 / 80 ms |
| Sense pendent | 21 / 25 ms | 33 / 76 ms |
| Relleu en fred | 23 / 21 ms | 38 / 79 ms |

Canviar el filtre no baixa res a cap de les dues. Les tasques del fil principal continuen passant dels
4 ms i inclouen el dibuix del mapa.

Vista inclinada, 3 passades:

| | Tessel·les | Baixat C / B | Temps C / B (mediana) |
| --- | --- | --- | --- |
| Per defecte | 6 | 0 / 0,65 MB | 0,24 / 1,02 s |
| Fons a z13 | 30 | 3,57 / 6,41 MB | 3,24 / 5,52 s |

### El que aquesta ronda no prova

- **Cap mòbil** (es mesura a l'apartat següent). La CPU alentida no alenteix la GPU, i la d'aquest ordinador (AMD Radeon 780M) no és la
  d'un mòbil. El temps de C no és cap prova per a un telèfon, ni ho és la precisió del seu shader.
- Quan C té el relleu en fred, l'arxiu guanya. A zoom 14 i més, l'ombrejat baixa z14 o z15 i el z13
  que necessita el filtre pot no ser a la memòria. No s'ha mesurat.
- Tornar a pintar en arribar un veí, la memòria de les textures (1 MB per tessel·la) i un navegador
  sense WebGL2 en un worker.

Hi ha una pàgina de prova per a un mòbil (fora del repo): posa el filtre 5 cops amb C i 5 amb B, mostra
les medianes, el navegador i la GPU, i compara al mateix aparell els píxels de la GPU amb els de la CPU.


### En dos mòbils reals (2026-12-23)

L'Alex ha obert la pàgina als dos aparells, per la Wi-Fi de casa i amb el servidor de prova limitat a
10 Mbit/s i 100 ms per petició. Mateixa vista i mateix filtre, amb el relleu ja carregat, 5 passades de
cada via.

| Aparell | C, GPU (mediana, mín. a màx.) | B, arxiu | Canviar el filtre C / B |
| --- | --- | --- | --- |
| iPhone 13, Safari 26.6 | 0,15 s (0,14 a 0,32) | 0,98 s (0,96 a 1,08) | 43 / 67 ms |
| OPPO Reno 13 Pro 5G, Chrome 159, Mali-G615 | 0,50 s (0,37 a 0,55) | 1,70 s (1,38 a 1,79) | 47 / 113 ms |

Amb les mateixes dades, la GPU de tots dos dona els mateixos píxels que la seva CPU: cap de diferent en
tram de pendent, orientació ni marcats a les 6 tessel·les. Sense els veïns, les diferències de la vora
són les mateixes que a l'ordinador (2.954, 1.578 i 269 píxels).

No prova un mòbil més senzill, el relleu en fred, la vista inclinada, la bateria ni la memòria.

## T004: la capa pintada (2026-12-23)

Build de producció, Chromium amb la GPU d'aquest ordinador (AMD Radeon 780M), dades reals, Aneto,
vista plana. Mòbil simulat de 390 x 844 i DPR 3, amb la mateixa GPU: no és cap mesura d'un telèfon.

| Vista i zoom | Activar fins a l'última tessel·la | Canviar el filtre | Relleu baixat en activar |
| --- | --- | --- | --- |
| 1440, 13,3 | 238 ms | 38 ms | 0 |
| 1440, 15,2 | 108 ms | 40 ms | 0 |
| 1440, 16,5 | 181 ms | 78 ms | 0 |
| 390, 13,3 | 88 ms | 20 ms | 0 |
| 390, 15,2 | 89 ms | 21 ms | 0 |
| 390, 16,5 | 211 ms | 31 ms | 1 petició, 153 KB |

Una passada per cas. Passat el zoom 13 el filtre necessita el relleu z13: quan el mapa no el té a la
memòria, el baixa (una tessel·la, uns 150 KB, al cas mesurat).

**SC-001**: 200 punts a 20 llocs dels Pirineus i els Alps, 3 filtres. El píxel pintat i la lectura
del punt coincideixen en les 600 comparacions (103 marcades, 25 a menys de 0,5° d'un límit), amb els
quatre veïns carregats. **SC-005**: canviar el filtre no fa cap petició (e2e).

No mesurat en aquesta ronda: SC-003 en un iPhone 13 amb la capa real (el prototip hi donava 43 ms) i
SC-004. SC-004 és a la secció següent.

## T007: temps i fil principal (2026-12-25)

Build de proves, Chromium amb la GPU d'aquest ordinador (AMD Radeon 780M), relleu real, Aneto. La
finestra de mòbil és de 390 x 844 i DPR 3 amb la mateixa GPU: no és cap mesura d'un telèfon.

**Canviar el filtre** (SC-003): deu canvis del límit de pendent, del toc a l'últim redibuix del mapa.

| Finestra | CPU | Mediana | Pitjor |
| --- | --- | ---: | ---: |
| 1440 | normal | 28 ms | 87 ms |
| 1440 | 4 vegades més lenta | 123 ms | 128 ms |
| 390 | normal | 22 ms | 147 ms |
| 390 | 4 vegades més lenta | 112 ms | 157 ms |

A l'escriptori SC-003 es compleix (200 ms). A l'iPhone 13 no s'ha mesurat amb la capa real.

**Fil principal** (SC-004): l'estona seguida més llarga del codi del filtre en cada canvi, amb el
perfil de Chrome a 0,1 ms. Compta el fitxer de la capa i el que crida, no el panell ni el dibuix del
mapa.

| Finestra | CPU | Mediana | Pitjor |
| --- | --- | ---: | ---: |
| 1440 | normal | 2,3 ms | 3,1 ms |
| 1440 | 4 vegades més lenta | 12,8 ms | 14,7 ms |
| 390 | normal | 1,2 ms | 1,9 ms |
| 390 | 4 vegades més lenta | 5,3 ms | 12,3 ms |

Els 4 ms es compleixen en aquest ordinador i **no es compleixen** amb la CPU alentida.

**Òrbita** (SC-004): quatre voltes de 4 s amb el filtre i quatre sense, alternades, a 60° d'inclinació
i sense límit de fotogrames.

| Finestra | Sense filtre | Amb filtre | Canvi |
| --- | ---: | ---: | ---: |
| 1440 | 302,5 fps | 268,5 fps | -11,2 % |
| 390 | 374 fps | 337 fps | -9,9 % |

El límit és un 10 %: a 1440 **no es compleix** per poc. Són xifres molt per sobre dels 60 Hz d'una
pantalla, i les voltes amb filtre van de 255 a 300 fps, o sigui que la diferència no és precisa.

**SC-007**: hi ha un test que llegeix tot el text de la pàgina i el que es diu en veu alta, amb el
panell obert a les tres parts, amb «Flat» i amb el filtre plegat.

### Després de no copiar l'alçada dues vegades (#219, 2026-12-25)

A cada canvi del filtre, la pàgina tornava a enviar al worker l'alçada de cada tessel·la i preguntava
al mapa dues vegades per tessel·la quines eren a la vista. Ara l'alçada d'una tessel·la pintada
s'envia un sol cop, i si el worker l'ha descartada per fer lloc, la torna a demanar. La de les veïnes
de fora de la vista encara es copia a cada canvi, i en una vista molt gran no s'hi guanya res. La vista es guarda fins que el mapa es mou.
Mateix ordinador i mateix mètode que a dalt. La columna d'abans s'ha tornat a mesurar el mateix dia.

| Finestra | CPU | Abans, mediana i pitjor | Ara, mediana i pitjor |
| --- | --- | ---: | ---: |
| 1440 | normal | 4,6 i 6,8 ms | 0,7 i 3,5 ms |
| 1440 | 4 vegades més lenta | 20,1 i 23,8 ms | 2,2 i 3,5 ms |
| 390 | normal | 1,8 i 2,9 ms | 0,6 i 1,2 ms |
| 390 | 4 vegades més lenta | 9,1 i 13,7 ms | 1,7 i 3,6 ms |

Els 4 ms es compleixen en els quatre casos. Amb la CPU alentida, l'últim redibuix baixa de 153 a
115 ms de mediana a 1440 i de 101 a 85 a 390.

| Finestra | Òrbita sense filtre | Òrbita amb filtre | Canvi |
| --- | ---: | ---: | ---: |
| 1440 | 246 fps | 240 fps | -2,4 % |
| 390 | 320 fps | 296 fps | -7,5 % |

L'òrbita compleix el 10 %. Les voltes varien fins a 26 fps entre elles, més que la diferència a 1440.
Falta mesurar SC-003 a l'iPhone 13 amb la capa real.

## El filtre de lluny, de z10 a z12, contra z13 (#331, 2026-12-27)

`pnpm validate:filter-far`, uns 40 s. Dues tessel·les z10: Chamonix (10/531/364) i la Vall Fosca
(10/514/378). Les classes surten dels arxius construïts, l'altitud de z10 a z12 de `planet.pmtiles`
i la referència és el filtre **segons el relleu de z13** sobre els píxels que hi ha sota de cada
píxel llunyà. No és una comparació amb el terreny real: les classes són el màxim del mateix pendent
de z13 que fa de referència, i el 0,00 % prova que els píxels estan alineats, no que el terreny no
sigui més dret. L'script llegeix sempre les tessel·les veïnes; l'app no sempre les té.

**stdout | validation/filter-far.validation.ts > the far filter against the z13 ground under it**



**Chamonix**

| Filtre | Zoom | Marcats amb terreny al màxim o més | Compleixen i no es marquen | Marcats sense cap terreny que compleixi |
|---|---|---|---|---|
| 30–45° (per defecte) | z10 | 0,00 % | 50,74 % | 0,00 % |
| 30–45° (per defecte) | z11 | 0,00 % | 37,33 % | 0,00 % |
| 30–45° (per defecte) | z12 | 0,00 % | 20,00 % | 0,00 % |
| 30–35° | z10 | 0,00 % | 82,18 % | 0,00 % |
| 30–35° | z11 | 0,00 % | 69,09 % | 0,00 % |
| 30–35° | z12 | 0,00 % | 44,36 % | 0,00 % |
| Menys de 30° | z10 | 0,00 % | 69,17 % | 0,00 % |
| Menys de 30° | z11 | 0,00 % | 48,06 % | 0,00 % |
| Menys de 30° | z12 | 0,00 % | 23,16 % | 0,00 % |
| 20° i més | z10 | - | 11,42 % | 0,01 % |
| 20° i més | z11 | - | 11,04 % | 0,05 % |
| 20° i més | z12 | - | 6,84 % | 0,27 % |
| 45° i més | z10 | - | 0,00 % | 0,00 % |
| 45° i més | z11 | - | 0,00 % | 0,00 % |
| 45° i més | z12 | - | 0,00 % | 0,00 % |
| 50° i més | z10 | - | 0,00 % | 21,11 % |
| 50° i més | z11 | - | 0,00 % | 24,53 % |
| 50° i més | z12 | - | 0,00 % | 27,96 % |
| 30–45°, N NE NW | z10 | 0,00 % | 64,27 % | 3,59 % |
| 30–45°, N NE NW | z11 | 0,00 % | 47,61 % | 2,81 % |
| 30–45°, N NE NW | z12 | 0,00 % | 25,87 % | 1,94 % |

**Vall Fosca**

| Filtre | Zoom | Marcats amb terreny al màxim o més | Compleixen i no es marquen | Marcats sense cap terreny que compleixi |
|---|---|---|---|---|
| 30–45° (per defecte) | z10 | 0,00 % | 26,89 % | 0,00 % |
| 30–45° (per defecte) | z11 | 0,00 % | 18,43 % | 0,00 % |
| 30–45° (per defecte) | z12 | 0,00 % | 9,43 % | 0,00 % |
| 30–35° | z10 | 0,00 % | 71,57 % | 0,00 % |
| 30–35° | z11 | 0,00 % | 59,02 % | 0,00 % |
| 30–35° | z12 | 0,00 % | 36,66 % | 0,00 % |
| Menys de 30° | z10 | 0,00 % | 61,03 % | 0,00 % |
| Menys de 30° | z11 | 0,00 % | 40,42 % | 0,00 % |
| Menys de 30° | z12 | 0,00 % | 18,81 % | 0,00 % |
| 20° i més | z10 | - | 19,03 % | 0,00 % |
| 20° i més | z11 | - | 16,46 % | 0,04 % |
| 20° i més | z12 | - | 9,20 % | 0,27 % |
| 45° i més | z10 | - | 0,00 % | 0,00 % |
| 45° i més | z11 | - | 0,00 % | 0,00 % |
| 45° i més | z12 | - | 0,00 % | 0,00 % |
| 50° i més | z10 | - | 0,00 % | 40,74 % |
| 50° i més | z11 | - | 0,00 % | 44,08 % |
| 50° i més | z12 | - | 0,00 % | 46,84 % |
| 30–45°, N NE NW | z10 | 0,00 % | 49,71 % | 2,99 % |
| 30–45°, N NE NW | z11 | 0,00 % | 32,79 % | 2,01 % |
| 30–45°, N NE NW | z12 | 0,00 % | 15,84 % | 1,19 % |

- Segons el relleu de z13, cap píxel marcat amaga terreny al màxim o més, i amb 45° i 50° no
  queda res sense marcar.
- «50° i més» marca tota la classe de 45: entre el 21 % i el 47 % dels píxels marcats no tenen 50° a
  sota.
- El que compleix i no es marca és molt amb un màxim: un píxel de z10 cobreix 64 píxels de z13 i
  n'hi ha prou d'un al màxim o més per deixar-lo fora. Amb un mínim de 20° en falta entre el 7 % i
  el 19 %.
- Els màxims per sota de 30° no es pinten de lluny. La primera mesura de la mateixa targeta, amb el
  pendent gruixut i les dues zones juntes, donava que a z10 el 71 % del que marcava «Flat» tenia
  terreny de 5° o més, i el 37 % del que marcava «menys de 25°» en tenia de 25° o més.
- Forats: `reduceTile` omple amb classe 0 un fill que no existeix. Als set arxius construïts no
  falta cap tessel·la z13 sota cap tessel·la z10, z11 o z12 (mirat als directoris, només lectura).
