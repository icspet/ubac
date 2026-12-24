# Pla: perill oficial al punt

Spec: [spec.md](spec.md). Cap dependència nova.

1. `packages/map-engine/src/bulletin/at-point.ts`: funció pura. Rep un `Bulletin`, l'alçada i l'orientació, i torna els graus per període, els problemes que hi corresponen i el motiu de cada dubte (límit del bosc, a prop d'una franja, sense orientació). Els marges de 100 m i 10 graus tenen un sol nom aquí.
2. **Zona del punt**: surt de les zones d'`eaws-regions`, que avui només es carreguen amb la vista d'allaus. Cal trobar-la sense encendre aquella vista ni baixar el fitxer sencer. Es mira primer si es pot llegir la tessel·la del punt amb el lector de PMTiles que ja hi ha.
3. La petició i els estats fan servir `useBulletin.ts`, el mateix codi que la fitxa de zona. No se'n fa cap còpia.
4. La línia i el detall van a la targeta del punt, amb les peces de la previsió de neu (spec 012). Les roses i les files són les de `RegionCard.tsx`.

**Proves**: les unitàries van primer i recorren totes les orientacions i alçades de butlletins gravats, també de Météo-France, l'ICGC i un servei amb límit del bosc. Al navegador, amb el butlletí gravat i el mapa `light`.

**Validació**: 20 punts de butlletins reals comparats a mà amb l'oficial (SC-001), apuntats a `validation.md`.

**Risc principal**: que «cap problema aquí» es llegeixi com a segur. L'Opus revisa els textos amb `ubac-safety`.
