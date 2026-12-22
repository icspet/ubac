# Implementation Plan: Obrir un GPX i veure'l en 3D

**Branch**: una per targeta | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Resum

L'usuari tria un GPX, un worker el llegeix i el mapa dibuixa la línia sobre el relleu. Una segona PR hi afegeix els números, el perfil i el retall. No hi ha servidor, ni dades noves, ni dependències noves.

## Constitució

- **I**: la nota «A recorded track says where someone went, not that it can be skied today.» es veu sempre que hi ha una línia oberta, també amb el panell plegat al mòbil. Les PR passen per una revisió d'Opus, perquè porten text de seguretat i llegeixen un fitxer que no controlem.
- **II**: colors dels tokens, ni càlids ni verds. Captures de referència a 1440 i a 390.
- **IV**: el lector, el resum i el retall són funcions pures amb tests a `packages/map-engine/src/track/`.
- **V**: llegir el fitxer i calcular els números es fa en un worker. Tot el codi de la línia es carrega en obrir el primer fitxer.
- **VI**: cap petició nova amb dades del fitxer. Les altituds del relleu surten de les tessel·les que ja llegeix la lectura del punt.
- **VII**: cap dependència nova.

## Decisions tècniques

1. **Lector propi, sense `DOMParser`.** `DOMParser` no existeix als workers, i al fil principal un fitxer gran el bloquejaria. El lector recorre el text un sol cop i només mira `trk`, `trkseg`, `trkpt`, `rte`, `rtept`, `ele` i el `name` de la pista o de la ruta. Accepta prefixos d'espai de noms, comentaris i CDATA. Desxifra les cinc entitats d'XML i les numèriques. No expandeix mai cap entitat declarada al fitxer: un `DOCTYPE` se salta. El fitxer s'ha de poder llegir encara que tingui extensions que no coneixem.
2. **Punts dolents.** Un punt sense latitud o longitud vàlides se salta. Una altitud que no és un número compta com a absent. Un fitxer tallat (sense `</gpx>`) és un error, no mitja línia: ensenyar-ne una part com si fos sencera enganyaria.
3. **Límits.** Es rebutgen els fitxers de més de 20 MB abans de llegir-los i les línies de més de 200.000 punts. Són punts de partida: 20 MB cobreixen una jornada de 8 hores amb un punt per segon i 700 bytes per punt.
4. **Quin contingut mana.** Si hi ha pistes (`trk`), es dibuixen les pistes i s'ignoren les rutes. Si no, es dibuixen les rutes. Així un fitxer amb totes dues no surt repetit.
5. **Dibuix.** Una font GeoJSON amb un `MultiLineString`, un tram per línia, i dues capes `line`: una vora fosca (`grafit[950]`) i la línia al damunt en blau de dades. MapLibre l'enganxa al relleu. Va per sobre del pendent i per sota dels noms. L'inici (cercle) i el final (quadrat) es distingeixen per la forma i no només pel color, i van per sobre de tot: una baixada sovint comença just sota el triangle d'un cim, que taparia la marca.
6. **Càmera.** `cameraForTrack` a `track/track-camera.ts` (i no a `camera.ts`, que és a la càrrega inicial): inclinació de 55°, espai lliure mesurat sobre els controls, no passa de z15 i salta amb `prefers-reduced-motion`. La càmera **mira pendent amunt** (`track/uphill.ts`, el pla que millor s'ajusta a les altituds del fitxer): amb el nord amunt, una baixada de cara nord quedava amagada darrere del seu cim. Sense altituds, o en terreny pla, es manté l'orientació del mapa. L'enquadrament projecta fins a 500 punts amb la seva altitud, perquè amb un terreny pla en sortia tros de línia fora de la pantalla. Una línia que creua el meridià 180 queda fora d'abast.
7. **Estat.** Viu en memòria a l'app. No va a `localStorage`, ni a l'enllaç, ni a la consola. Els missatges d'error no repeteixen el contingut ni el nom del fitxer. El mapa escriu la vista a l'enllaç (`#zoom/lat/lng`), i l'enquadrament hi deixaria el lloc de la línia: `track/holdHash.ts` ho atura fins que l'usuari torna a fer alguna cosa. Fa servir `map._hash`, que és intern de MapLibre; un test e2e ho vigila.
8. **Un fitxer nou mentre se'n llegeix un altre** cancel·la el primer. Si el nou falla, la línia que hi havia es queda.
9. **Números (segona PR).** Distància horitzontal amb haversine, sense sumar els salts entre trams. Pujada i baixada amb un llindar: un canvi només compta quan passa de 5 m des de l'últim extrem. Els 5 m són un punt de partida i s'ajusten amb els GPX de l'Alex (SC-003).
10. **Altitud del relleu.** Només quan cap punt no en porta. Es llegeixen punts cada 5 m, amb el mateix lector que la fitxa del punt (vegeu el pla de la spec 008). Si en falten, el perfil té un forat i ho diu. Si només en falten alguns al fitxer, s'interpolen dins del mateix tram.
11. **Retall.** Dos valors en metres, inici i final, sobre la línia original. El mapa, els números i el perfil reben la línia ja retallada. Es fa amb dos controls lliscants natius, que funcionen amb teclat.

## Fitxers

```text
packages/map-engine/src/track/
  parse-gpx.ts      text → trams, o un error amb motiu
  track-layer.ts    font, capes, posar i treure la línia
  track-camera.ts   enquadrament
  uphill.ts         cap on puja el terreny sota la línia
  summary.ts        distància, desnivell, extrems, perfil (segona PR)
  trim.ts           retall (segona PR)
  index.ts          entrada pròpia «@ubac/map-engine/track», fora de l'índex general
apps/web/src/track/
  trackCode.ts      el que es carrega amb el primer fitxer
  worker.ts         llegeix i calcula
  holdHash.ts       l'enquadrament no s'escriu a l'enllaç
  TrackPanel.tsx    panell de la línia, es carrega en obrir un fitxer
apps/web/src/ui/OpenTrack.tsx   botó, arrossegar i missatges; és a la càrrega inicial
apps/web/e2e/track.spec.ts
```

## Mesures

- SC-001 i SC-004 es mesuren amb un GPX sintètic de 10.000 punts a l'escriptori i en mòbil simulat. L'iPhone 13 queda pendent de la prova de l'Alex.
- SC-006: `pnpm perf:budget` abans i després.

## Risc i com es desfà

La feature no canvia cap dada ni cap capa d'avui. Es desfà revertint la PR.
