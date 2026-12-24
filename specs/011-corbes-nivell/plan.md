# Pla: corbes de nivell

1. Funcions pures a `packages/map-engine/src/contours/`: traçat (marching squares), graella d'una tessel·la amb la vora dels veïns i codificació MVT, amb proves.
2. El client del worker és a `worker-jobs.ts`, compartit amb el reescalat del relleu. El protocol `ubac-contour://` demana les tessel·les d'elevació a la mateixa lectura que el relleu 3D (`ubac-relief://`), i un worker propi les descodifica i torna tessel·les vectorials. MapLibre les posa sobre el relleu.
3. La capa es carrega amb un `import()` quan s'encén l'interruptor.

`maplibre-contour` queda descartada: la seva versió minificada fa 10,8 KB comprimits, i el marge del pressupost és de 7 KB per a dues targetes.
