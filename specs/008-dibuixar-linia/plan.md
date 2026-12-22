# Implementation Plan: Dibuixar una línia i veure'n els gràfics

**Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

1. **Una sola línia.** El tipus és el de `packages/map-engine/src/track/` (#161). Dibuixar en crea una de nova, i el panell és el mateix.
2. **Mostreig pur.** `sampleLines` reparteix punts per la línia cada 5 m, menys que un píxel del relleu (uns 7 m), amb un màxim de 40.000 (200 km; més enllà el pas creix i el panell ho diu). El gràfic té com a molt 240 columnes, una per píxel, i cada una es queda amb el punt de pendent més alt: els graus, l'altitud i la marca del mapa són d'aquell punt. Si a una columna hi falta algun punt i cap altre arriba a 30°, és un forat. Si algun hi arriba, es pinta el seu pendent amb ratlles a sobre, i la lectura diu que en falta una part.
3. **Lectura.** Els graus i l'altitud surten de `createPointReader`, a z13, agrupant els punts per tessel·la, en un worker propi (`profile.worker.ts`): descodificar una tessel·la al fil principal passaria dels 4 ms. El worker distingeix una lectura fallada d'una sense dades, i avisa quan hi ha trams que surten del model de 30 m (z12). En un GPX, l'altitud del gràfic és la del fitxer si en porta.
4. **Gràfics en SVG**, sense llibreria. Comparteixen l'eix de distància. El punt i la lectura es mouen escrivint `transform`, sense render.
5. **Tocar el mapa.** El mode de dibuix atura la fitxa del punt. Un toc es distingeix d'arrossegar amb l'esdeveniment `click` de MapLibre.
6. **Retall** segons la decisió 11 del pla de la spec 004.

   El panell va a la dreta a l'escriptori i als mòbils apaïsats, i a dalt als mòbils drets, on els gràfics i el retall comencen plegats (botó «Charts and trim»).
7. **Una lectura nova cancel·la l'anterior** mentre es mou un punt.

**Constitució**: revisió d'Opus, perquè ensenya pendent. Cap dada ni dependència nova. Es desfà revertint la PR.
