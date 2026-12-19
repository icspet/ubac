# Validació de la spec 002 (cerca)

## T020: comprovació en viu contra Photon públic (SC-002 i SC-006)

Data: 2026-12-19. Servei: `https://photon.komoot.io/api`. Es va fer des de l'app construïda
(`vite preview`), escrivint a la caixa de cerca, amb la vista d'Europa per defecte (centre 9,5 E
46,2 N, z5). Cap dada personal: només el text i el centre arrodonit a 0,1°. Les peticions van anar
amb el User-Agent genèric del navegador, a un ritme de com a màxim 1 per segon (mínim 1,96 s entre
dues, 12 peticions en total per execució).

### SC-002: cobertura (12 consultes, 11 o més al top 3)

Resultat: **12 de 12** al top 3, tots com a primer resultat, amb la reordenació per tipus de
`packages/map-engine/src/geocode/photon.ts`.

| Consulta | Primer resultat | Tipus |
| --- | --- | --- |
| ordino arcalis | Ordino-Arcalís | Ski area, Andorra |
| pica d'estats | Pica d'Estats / Pique d'Estats | Peak, Spain |
| aneto | Tuca d'Aneto / Maladeta de Corones | Peak, Spain |
| refugi de colomers | Refugi de Colomèrs | Hut, Spain |
| port de la bonaigua | Port de la Bonaigua | Pass, Spain |
| baqueira | Baqueira/Beret | Ski area, Spain |
| chamonix | Chamonix-Mont-Blanc | Town, France |
| zermatt | Zermatt | Town, Switzerland |
| dufourspitze | Dufourspitze | Peak, Switzerland |
| vall de nuria | Estació de muntanya Vall de Núria | Ski area, Spain (la 2a és "Vall de Núria") |
| grossglockner | Großglockner | Peak, Austria |
| mer de glace | Mer de Glace | Glacier, France |

Sense reordenació, "aneto" (el cim era el 7è, darrere de dos llogarrets), "baqueira" (l'estació
era la 5a) i "vall de nuria" (l'estació era la 6a) no tenien el
lloc al top 3. La reordenació posa primer l'estació, el cim, el coll, el refugi, la
glacera, la vall i la ciutat; després pobles i llogarrets; al final carrers, comerços i parades. Dins
d'un grup es conserva l'ordre de Photon, que ja té en compte la vista. Les respostes gravades
d'aquesta execució són a `packages/map-engine/src/geocode/fixtures/` i els tests unitaris les
comproven sense xarxa.

El cas de l'Alex de l'SC-001 ("ordino arcalis") torna Ordino-Arcalís primer, amb caixa.

### SC-006: temps fins als suggeriments

Mesurat dins la pàgina, des de l'última tecla fins que es dibuixa la llista (inclou els 250 ms
d'espera), amb la xarxa del Chrome emulada. 12 consultes per perfil, una per una.

| Perfil | Latència | Baixada | p75 | Mediana | Màxim |
| --- | --- | --- | --- | --- | --- |
| 4G ràpid | 60 ms | 9 Mbit/s | 405 ms | 345 ms | 521 ms |
| 4G lent (el de Lighthouse) | 150 ms | 1,6 Mbit/s | 516 ms | 437 ms | 647 ms |

Límit de l'SC-006: p75 de 600 ms o menys. Es compleix en tots dos perfils. El temps de xarxa d'una
petició va de 75 a 390 ms.

### Què queda per mesurar

- Una execució amb el servei limitant (429): només s'ha comprovat amb respostes simulades.
- El comportament de Photon amb molta càrrega: la política només diu que s'estrangula l'ús excessiu.

## T004: la capa pròpia `ubac-muntanya` (SC-010, SC-011)

Data: 2026-12-19. Planetiler 0.11.0 amb Java 25 (Temurin 25.0.5), `packages/basemap-build/ubac-muntanya.yml`,
dades d'OSM de Geofabrik del 2026-12-18 (`europe-latest`, `alps-latest`), portàtil de 16 fils i 16 GB de
RAM amb Windows 11. Les franges són les provisionals de FR-004; es fixen a T013.

### Límits de l'SC-010

| Mesura | Límit | Resultat |
| --- | --- | --- |
| Arxiu dels Pirineus | 200 MB | 6,65 MB (6.652.891 bytes) |
| Pantalla de mòbil a z12, només la capa pròpia | 1 MB | 7 KB (2x3 tessel·les, el pitjor lloc), 11 KB (3x3) |
| Pantalla de mòbil a z12, capa pròpia més mapa base | 1 MB | 0,70 MB (2x3, el pitjor lloc), 0,99 MB (3x3, el pitjor lloc) |

El pitjor lloc del mapa base és a la plana del nord dels Pirineus (tessel·la z12 2046/1503, a la vora de Pau), amb carrers i edificis. Una
pantalla de 390 x 844 px a z12 (tessel·les de 512 px) en necessita unes 6 (2x3). Amb la càmera inclinada a
62° n'hi pot haver 9 o més, i llavors el pitjor lloc toca l'1 MB (0,99 MB). El mapa base (no la capa
pròpia) fa gairebé tot el pes: la mediana d'una tessel·la z12 és 30,7 KB al mapa base i 0,66 KB a la capa
pròpia. En una zona de muntanya, sense ciutats, les xifres són més baixes.

### Mida de l'arxiu

| Regió | Total | Tessel·les | Temps de Planetiler | Memòria màxima |
| --- | --- | --- | --- | --- |
| Pirineus (de `europe`) | 6,65 MB | 16.828 | 12 min 13 s (734 s amb Java i el rename) | 5,4 GB de memòria física, amb `-Xmx10g` |
| Alps (de `alps`) | 35,7 MB | 83.491 | 2 min 6 s (129 s) | no més de 5,4 GB (no es va mesurar a part) |

Mida per zoom (bytes comprimits, suma de les tessel·les):

| Zoom | Pirineus | Alps |
| --- | --- | --- |
| z5 a z8 | 12.632 | 22.956 |
| z9 | 14.776 | 85.452 |
| z10 | 84.377 | 458.379 |
| z11 | 314.178 | 1.795.845 |
| z12 | 580.330 | 3.856.762 |
| z13 | 2.270.625 | 11.372.250 |
| z14 | 3.332.294 | 17.953.129 |

Més del 80 % de l'arxiu és z13 i z14, que són els zooms de pistes, remuntadors, colls i llogarets. Una tessel·la
z12 pesa 657 bytes de mediana i 1.894 com a màxim als Pirineus (824 i 4.995 als Alps).

### Elements per classe

Suma de tots els zooms (una mateixa cosa surt a cada zoom on és) i, entre parèntesis, a z14, que és com
comptar-los una vegada.

| Classe | Pirineus | Alps |
| --- | --- | --- |
| `place` (ciutats, pobles, llogarets, paratges) | 118.400 (53.644) | 494.116 (200.649) |
| `peak` | 40.965 (11.455) | 181.661 (50.140) |
| `pass` (colls i ports) | 6.677 (3.346) | 27.577 (13.779) |
| `piste` | 3.132 (2.954) | 40.062 (35.206) |
| `lift` | 2.274 (1.238) | 26.890 (14.917) |
| `valley` | 871 (334) | 45.466 (18.559) |
| `hut` | 563 (163) | 4.686 (1.225) |
| `range` | 250 (33) | 1.292 (215) |
| `glacier` | 247 (62) | 7.769 (1.938) |
| `ski_area` | 214 (51) | 3.951 (986) |

### Cims amb cota i prominència

Cims amb nom, comptats a les tessel·les z14 (sense repetir):

| Regió | Cims amb nom | Amb `ele` | Amb `prominence` | `ele` que no és un número net |
| --- | --- | --- | --- | --- |
| Pirineus | 10.704 | 10.048 (93,9 %) | 375 (3,5 %) | 3 |
| Alps | 47.114 | 45.624 (96,8 %) | 1.996 (4,2 %) | 0 |

La prominència és rara a OSM: l'ordre per prominència i després cota de `sort_key_descending` en pràctica
és l'ordre per cota per a més del 95 % dels cims. El client ha d'agafar `ele` com a text i llegir-lo com
a número (T006); a z9 i z10, les franges de `ubac-muntanya.yml` fan servir cota de 2.800 m o més, o
prominència de 300 m o més.

### Quina ruta de PBF funciona

- `spain` més `france` més `andorra`: **no funciona**. L'esquema YAML de Planetiler admet un sol fitxer d'OSM
  (`ERROR Currently only one OSM input file is supported`). Calia un pas previ de fusió (`osmium`), que no és
  a l'entorn ni al pla.
- Una sola passada sobre `europe-latest.osm.pbf` (35,8 GB) amb `--bounds` de la caixa dels Pirineus:
  **funciona**. Baixar-lo va trigar uns 30 minuts a 19 MB/s i es fa una vegada; el disc de treball de
  Planetiler és de desenes de GB.
- Alps: `alps-latest.osm.pbf` (2,35 GB), una sola passada.

L'arxiu de cada regió té el seu nom, `ubac-muntanya-<regió>.pmtiles`, perquè cada regió surt d'un PBF diferent.
Si T014 vol un arxiu únic, caldria fusionar-los amb `pmtiles`; l'estil pot tenir dues fonts mentrestant.

### Estimació dels Alps

Abans de construir-los, l'estimació per àrea (8,6 vegades la caixa dels Pirineus) donava uns 57 MB. La
construcció real dona 35,7 MB: la caixa dels Alps té més plana buida i menys llogarets per km². La xifra
bona és la mesurada. Amb els Pirineus i els Alps junts, la capa pròpia fa 42 MB, molt per sota de les desenes
de MB que deia `plan.md`.

### Què no s'ha mesurat

- Memòria dels Alps a part de la dels Pirineus.
- Les tessel·les del mapa base i de la capa pròpia al mateix temps en un navegador (només la suma dels arxius).
- Duplicats a la vora d'una regió: els elements que creuen la caixa surten a l'arxiu d'una regió i de l'altra.
