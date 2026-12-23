# Implementation Plan: Filtre del terreny

**Branch**: una per targeta | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Resum

El filtre i les zones planes es llegeixen d'arxius amb el pendent i l'orientació de cada píxel de z13,
i un worker els pinta. **Canviat el 2026-12-23** per la mesura de T001 (`validation.md`): calcular-ho
al navegador tarda més del doble que llegir un arxiu, i la regla de l'Alex és guardar arxius si el
navegador és més lent. Dues targetes: el filtre (#156) i les zones planes (#174).

## Constitució

- **I**: el vel no és verd ni càlid i no diu que res sigui recomanable. La nota i l'enllaç al butlletí es veuen sempre que el filtre és actiu. Revisió d'Opus.
- **II**: el to i la trama es trien amb una maqueta que l'Alex aprova abans de construir la interfície.
- **V**: descodificar i pintar es fa al worker, amb un màxim de 4 ms per tasca al fil principal.
- **VII**: cap dependència nova. Hi ha arxius nous perquè SC-008 no es compleix sense.

## Decisions tècniques

1. **Arxius nous.** Per píxel de z13, el tram de pendent (els límits fixos de la spec) i l'orientació
   en vuit sectors. A #156 es van estimar en uns 3,5 GB, partits per no passar de 200 MB. El format i la
   mida real es tanquen abans de construir-los. Es construeixen amb la mateixa finestra de Horn que les
   classes de pendent, i un test comprova que coincideixen a 30, 35, 40 i 45° (FR-002).
2. **Un worker.** Llegeix la tessel·la de l'arxiu i pinta el filtre i les zones planes. Canviar el
   filtre torna a pintar des del que hi ha desat, sense baixar res.
3. **Orientació.** Surt del gradient de la finestra de Horn, cap avall, i es calcula en construir
   l'arxiu. Per sota de 5° no hi ha orientació.
4. **Els graus manen.** L'arxiu desa trams, no graus. Amb els graus interpolats de #170, el filtre i el
   color poden no coincidir a tocar d'un llindar: cal resoldre-ho abans de fusionar #170 amb el filtre.
5. **Altitud.** No va a l'arxiu. Surt del relleu z13 que el mapa ja baixa per dibuixar l'ombrejat.
6. **Dibuix.** Una capa pròpia per sobre del pendent i per sota dels noms, amb un vel semitransparent i una vora. L'Alex vol opacs els colors del pendent; el vel ha de deixar-los llegir (FR-005).
7. **Estat i enllaç.** Un objecte pur amb una sola funció per escriure'l i llegir-lo, a `localStorage` i a l'enllaç. El format es posa d'acord amb #155. Un valor dolent vol dir cap filtre.
8. **Quatre estats.** Carregant, sense dades, error i cap coincidència surten del recompte que el worker torna per a cada tessel·la de la vista.
9. **Vista inclinada.** Per defecte el fons queda sense filtre. Forçar-lo a z13 passa de 6 a 30
   tessel·les i multiplica el temps per quatre a la vista mesurada: per ara no es força, i la interfície
   no pot fer creure que al fons no hi ha terreny que compleixi.

## Risc i com es desfà

- **Pantalla petita**: a zoom 13 un mòbil veu pocs quilòmetres. Si a l'Alex li queda curt, es mesura zoom 12.
- **Desfer-ho**: el filtre és una capa i un panell a part. Es desfà revertint la PR.
