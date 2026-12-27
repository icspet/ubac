# Pla: vídeo de la baixada

Spec: [spec.md](spec.md). Cap dependència nova ni cap font de dades nova.

## Proves del 24 al 26 de desembre

Vídeos d'una línia inventada prop de l'Aneto, de 1080 x 1920 i 30 imatges per segon, fets dins la pàgina i sense servidor. Ordinador de l'Alex, Chromium amb la GPU:

| Mesura | Resultat |
| --- | ---: |
| Fer 600 imatges (20 s de vídeo) | 22,6 s |
| Fitxer | 19 MB |
| Línia | 4,1 km, 1.041 m de desnivell |

- El codificador H.264 del navegador (`VideoEncoder`) i un fitxer MP4 escrit a mà en poques línies són prou: el navegador l'obre i hi pot saltar.
- El relleu i la foto de tot el recorregut es carreguen abans de la primera imatge.
- El pendent surt de `buildProfile`, el mateix del panell. La xifra canvia uns quatre cops per segon i diu el més dret d'aquell tros.

A l'app acabada, amb una línia de 2,8 km: 12,7 s de càrrega i 25,4 s per fer les 600 imatges. El fitxer fa 19 MB.

**Mapa propi**: la gravació obre un segon mapa, amagat i amb les mides del vídeo. El de la pantalla no es mou. Costa més memòria mentre dura, i s'ha de mirar al mòbil.

**No provat**: cap mòbil, Safari ni Firefox. `VideoEncoder` només existeix en pàgines HTTPS o a `localhost`, i per tant no es pot provar al mòbil amb l'adreça HTTP de la Wi-Fi.

## Peces

1. **Recorregut**, `packages/map-engine/src/video/`: funcions pures. Punt de la línia i direcció de la càmera a cada imatge, i xifres de cada tros.
2. **MP4**, `video/mp4.ts`: funció pura, de les imatges codificades al fitxer.
3. **Dibuix**, `video/panel.ts`: textos, perfil i avisos sobre un `canvas`, amb els colors i les lletres dels tokens.
4. **Gravació**: mou el mapa, espera cada imatge, la dibuixa i la codifica. Atén la cancel·lació i allibera el que obre.
5. **Pantalla**: botó al panell de la línia, progrés, cancel·lar i desar.

**Pòster** (#164): `packages/map-engine/src/poster/` dibuixa el peu del pòster sobre un `canvas`; `apps/web/src/poster/` obre el mateix mapa amagat del vídeo (`video/off-map.ts`), de 1200 x 1600 punts a 2 píxels per punt, i desa el PNG.

**Ordre**: primer 1, 2 i 4 amb una mesura al mòbil. Si no arriba als 60 segons, es baixa a 720 x 1280 abans de treure res més.

**Revisió**: Opus per als textos i per al pendent. Sonnet per a la resta.
