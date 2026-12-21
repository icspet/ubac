# ADR-0002: Pendent precalculat en arxius PMTiles estàtics

## Estat

Acceptat, 2026-12-18.

## Context

Calcular el pendent al navegador demanava de 14 a 98 peticions, de 2 a 15 MB i de 0,18 a 6,4 s de CPU per tessel·la, i tota la càrrega queia sobre el servidor gratuït de Mapterhorn.

## Decisió

`packages/slope-build` calcula les classes una vegada i les desa en un arxiu PMTiles per regió. El navegador només en llegeix trossos amb peticions de rang. Els nivells allunyats guarden la classe més alta de cada píxel.

## Conseqüències

- Una tessel·la és una petició de 48 a 63 KB i es descodifica en 2 a 5 ms.
- No cal cap servidor propi: n'hi ha prou amb un allotjament de fitxers que accepti peticions de rang. La previsió és Cloudflare R2 (#66).
- Els arxius guarden la classe i no els graus. Per als graus exactes d'un punt, la fitxa llegeix el model del terreny.
- On no hi ha arxiu, el mapa diu «No slope data here yet». Un buit no s'ha de llegir com a terreny pla.
- Cal tornar a construir quan la font canvia (#137).

## Alternatives descartades

- Càlcul al navegador, pels números de dalt.
- Un servidor de tessel·les: cost i manteniment sense cap avantatge.

## Referències

Spec 001, decisions 9 a 11.
