# Pla: enllaç amb la línia

Spec: [spec.md](spec.md). Cap dependència nova, cap font de dades nova i cap servidor.

## Format

`#line=` i base64url d'aquests bytes: versió, marques (dibuixada, camins), nom, trams (marques de discontinu i de continuació, nombre de punts, diferències en 1e-5 graus com a enters de llargada variable) i 2 bytes de control.

La simplificació és Douglas-Peucker: es calcula una vegada a quina tolerància cau cada punt i es tria la més petita que cap.

## Peces

1. **Codi**, `packages/map-engine/src/track/link.ts`: funcions pures per fer i llegir l'enllaç.
2. **Arribada**, `apps/web/src/ui/linkedLine.ts`: treu el fragment abans que el mapa el llegeixi, també quan només canvia el fragment. `OpenTrack` l'obre com un fitxer.
3. **Panell**, `apps/web/src/track/ShareLink.tsx`: el botó, l'avís, el nom i «Copy link».

El codi de l'enllaç es carrega amb el de la línia, no en arrencar. L'enllaç es calcula en el worker que ja escriu els GPX, quan la línia fa 150 ms que no canvia.

Pressupost de JS: de 480 a 500 KB, aprovat per l'Alex.

**Revisió**: Opus per als textos i la privadesa.
