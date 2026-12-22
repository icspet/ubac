# Validació: obrir un GPX (targeta #161, T001 a T005)

2026-12-22, a l'ordinador de l'Alex (Windows 11), amb la compilació de producció, les dades reals i la GPU. El «mòbil» és Chromium a 390 × 844 amb el fil principal 4 vegades més lent: no és cap iPhone.

## SC-001: temps fins que es veu la línia

GPX inventat de 10.000 punts, des que es tria el fitxer fins al primer fotograma amb la línia, amb `prefers-reduced-motion` (sense vol). Tres obertures.

| | Mesures (ms) | Mediana | Llindar |
|---|---|---|---|
| Escriptori | 351, 193, 190 | 193 | 1.000 |
| Mòbil simulat | 850, 865, 791 | 850 | 2.000 |

El fre de CPU de Chromium no alenteix el worker que llegeix el fitxer. Falta la prova a l'iPhone 13.

## SC-004: fluïdesa

Òrbita de 90° amb el pendent activat, amb la línia de 10.000 punts i sense, alternades. Pèrdua de fotogrames, mediana de cada tanda.

| | Tandes | Pèrdua |
|---|---|---|
| Escriptori | 3 parells de 5 s: 46,0 a 47,0 fps sense, 44,3 a 45,5 amb | 1,9 % |
| Mòbil simulat | tres tandes de 5 parells de 4 s | 11,6 %, 5,2 % i 4,1 % |

El mòbil simulat té molt soroll (una tanda passa del 10 %); la mediana de les tres és 5,2 %. Una primera tanda més curta, amb 3 parells, va donar 30,8 % amb valors sense línia d'entre 36,8 i 54,4 fps, i es va descartar per inestable.

## SC-006: pes

`pnpm build && pnpm perf:budget`, abans (`main`, 2d01cea) i després:

| | Abans | Després |
|---|---|---|
| JS total (gzip) | 350,3 KB | 357,0 KB |
| CSS total (gzip) | 13,6 KB | 14,0 KB |
| JS de la càrrega inicial (gzip, segons Vite) | 362,81 KB | 364,24 KB |

La feature afegeix 6,7 KB de JS i 0,4 KB de CSS. El codi de la línia (`trackCode`, 3,39 KB, i el worker) es carrega amb el primer fitxer, i un test e2e ho comprova.

## SC-002 i SC-005

`apps/web/e2e/track.spec.ts`: cap petició, capçalera, missatge de consola ni enllaç porta el nom, les coordenades, l'hora o el nom del fitxer; els fitxers dolents (buit, tallat, no XML, binari, només punts, entitat externa i 50 MB) deixen el mapa i la línia anterior. Els tests unitaris passen deu fitxers hostils de gairebé 20 MB pel lector: el més lent triga 263 ms.
