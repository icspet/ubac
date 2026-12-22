# Implementation Plan: Dibuixar una línia i veure'n els gràfics

**Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

1. **Una sola línia.** El tipus és el de `packages/map-engine/src/track/` (#161). Dibuixar en crea una de nova, i el panell és el mateix.
2. **Mostreig pur.** `sampleLine` reparteix punts per la línia, cada 10 m, amb un màxim de 512. Si la línia és més llarga, llegeix més punts i en resumeix cada tram amb el pendent més alt. El pas i el màxim són punts de partida.
3. **Lectura.** Els graus i l'altitud surten de `createPointReader`, a z13, agrupant els punts per tessel·la. Avui en desa sis de descodificades, i una línia llarga en pot creuar més: es mesura abans de canviar-ho. En un GPX, l'altitud del gràfic és la del fitxer si en porta.
4. **Gràfics en SVG**, sense llibreria. Comparteixen l'eix de distància. El punt i la lectura es mouen escrivint `transform`, sense render.
5. **Tocar el mapa.** El mode de dibuix atura la fitxa del punt. Un toc es distingeix d'arrossegar amb l'esdeveniment `click` de MapLibre.
6. **Retall** segons la decisió 11 del pla de la spec 004.
7. **Una lectura nova cancel·la l'anterior** mentre es mou un punt.

**Constitució**: revisió d'Opus, perquè ensenya pendent. Cap dada ni dependència nova. Es desfà revertint la PR.
