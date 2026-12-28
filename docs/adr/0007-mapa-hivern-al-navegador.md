# ADR-0007: El mapa d'hivern es dibuixa al navegador

## Estat

Proposat, 2026-12-28. S'accepta amb la revisió del PR #337.

## Context

La vista «Winter» (#172, spec 019) pinta neu i roca sobre el relleu, del zoom 9 al 15. Les imatges es poden fer abans a l'ordinador i servir-les, o dibuixar-les al navegador a partir del relleu que el mapa ja llegeix. El JS té un límit de 500 KB i en quedaven de 5,6 a 5,8.

## Decisió

El navegador dibuixa cada tessel·la de 512 px en un worker, amb el mateix codi que pinta el pendent. La vista obre un worker propi, amb la seva memòria, i el tanca quan es deixa. Hi entren el relleu de la tessel·la i de les quatre veïnes i, per sota del zoom 13, la classe de 45° dels arxius de pendent.

- **Mida a servir.** Fetes abans, fins al zoom 14 són 349.440 tessel·les i 15,7 GB (estimat amb 44 KB de mitjana), i cal baixar uns 42 GB de relleu per fer-les.
- **Canviar l'aspecte** és un PR. Amb imatges caldria refer-les i tornar-les a pujar des de l'ordinador de l'Alex.
- **JS.** El dibuix, la vista i la llegenda han gastat 4 KB (de 494,2 a 498,2 mesurats, abans que #339 ajuntés els workers en un fitxer).
- **Allotjament.** No en demana cap de nou.

## Conseqüències

- El telèfon fa el pintat. Al worker són 38 a 43 ms de mediana per tessel·la mesurats en un ordinador amb Node, més 10 a 16 ms per damunt de z13 per calcular el pendent de z13, i al mòbil s'estimen de tres a cinc vegades més. Cap mòbil mesurat.
- Les tessel·les van d'una en una i el torn s'espera abans de llegir el relleu, de manera que una pantalla s'omple tessel·la a tessel·la.
- Una pantalla llegeix veïnes i, per damunt de z13, el relleu z13: lectures que el mapa sol no faria.
- L'aspecte es limita al que dona una tessel·la amb les veïnes: cap efecte de molta distància.
- Queda poc marge de JS per a la resta de l'aplicació.

## Alternatives

- **Imatges fetes abans.** Menys d'1 KB de JS (estimat) i qualsevol efecte, a canvi de la mida i de refer-les a cada canvi. És la sortida si el mòbil és massa lent o el JS no hi cap.
- **Només capes de MapLibre** (ombrejat blanc, bosc ràster i roca de la classe de 45°). Uns 1,5 KB (estimat), però la roca surt a blocs i sense textura.

## Referències

Spec 019 (`specs/019-mapa-hivern/`), ADR-0002.
