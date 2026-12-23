# Validació: filtre del terreny

## SC-008: navegador o arxiu (T001, 2026-12-23)

**Decisió: es guarden arxius.** Al mòbil simulat, calcular el filtre al navegador tarda més del doble
que llegir-lo d'un arxiu de prova, amb el pendent activat i sense. La regla era més d'un 10 %. Els
10 parells de cada cas donen el mateix sentit i els intervals no es toquen.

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

- Cap mòbil real.
- Els servidors reals: la latència, la memòria cau i la CDN de Mapterhorn i de R2.
- Un sol lloc, una sola vista plana i un sol filtre. El relleu d'aquí fa uns 160 KB per tessel·la, més
  que els 104 de la spec.
- Més d'un worker, o calcular a la GPU. Totes dues coses poden escurçar A.
- La mida final de l'arxiu. El de prova fa 89 KB per tessel·la en 30 tessel·les d'alta muntanya, i
  té un índex petit: un arxiu real pot demanar una o dues peticions més.
