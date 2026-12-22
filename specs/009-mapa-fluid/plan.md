# Plan: Mapa fluid

- `packages/map-engine/src/reveal/`: quan s'amaguen i es mostren els colors (`reveal.ts`), la fosa sobre una còpia del llenç (`crossfade.ts`) i quines tessel·les demanarà un vol (`destination.ts`, càlcul sobre terreny pla: MapLibre no diu les d'una càmera que encara no té).
- `apps/web/src/ui/useReveal.ts`: cada llegenda de color diu quines capes i quina font té.
- Les tessel·les de pendent es guarden en memòria (4 MB), com ja es feia amb les del relleu, perquè les llegides per avançat serveixin.
- Per avançat només es llegeixen les 8 tessel·les del centre del destí. Demanar-les totes, amb una connexió lenta, endarreria les primeres de pendent uns 4,5 s.
- El relleu nítid té capa i font pròpies, visibles només amb el mapa quiet. Canviar la font de l'ombrejat de sempre feia més lents Elevation (de 143 a 500 ms) i el primer vol (uns 0,4 s).
- `packages/map-engine/src/relief/sharp-relief.ts`: un segon ombrejat amb `tileSize: 256` que substitueix el gruixut quan el mapa és quiet.
- Entrada a Avalanche: la traça diu que el primer cop el fil principal espera la compilació dels shaders de WebGL (`getProgramParameter`, 87 ms) i el procés de la GPU compila els de la interfície (~290 ms). Treure i tornar a afegir les capes a cada entrada hi afegia feina; ara només s'amaguen.

## Mesures

Producció (`vite preview`) en una AMD Radeon 780M, finestra de 1280x750 a 1,5 píxels per píxel, càrrega del processador entre el 2 i l'11 % abans de cada sèrie. "Complet": totes les tessel·les de la vista i la fosa acabada. "Pitjor": el fotograma més llarg.

Canvi de vista, velocitat plena (ms, complet / pitjor):

| Vista | Abans | Després |
|---|---|---|
| Slope, primer i segon cop | 139/42 i 12/34 | 470/259 i 350/20 |
| Elevation, primer i segon cop | 83/436 i 84/139 | 439/190 i 414/31 |
| Avalanche, primer i segon cop | 545/397 i 347/30 | 929/220 i 652/30 |

El "després" inclou la fosa de 300 ms. Abans els colors entraven en 11 a 15 passos; ara en un.

Vols des d'Europa, velocitat plena: complet entre 2,4 i 3,1 s abans i entre 2,7 i 2,9 s ara. Abans els colors començaven a l'1,1 a 1,6 s i s'omplien en 9 a 26 passos; ara surten tots en arribar (2,4 s). Pitjor fotograma ara: 24 a 88 ms, amb un de 258. Primera visita: 10 a 12 MB abans, 15 a 19 ara (el relleu nítid).

Vols amb 4 Mbit/s i 150 ms de latència, primera visita (s, complet abans i ara): Slope Pirineus 13,4 i 13,1; Slope Chamonix 14,0 i 14,1; Elevation Pirineus 12,6 i 12,3; Elevation Chamonix 13,5 i 13,2. Segona visita: 2,4 abans i 2,7 ara. Primer color de Slope: 4,7 a 5,2 s abans, 4,4 a 5,2 ara. Aquestes xifres són d'abans de corregir la transició de l'ombrejat, que no canvia què es demana.

Aquestes mesures són amb el contrast anterior (0,38); pujar-lo a 0,55 no canvia què es demana ni què es dibuixa.

Encallada en tornar a entrar a Avalanche: de tant en tant un sol fotograma de 300 a 500 ms. La traça mostra una única ordre de WebGL de 499 ms al procés de la GPU amb el fil principal aturat. També passa a `main`. Amb moviment reduït és més freqüent: 1 de 5 entrades a `main` i 3 de 5 ara, una mostra massa petita per dir si hi ha diferència. No s'ha resolt.


Repartiment a la CI: els vuit trossos de navegador anaven de 137 a 881 s a `main` i de 200 a 620 s amb `fullyParallel`. A la mateixa passada, quatre tests van passar al segon intent (`layer-toggle`, `profile` i dos de `search`); l'última passada de `main` no en tenia cap.
