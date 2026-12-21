# ADR-0003: Noms de Protomaps i de la nostra capa ubac-muntanya

## Estat

Acceptat, 2026-12-18.

## Context

El mapa necessita carreteres i pobles, i també cims amb cota, colls, refugis, valls, remuntadors i pistes. El mapa base de Protomaps fa bé la primera part, però no compleix el que demana la spec 002 per a la muntanya.

## Decisió

Dues fonts, totes dues d'OpenStreetMap i en PMTiles: un extracte de Protomaps per a carreteres, pobles i aigua, i una capa pròpia, `ubac-muntanya`, feta amb Planetiler, per a la muntanya.

## Conseqüències

- Decidim quins cims surten a cada zoom.
- Cada regió té el seu arxiu de muntanya. Si en falta un, només desapareixen els seus noms.
- Construir-los demana Java 25 i descàrregues de diversos GB, només a l'ordinador que construeix.
- Les dades són ODbL: el crèdit «© OpenStreetMap contributors» ha de ser visible.

## Alternatives descartades

- Una construcció pròpia de tot: hauríem de mantenir carreteres i pobles.
- OpenFreeMap: no té pistes ni noms de vall, i cada tessel·la seria una crida a un tercer.

## Referències

Spec 002, decisió 1, i `specs/002-orientacio/plan.md`, recerca 2 i 3.
