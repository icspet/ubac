# Implementation Plan: Butlletí d'allaus sobre el mapa

**Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md) | Va després de la spec 006

## Fonts, provades el 2026-12-22

| Què | On | Mida |
|---|---|---|
| Perill màxim de cada zona | `https://static.avalanche.report/eaws_bulletins/<dia>/<dia>.ratings.json` | 131 KB |
| Butlletí d'un servei | `.../<dia>/<dia>-<servei>.json` (CAAML) | de 2 a 130 KB; Suïssa, 4,6 MB |
| Formes de les zones | `https://static.avalanche.report/eaws-regions.pmtiles`, de [eaws-regions](https://gitlab.com/eaws/eaws-regions) (CC0) | 9,7 MB, per trossos |

Els butlletins porten permís de lectura des d'un navegador (CORS). Un dia sense publicar respon 404.

## Decisions tècniques

1. **Pintar** amb el resum de perills: la clau sense sufix (`ES-CT-RF`) és el màxim del dia. Les claus `:high`, `:low`, `:am` i `:pm` donen el detall quan el butlletí no es pot llegir.
2. **No pintar per altitud ara.** Les formes separades per altitud tenen una cota fixa per zona, i el butlletí la canvia cada dia. Pintar-les faria veure un perill més baix on no toca.
3. **Fitxa**: en tocar una zona es demana el fitxer del seu servei. El de Suïssa és massa gran per llegir-lo al fil principal; per a Suïssa, la fitxa mostra el grau i l'enllaç, i el detall queda per després.
4. **Unió** amb una expressió `match` sobre l'identificador de la zona (no `feature-state`, perquè el número és text d'una capa de símbols i no en pot llegir). Una zona que no surt al resum és «No bulletin».
5. **Lector pur** a `packages/map-engine/src/bulletin/`: valida cada valor contra les llistes oficials i descarta el que no hi és.
6. **Dibuix**: farciment per sota dels noms, vora i número. Opacitat triada mirant captures, amb els colors encara reconeixibles.
7. **Dia**: el de `Europe/Paris`. «Tomorrow» només surt quan el fitxer existeix.
8. **Tests** amb un dia gravat i retallat, mai amb la xarxa. Cap text llarg dels butlletins al repositori, que és públic.

**Constitució**: revisió d'Opus, perquè són dades d'allaus. Cap dependència ni cost nou. La petició a tercers surt d'aquesta spec (VI). Es desfà traient l'entrada del selector.

## Decisions preses en construir

- **Dos serveis sobre el mateix terreny.** METEOMONT (als Alps i les Marques) i Livigno (ALPSOLUT) publiquen zones que se sobreposen amb les d'un servei regional. Decisió de l'Alex (2026-12-22): es pinta el grau més alt dels dos, a tota la zona regional, i la fitxa diu qui el dona i què diu l'altre. La taula de zones és a `overlaps.ts`; quan canviïn les formes d'eaws-regions, cal refer-la.
- **Fitxa sense lectura de punt.** En la vista d'allaus, tocar el mapa obre la zona i no l'altitud i el pendent del punt (FR-001).
- **Noms de les zones.** Surten de `micro-regions_names/en.json` d'eaws-regions (CC0), copiat al repositori i carregat només quan s'obre una fitxa.
- **Noms i pàgines dels serveis.** Copiats de la capa `outline` de les mateixes formes.
- **Una fila il·legible** d'un butlletí amaga totes les files d'aquella llista, i la fitxa envia al butlletí oficial.

- **Un fitxer amb dos dies** (METEOMONT, Ucraïna): es llegeix el butlletí vigent al migdia del dia triat.
- **Hores sense zona** (Noruega, Suècia, Finlàndia, Escòcia i Livigno): la fitxa diu que no hi ha validesa, perquè llegir-les amb l'hora del dispositiu la podria dir malament.
- **Fitxes**: es tornen a demanar cada mitja hora, com el resum.
- **ES-CT-L-04** (Aran, franja nord pallaresa) el publica l'ICGC, no el Lauegi, tot i l'identificador.
- **SC-004 no es compleix al primer ús.** Amb el processador frenat 4 vegades, triar la vista deixa tasques de 50 a 95 ms (l'altitud, de 50 a 57 ms). Queda per refinar.
- **Els avisos de la llegenda van a dalt** (#247). La llegenda penja de baix, de manera que un avís que surt o marxa la fa créixer cap amunt i no mou cap botó. On la llegenda té alçada màxima i es desplaça (mòbil apaïsat, o amb el panell d'una línia), el dia de demà guarda el lloc de l'avís d'avui. El que queda: si l'avís d'avui surt tot sol (passades les 16:00) amb la llegenda ja al límit, el contingut es desplaça.
- **«Loading» i «Incomplete»** tenen una línia pròpia sota el dia, reservada sempre.
