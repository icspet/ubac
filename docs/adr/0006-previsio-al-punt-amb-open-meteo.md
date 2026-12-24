# ADR-0006: Previsió de neu al punt amb Open-Meteo

## Estat

Acceptat per l'Alex, 2026-12-24. Substitueix l'ADR-0005 com a primer bloc de la neu (#176).

## Context

La cobertura de neu de Copernicus té massa forats a l'hivern (ADR-0005). L'Alex ha triat començar per la previsió, en números i a la targeta del punt.

## Decisió

En fixar un punt, el navegador demana la previsió a l'[API gratuïta d'Open-Meteo](https://open-meteo.com/en/docs) i la targeta ensenya el que diuen dos models, ICON-EU i ECMWF IFS, com a interval.

- **Dos models i no un.** Quan no estan d'acord, l'interval ho diu. Tots dos cobreixen els Pirineus i els Alps.
- **S'hi envia l'alçada del punt.** Al costat de l'Aiguille du Midi, la mateixa petició per als últims 7 dies dona 0 cm de neu a 1.000 m, 22 a 2.000 m i 26 a 3.400 m. L'alçada surt del nostre relleu.
- **El lloc s'arrodoneix** a 0,01° (cap a 1 km) i l'alçada a 50 m.
- **No s'ensenya el gruix de neu.** El 24 de desembre, els models donaven entre 0,37 i 0,78 m a l'Aneto i entre 0,39 i 2,62 m a l'Aiguille du Midi. A l'Aneto, a més, surt el mateix número a 1.000 m que a 3.400 m.

## Conseqüències

- Sense servidor, clau ni feina diària.
- Open-Meteo rep el lloc arrodonit i la IP de qui fixa un punt.
- La versió gratuïta és per a apps [sense subscripció ni anuncis](https://open-meteo.com/en/terms), fins a 10.000 peticions al dia. **Abans de cobrar res cal contractar un pla o canviar de font.** Amb un pla cal una clau, i una clau no pot anar al navegador: caldrà un intermediari.
- Un model dona un valor per quadrats de quilòmetres. No veu el vent que acumula neu en una pala.
- Si Open-Meteo falla, la targeta ho diu i la resta funciona igual.

## Alternatives

- **MET Norway.** Permet l'ús comercial, però només dona precipitació i temperatura. Hauríem de decidir nosaltres si és neu o pluja.
- **Dades obertes de l'ECMWF.** Les gratuïtes són a 0,25° (uns 25 km) i demanen una feina diària pròpia.
- **AROME de Météo-France, a través d'Open-Meteo.** És més fi, però la versió d'alta resolució no dona cap valor de neu i l'altra s'acaba abans de les 72 hores. Es pot afegir després.
- **Colors sobre el terreny.** Un quadrat de quilòmetres pintat sobre el relleu sembla més precís del que és.

## Referències

Spec 012, ADR-0005 i #176.
