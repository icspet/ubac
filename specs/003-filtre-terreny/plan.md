# Implementation Plan: Filtre del terreny

**Branch**: una per targeta | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Resum

Un worker llegeix el relleu z13 i pinta el filtre i les zones planes. És el mateix que farà servir el pendent de prop (spec 005). Dues targetes: el filtre (#156) i les zones planes (#174). No espera #170: la primera versió fa servir els graus de cada píxel de z13, que són els que avui pinten el color i llegeix la fitxa. Quan arribi #170, el filtre passarà als graus interpolats a la mateixa PR.

## Constitució

- **I**: el vel no és verd ni càlid i no diu que res sigui recomanable. La nota i l'enllaç al butlletí es veuen sempre que el filtre és actiu. Revisió d'Opus.
- **II**: el to i la trama es trien amb una maqueta que l'Alex aprova abans de construir la interfície.
- **V**: tot el càlcul es fa al worker, amb un màxim de 4 ms per tasca al fil principal.
- **VII**: cap dependència ni cap arxiu nou, si SC-008 es compleix.

## Decisions tècniques

1. **Primer es mesura.** T001 compara el navegador amb un arxiu de prova (SC-008) abans de fer la interfície. Si el navegador perd, el pla es canvia: arxius amb pendent i orientació, uns 3,5 GB, partits per no passar de 200 MB.
2. **Un sol càlcul.** El worker desa per tessel·la els graus i l'orientació, i d'aquí surten el pendent, el filtre i les zones planes. Canviar el filtre torna a pintar des del que hi ha desat, sense baixar res.
3. **Orientació.** Surt del gradient de la mateixa finestra de Horn que el pendent, cap avall. No es fa la mitjana d'angles: s'interpolen les dues components del gradient i després es calcula l'angle. Per sota de 5° no hi ha orientació.
4. **Els graus manen.** Amb #170, els graus del filtre seran els interpolats de la spec 005, no els del gradient interpolat. Si no, el filtre i el color podrien no coincidir a tocar d'un llindar.
5. **Altitud.** Surt del mateix relleu z13, interpolada igual.
6. **Dibuix.** Una capa pròpia per sobre del pendent i per sota dels noms, amb un vel semitransparent i una vora. L'Alex vol opacs els colors del pendent; el vel ha de deixar-los llegir (FR-005).
7. **Estat i enllaç.** Un objecte pur amb una sola funció per escriure'l i llegir-lo, a `localStorage` i a l'enllaç. El format es posa d'acord amb #155. Un valor dolent vol dir cap filtre.
8. **Quatre estats.** Carregant, sense dades, error i cap coincidència surten del recompte que el worker torna per a cada tessel·la de la vista.

## Risc i com es desfà

- **Pantalla petita**: a zoom 13 un mòbil veu pocs quilòmetres. Si a l'Alex li queda curt, es mesura zoom 12.
- **Desfer-ho**: el filtre és una capa i un panell a part. Es desfà revertint la PR.
