# Implementation Plan: Filtre del terreny

**Branch**: una per targeta | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Resum

Un worker llegeix el relleu z13 que el mapa ja té i pinta el filtre amb la GPU (WebGL2). Les zones
planes són un preset del filtre (#174). **Decidit el 2026-12-23** (`validation.md`, T001): la GPU pinta el mateix que la CPU i, amb el
relleu a la memòria, és unes quatre vegades més ràpida que llegir un arxiu; dos mòbils reals ho
confirmen. Calcular-ho amb la CPU i construir arxius queden descartats. Dues targetes: el filtre (#156)
i les zones planes (#174).

## Constitució

- **I**: el vel no és verd ni càlid i no diu que res sigui recomanable. La nota i l'enllaç al butlletí es veuen sempre que el filtre és actiu. Revisió d'Opus.
- **II**: el to i la vora s'han triat amb un prototip al mapa que l'Alex ha aprovat (#264).
- **V**: tot el càlcul es fa al worker, amb un màxim de 4 ms per tasca al fil principal.
- **VII**: cap dependència ni cap arxiu nou.

## Decisions tècniques

1. **Mesurat en mòbils.** La pàgina de prova de T001 s'ha passat en un iPhone 13 i un OPPO Reno 13 Pro 5G
   abans de construir la capa.
2. **Un sol càlcul.** Un fragment shader en un `OffscreenCanvas` del worker treu tram de pendent,
   orientació i coincidència, i d'aquí surt el filtre, també quan marca les zones planes. Un test compara els seus
   píxels amb els de la CPU a 30, 35, 40 i 45° (FR-002).
3. **Orientació.** Surt del gradient de la mateixa finestra de Horn que el pendent, cap avall. Per sota
   de 5° no hi ha orientació.
4. **Veïns.** No es baixen els de fora de la vista: es fan servir els que hi ha a la memòria, i la
   tessel·la es torna a pintar quan n'arriba un. Els que són a la vista s'esperen, perquè ja es llegeixen
   per pintar-los, i així no es veu cap costura entre tessel·les. Sense això la vora d'1 px és equivocada, i amb un màxim de pendent no es marca (#174). Cada tessel·la es pinta només a z13, a
   1024 px, i el mapa l'estira fins a zoom 17 (#264): el zoom no demana cap pintada nova. La vora és
   d'un píxel pintat, és a dir d'una amplada fixa sobre el terreny (uns 0,5 px de pantalla a zoom 13 i
   8 a zoom 17). En un mòbil girat i estret (720 x 500 o menys) no hi ha lloc per als dos panells.
   Mentre es dibuixa, el filtre queda en suspens (ni marca ni fila, el valor es guarda): el
   desplegable diu «Relief», que és el que es pinta, i «Filter» no es pot triar. En acabar torna
   plegat. Amb una línia
   acabada o un GPX, el panell de la línia s'amaga i el filtre plegat diu l'avís de la línia al costat
   de la seva nota. Amb #170, els graus del filtre han de ser els interpolats de la spec 005.
5. **Altitud.** Surt del mateix relleu z13; per sota de z13 (#331), del relleu del zoom de la tessel·la.
6. **Dibuix.** Una capa pròpia sota les línies i els noms, amb un vel blau semitransparent i una vora.
   Només es mostra a la vista «Filter» (#264), sobre el relleu gris. Es va descartar una vora per nivell
   de zoom amb les opacitats animades: sobre el relleu 3D cada canvi d'opacitat torna a dibuixar el
   terreny a cada fotograma, i calien cinc fonts.
7. **Estat i enllaç.** Un objecte pur amb una sola funció per escriure'l i llegir-lo, a `localStorage` i a l'enllaç. El format es posa d'acord amb #155. Un valor dolent vol dir cap filtre.
8. **Quatre estats.** Carregant, sense dades, error i cap coincidència surten del recompte que el worker torna per a cada tessel·la de la vista.
9. **Vista inclinada.** El fons es pinta des de z10 com a estimació (#331); més enllà, i més enllà de
   z13 amb un màxim per sota de 30°, queda sense filtre i la interfície ho diu. Forçar-lo a z13 passava
   de 6 a 30 tessel·les i, amb la GPU, de 0,24 a 3,24 s a la vista mesurada: no es força.

## Reserva: arxius

Descartats per la mesura als mòbils. Si més endavant la GPU falla en aparells que calgui cobrir, el pendent i l'orientació de cada píxel de z13 es guarden en arxius
(uns 3,5 GB a l'estimació de #156, partits per no passar del límit d'aleshores, 200 MB; des del 2026-12-28 són 512) i un worker els pintaria. L'altitud
continua sortint del relleu. L'arxiu desa trams i no graus, i caldria resoldre com coincideix amb els
graus interpolats de #170.

## Risc i com es desfà

- **Pantalla petita**: a zoom 13 un mòbil veu pocs quilòmetres. Des de #331 es veu des de zoom 10.
- **Desfer-ho**: el filtre és una capa i un panell a part. Es desfà revertint la PR.
