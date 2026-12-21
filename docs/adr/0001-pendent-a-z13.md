# ADR-0001: El pendent es calcula a z13

## Estat

Acceptat, 2026-12-18. Confirmat el 2026-12-21. La targeta #170 pot reobrir com es dibuixen les vores.

## Context

El color del pendent depèn de la mida del tram que es mesura. A z12 la cel·la fa uns 14 m als Pirineus i alisa les cares curtes i dretes. A z14 en fa uns 3,5 i recull soroll de la font.

## Decisió

Tot el pendent es calcula a z13: cel·la d'uns 7 m i finestra de Horn 3x3 d'uns 21 m, igual a tot arreu.

## Conseqüències

- Contra la referència de 5 m, l'error absolut mitjà és d'1,1°. A z12 és de 2,7° i a z14, d'1,7°.
- A z13 llegeixen una classe per sota 33 de 251 punts pintats, contra 64 a z12. Per això la llegenda diu que les cares curtes i dretes poden semblar més planes.
- De molt a prop es veuen els quadrats de 7 m.

## Alternatives descartades

- z12: alisa les cares dretes.
- z14: afegia uns 400 MB als Pirineus i no arreglava els punts que fallaven.
- Una zoom per regió: el mateix color voldria dir coses diferents.

## Referències

Spec 001, decisions 8 i 12, i `specs/001-capa-pendents/validation.md`.
