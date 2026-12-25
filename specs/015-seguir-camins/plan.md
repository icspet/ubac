# Pla: la línia segueix els camins

Spec: [spec.md](spec.md). Cap dependència nova ni cap font de dades nova.

1. **Xarxa**, `packages/map-engine/src/paths/network.ts`: funció pura. Rep els camins de les tessel·les z14 i torna nusos i trams. Uneix cada extrem solt al camí que té a menys de 8 m (`JOIN_M`) i els trossos d'un mateix camí a banda i banda d'una tessel·la.
2. **Cerca**, `paths/route.ts`: funció pura. Projecta els dos punts als camins més propers que són a la mateixa xarxa connectada i busca el més curt amb A*. Torna la geometria o el motiu de no tenir-ne: cap camí a prop, sense connexió, massa lluny o massa volta.
3. **Worker**: la pàgina llegeix les tessel·les de l'arxiu `basemap.pmtiles` (`paths/finder.ts`) i el worker fa els passos 1 i 2, amb `worker-jobs.ts`. Llegir al worker hi afegiria el lector PMTiles (8,3 KB gzip) i el pressupost de JS no hi arriba. Les tessel·les es guarden fins a 4 MB.
   - Descodificador (T001): el de `coverage.ts`, ara a `mvt-read.ts`. Cap dependència nova. El worker pesa 4,0 KB gzip i la part de la pàgina 2,4 KB.
   - Límits: `JOIN_M` 8 m, `SNAP_M` 30 m, `MAX_STRAIGHT_M` 10 km, `MAX_DETOUR` 4. Es llegeixen 500 m al voltant dels dos punts (o un quart de la distància) i, si un camí millor en pot sortir, fins a 3 km.
   - Per a T004: la distància de cerca és la més gran de `SNAP_M` i 24 px, amb un màxim de 300 m (decisió 4 de la spec).
4. **Dibuix**, `track/draw.ts`: cada tram desa, a més dels dos punts, la geometria del camí si en té. Desfer torna a l'estat desat i no torna a buscar res. `drawnLines` aplica la corba només als trams lliures.
5. **Pantalla**: un control a `DrawnLine.tsx`, l'avís al mateix lloc que els altres del dibuix, i els trams rectes amb línia discontínua.
   - La cerca es talla als 20 s i llavors es llegeix «Cannot load paths. Straight line.».
   - «No path to follow in the map data. Straight line.» val també per a massa lluny i massa volta: la spec només dona aquests dos textos.
   - El tros recte del punt tocat fins al camí es dibuixa discontinu quan fa més de `SNAP_M`, i compta en el límit de la volta.
   - Mentre es busca es llegeix «Looking for a path.».
   - El GPX exportat porta la mateixa nota dels camins que el panell.
   - Els trams rectes són una capa pròpia, amb traç discontinu. «Add centre» i «Follow paths» porten la icona sobre el text perquè les cinc eines capiguen en una fila a 390 px i a 844x390.
   - Resultats i límits trobats: [validation.md](validation.md).

**Proves**: les unitàries primer, amb xarxes petites fetes a mà (cruïlla, extrem solt, dues tessel·les, dos trossos que no es toquen) i una tessel·la real gravada. Al navegador, amb el mapa `light` i una tessel·la gravada.

**Risc principal**: que seguir un camí es llegeixi com una recomanació. Els textos i l'avís passen per `ubac-safety`, amb revisió d'Opus.
