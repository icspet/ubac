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

## T012: densitat i cost al fil principal (SC-003, SC-005, SC-007, SC-010)

Data: 2026-12-20. Cap valor de `zoom-bands.ts` s'ha canviat: són les mesures d'entrada per a la sessió d'ajust
(T013). Entorn: Windows 11, Chromium sense cap (SwiftShader, sense GPU), MapLibre 6.22, `vite preview` de la
construcció de producció. Arxius reals de `~/ubac-data/basemap` (`basemap.pmtiles` de Protomaps 2026-12-18,
`ubac-muntanya-pyrenees.pmtiles` i `ubac-muntanya-alps.pmtiles` de 2026-12-19) i pendents reals de `~/ubac-data/slope`.

Es repeteix així (les mesures reals no formen part de CI):

```sh
pnpm build && pnpm --filter @ubac/web exec vite preview --port 5190 --strictPort
UBAC_E2E_REAL=1 UBAC_E2E_PORT=5190 pnpm --filter @ubac/web e2e labels.spec.ts perf.spec.ts
```

Les proves lentes (les tres vistes de carena de l'SC-007 i l'òrbita de 10 s de l'SC-005) no corren a CI: sota SwiftShader afegien més de 12 minuts als torns i el límit és de 15. Es llancen a demanda amb `UBAC_E2E_MEASURE=1 pnpm e2e labels.spec.ts perf.spec.ts` (amb les fixtures) o amb `UBAC_E2E_REAL=1` (arxius reals; implica l'anterior).

Amb `UBAC_E2E_REAL` les proves informen dels comptes i no comproven els llindars; a CI (fixtures) sí que els
comproven. Cada línia surt al registre com a `LABELS ...` o `ORBIT ...`.

### SC-003: etiquetes dibuixades per franja

Es compten amb `queryRenderedFeatures` sobre les capes `symbol` d'etiquetes (una vegada per element), sense relleu,
pitch 0, a 1440 x 900 (límit a la taula) i a 390 x 844 (la meitat). Tres vistes: `Cerler` (0,5451 E 42,5742 N, la
de les fixtures), `Pirineus` (la vista de l'app, 1,55 E 42,62 N) i `Chamonix` (6,87 E 45,88 N). Cada banda es
mesura a una zoom del mig i a la vora de dalt (la més densa); en negreta, el que passa del límit.

Escriptori, 1440 x 900:

| Zoom | Límit | Cerler | Pirineus | Chamonix | Classes que manen |
| --- | --- | --- | --- | --- | --- |
| 6,5 | 20 | 14 | 16 | **45** | només ciutats (`place-city`) |
| 8,9 | 20 | 12 | 16 | **23** | viles (`place-town`) |
| 9,5 | 35 | **50** | **37** | **46** | cims 31 a 42, viles 3 a 8, serralades fins a 5 |
| 10,9 | 35 | 35 | **36** | 33 | cims 17 a 23, pobles (`place-village`) 11 a 15 |
| 11,6 | 60 | **61** | **66** | **74** | cims 43 a 54, pobles 4 a 11, glaceres 17 (Chamonix) |
| 12,9 | 60 | 26 | 26 | 44 | cims 20 a 21, llogarets 1 a 10, glaceres 12 (Chamonix) |
| 13,5 | 80 | 69 | 18 | 37 | `mountain-locality` 54 a Cerler; la resta, cims, colls i llogarets |
| 11,6 amb pitch 62 i relleu | 60 | **116** | **138** | **89** | pobles 47 a 73 (Pirineus), cims 60 a 67 |

Mòbil, 390 x 844:

| Zoom | Límit | Cerler | Pirineus | Chamonix | Classes que manen |
| --- | --- | --- | --- | --- | --- |
| 6,5 | 10 | 4 | 4 | **14** | ciutats |
| 8,9 | 10 | 3 | 3 | 7 | viles |
| 9,5 | 17 | 12 | 12 | 14 | cims 9 a 12 |
| 10,9 | 17 | 12 | 14 | 8 | cims 5 a 6, pobles 2 a 6 |
| 11,6 | 30 | 18 | 24 | 22 | cims 15 a 17 |
| 12,9 | 30 | 9 | 4 | 11 | cims 2 a 8 |
| 13,5 | 40 | 24 | 5 | 10 | `mountain-locality` 15 a Cerler |
| 11,6 amb pitch 62 i relleu | 30 | **36** | **46** | 28 | pobles 18 a 26, cims 17 a 18 |

Lectura per a la sessió d'ajust:

- Passen del límit, a l'escriptori: z5 a z8 a Chamonix (45 ciutats contra 20), z9 a z10 a les tres vistes (35 contra
  36 a 50), z11 a z12 a les tres vistes per poc (61 a 74 contra 60), i amb pitch 62 el doble o més (89 a 138 contra
  60). Al mòbil només passen z5 a z8 a Chamonix (14 contra 10) i el pitch 62 a Cerler i els Pirineus.
- Les bandes z11 a z12 amb vista plana, i z13 o més, queden clarament per sota del límit a z12,9 (26 a 44 de 60) i a
  z13,5 (18 a 69 de 80, i només Cerler passa de 50). Al mòbil, z12,9 i z13,5 fan entre 4 i 24 etiquetes per a límits
  de 30 i 40.
- Amb pitch 62 el límit del mòbil també es passa: el que fa créixer el compte són els pobles de la plana del fons
  (`basemap-place-village`, fins a 73 a l'escriptori), no els cims.
- A z9,5 els cims sols ja passen del límit de 35 a Cerler (42) i a Chamonix (37), i són 31 als Pirineus: els cims
  de la banda "top" (z9) són massa.

No s'ha mesurat la segona frase de l'SC-003 (cap etiqueta se solapa amb una altra ni amb els controls).

### SC-005: òrbita de 10 s

Òrbita de 10 s, rumb de -18° a 72°, z11,6, pitch 62°, vista de Pirineus, pendent activat, a 1440 x 900 i a 390 x 844
amb CPU 4x. Cada variant (amb i sense les capes `basemap-`, `peak-` i `mountain-`) s'ha fet dues vegades, alternades,
després d'una òrbita de preescalfament que es descarta; la taula és la mitjana de les dues. Abans de mesurar, la prova
passa per quatre rumbs perquè les tessel·les ja siguin a la memòria cau.

| | Sense etiquetes | Amb etiquetes | Diferència |
| --- | --- | --- | --- |
| Escriptori, `render` (mediana) | 9,1 ms | 10,0 ms | +0,9 ms |
| Escriptori, tasques llargues després de 2 s | 5 (la més llarga, 215 ms) | 0 | |
| Escriptori, temps de fotograma p95 | 1000 ms | 892 ms | no es pot llegir (vegeu sota) |
| Mòbil CPU 4x, `render` (mediana) | 25,4 ms | 56,6 ms | +31,1 ms |
| Mòbil CPU 4x, tasques llargues després de 2 s | 16 (la més llarga, 792 ms) | 21 (la més llarga, 618 ms) | |
| Mòbil CPU 4x, temps de fotograma p95 | 1292 ms | 892 ms | no es pot llegir |

`render` és el temps de CPU d'una crida a `map._render` (col·locació de símbols i ordres de dibuix), que és el cost
d'etiquetes que un renderitzador per programari no amaga. Amb les fixtures, una sola passada va donar +5,4 ms a
l'escriptori i +5,2 ms al mòbil; la versió final de la prova (dues passades alternades), dins la tanda completa
de la suite i amb la màquina carregada, +22,6 ms i +13,8 ms.

El que aquestes xifres **no** diuen: sense GPU, SwiftShader fa uns 2 fotogrames per segon a 1440 x 900 (mediana 280
a 730 ms entre variants), així que el p95 de 20 ms de l'escriptori i de 40 ms del mòbil de l'SC-005 no es pot
confirmar ni refutar aquí; el temps de fotograma el domina el dibuix del terreny, el pendent i l'ombrejat, i canvia més
entre dues passades de la mateixa variant que entre variants. Les tasques llargues també surten sense etiquetes (el
pendent descodifica tessel·les mentre es gira). El cost de les etiquetes al fil principal va de +1 a +23 ms
per fotograma a l'escriptori i de +5 a +31 ms al mòbil emulat, segons la passada: el soroll és tan gran com
l'efecte, i només es pot dir que no és zero. Per decidir l'SC-005 cal córrer
`pnpm e2e perf.spec.ts -g orbit` en una màquina amb GPU, a la sessió d'ajust.

### SC-007: etiquetes darrere d'una carena amb pitch 70

Tres vistes fixes a z11,4 i pitch 70, amb el relleu (Mapterhorn en directe): Aneto des del sud (rumb 0), Aneto
des del nord-est (215°) i Pica d'Estats des de l'est (270°). Per cada etiqueta puntual en pantalla es tria un raig
des de la càmera fins al seu ancoratge i es mira si el terreny el talla més de 30 m (`queryTerrainElevation`).
Per a les que MapLibre ha col·locat, es dibuixa l'etiqueta sola sobre un mapa sense etiquetes i es compten els
píxels que canvien: més de 40 vol dir que es dibuixa. Les etiquetes amb línia de visió lliure (control) en canvien
entre 190 i 900.

| Vista | Arxius | Etiquetes puntuals en pantalla | Darrere el terreny | Col·locades | Dibuixades sobre la carena |
| --- | --- | --- | --- | --- | --- |
| Aneto des del sud | fixtures | 1196 | 306 | 6 | 6 |
| Aneto des del nord-est | fixtures | 384 | 53 | 0 | 0 |
| Pica d'Estats des de l'est | fixtures | 483 | 150 | 5 | 3 |
| Aneto des del sud | reals | 2127 | 417 | 6 | 6 (Aucazein, Orgibet, Saint-Lary, Génos, Siradan, Esparros) |
| Aneto des del nord-est | reals | 1154 | 200 | 3 | 3 (Seira, Bisaurri, Labuerda) |
| Pica d'Estats des de l'est | reals | 1337 | 425 | 6 | 5 (Boltaña, Ribera de Cardós, la Guingueta d'Àneu, Burg, Vilaller) |

(la prova només comprova les sis primeres col·locades de cada grup.) **L'SC-007 no es compleix.** MapLibre amaga
alguna etiqueta amb la profunditat del terreny (Esterri d'Àneu, Lladorre: 0 píxels), però les altres es dibuixen:
a la captura de l'Aneto des del sud, els noms del fons (Mazouau, Bareilles, Ferrère, Siradan) surten retallats per
la carena, amb la part de dalt del text a la vista, no del tot amagats. Amb els arxius reals, tots els noms darrere
d'una carena que es dibuixen són noms de poble o de vila del mapa base (`basemap-place-*`), de la plana o de les
valls del fons. Amb les fixtures també hi surt un cim baix, Malh Pujavaquèr (895 m), dibuixat a mitges. La captura
de cada vista (anell vermell a cada etiqueta dibuixada) s'adjunta a l'informe de Playwright. La prova no falla per
això: `SC007_ENFORCED` és `false` a `labels.spec.ts` i passarà a `true` amb el canvi que ho arregli.

Propostes (la decisió és de T013):

1. Esvair o amagar els noms de lloc llunyans a pitch alt, a l'estil: fer servir `['distance-from-camera']` i
   `['pitch']` (ja són a l'especificació d'estil) a `text-opacity` i `icon-opacity` de les capes `basemap-place-*`,
   amb un `step` que els porti a 0 més enllà d'una distància. Els símbols amb opacitat 0 encara ocupen lloc a la
   col·locació, així que cal mesurar si l'SC-003 millora o no. No cal canviar cap arxiu.
2. A la construcció (la proposta de T013 de "reduir la densitat llunyana"): pujar la zoom mínima de `village` de 10 a 11
   i la de `hamlet` a 13. Redueix el compte de l'SC-003 a pitch 62 (pobles: 47 a 73 etiquetes) i el d'SC-007 alhora, a
   canvi de menys pobles a z10.
3. Descartada: calcular amb un raig quines etiquetes queden darrere d'una carena i amagar-les al client. Costa més
   de 4 ms al fil principal per moviment de càmera i és més codi del que el problema val.

### SC-010: pes de tessel·les d'una pantalla de mòbil a z12 sobre la plana de Pau

Mòbil 390 x 844, z12, centre de la tessel·la 2046/1503 (-0,1318 E 43,1010 N), pendent apagat, mapa nou carregat
directament a la vista (`#12/lat/lng/rumb/pitch`). Bytes que baixa el navegador dels tres arxius de `/basemap-data/`
(`encodedBodySize`, amb les capçaleres i directoris de cada arxiu):

| Vista | Mapa base + capa pròpia, MB | Mapa base, tessel·les (sense comprimir) |
| --- | --- | --- |
| pitch 0 | 0,19 | 3 tessel·les, 171 KB |
| pitch 62, rumb 0 | 0,34 | 373 KB |
| pitch 62, rumb -18 (vista de Pirineus) | 0,44 | 414 KB |
| pitch 70, rumb 0 | 0,47 | 524 KB |
| pitch 62, rumb 180 | 0,59 | 691 KB |
| pitch 62, rumb -90 | 0,64 | 789 KB |
| pitch 70, rumb 180 | 0,70 | 887 KB |
| pitch 62, rumb 90 | **0,80** | 1036 KB |

El màxim mesurat és 0,80 MB, dins de l'1 MB de l'SC-010, i depèn molt del rumb. No s'ha pogut reproduir el 0,99 MB
de la nota de #90 (no consta el rumb ni el pitch d'aquella mesura); el marge real pot ser més estret amb un rumb
que carregui més tessel·les de plana. A cada pantalla, la capa pròpia fa 2 a 16 KB sense comprimir i l'arxiu dels Alps
costa 17 KB de capçalera i directori (2 peticions) encara que només es miri als Pirineus.

Pes per capa del mapa base a la vista més pesada (pitch 62, rumb 90, bytes de tessel·la sense comprimir):
`landuse` 910 KB (87,8 %), `places` 47 KB (4,5 %), `roads` 40 KB (3,9 %), `boundaries` 17 KB (1,6 %), `water` 16 KB
(1,5 %), `pois` 5 KB (0,5 %). Als altres rumbs, `landuse` és entre el 77 i el 89 %. L'estil només dibuixa `places`,
`roads` i `water` del mapa base (`label-layers.ts`): **`landuse`, `boundaries`, `pois`, `buildings`, `earth` i
`landcover` pesen prop del 90 % de les tessel·les i no es veuen mai.** Proposta: eliminar-les de `basemap.pmtiles`
en l'extracció (es pot fer copiant els camps de capa de cada tessel·la MVT sense descodificar-los), cosa que
deixaria el mapa base d'una pantalla en uns 0,1 MB i reduiria l'arxiu de 2,08 GB. És un canvi a `basemap-build` i
encaixa amb la reconstrucció de T014; no s'ha fet aquí.

### Què no s'ha mesurat

- El solapament d'etiquetes amb els controls (SC-003, segona frase).
- El temps de fotograma real (SC-005): cal GPU.
- El rumb i el pitch de la mesura de 0,99 MB de #90.
- Etiquetes darrere d'una carena als Alps (les tres vistes són als Pirineus; no hi ha cap raó per esperar-ho
  diferent, però no s'ha comprovat).

## T013: sessió d'ajust amb l'Alex (2026-12-21)

L'Alex ha mirat l'app amb els arxius reals dels Pirineus i els Alps, a 1440 x 900 i a 390 x 844, i ha fixat:

- Ciutats: a z5 i z6 només les grans (`min_zoom` de Protomaps 5 o menys); la resta, a partir de z7. Als Alps, a
  z6,5, passen de 45 a 8.
- Cims: la franja de dalt comença a z10, no a z9. A z9 queden serralades i viles.
- Pobles a partir de z10 i llogarets a partir de z13.
- Vista inclinada: els noms de lloc (ciutats, viles, pobles, llogarets, paratges) s'amaguen quan
  `distance-from-camera` passa de 3. Els cims no. Cal MapLibre 6.23: la 6.22 no coneix l'expressió i l'estil
  descartava les capes.
- SC-003: z11 a z12 passa de 60 a 75; la vista inclinada (45° o més) té un límit propi, 70 per sota de z11 i 140
  a z11 o més. A la vora de dalt d'una franja s'accepta passar-se'n per 1 a 3.
- SC-007: només els cims no es poden dibuixar sobre la carena que els tapa. L'Alex vol veure noms lluny, i alguns
  pobles llunyans hi surten.

Les franges són a `zoom-bands.ts` i a `ubac-muntanya.yml`. Els arxius de dades encara són els de T012: l'estil
amaga el que ara surt més tard, i T014 els reconstrueix.

### Mesura després de l'ajust

`UBAC_E2E_REAL=1 UBAC_E2E_PORT=5190 pnpm exec playwright test labels.spec.ts -g "density|ridge"` contra
`vite preview` amb `~/ubac-data`. 12 proves, 5,9 minuts.

Escriptori, 1440 x 900 (en negreta, el que passa del límit nou):

| Zoom | Límit | Cerler | Pirineus | Chamonix |
| --- | --- | --- | --- | --- |
| 6,5 | 20 | 4 | 5 | 8 |
| 8,9 | 20 | 12 | 16 | **23** |
| 9,5 | 35 | 10 | 9 | 11 |
| 10,9 | 35 | 35 | **36** | 33 |
| 11,6 | 75 | 61 | 66 | 74 |
| 12,9 | 75 | 21 | 25 | 34 |
| 13,5 | 80 | 69 | 18 | 37 |
| 11,6 amb pitch 62 | 140 | 116 | 138 | 84 |

Mòbil, 390 x 844: cap vista passa del límit. El màxim és 24 de 37 a z11,6 i 46 de 70 amb pitch 62 (Pirineus).

SC-007, etiquetes col·locades darrere d'una carena i dibuixades per sobre:

| Vista | Escriptori | Mòbil |
| --- | --- | --- |
| Aneto des del sud | 6 pobles | 4 pobles |
| Aneto des del nord-est | 3 pobles | 0 |
| Pica d'Estats des de l'est | 5 pobles i la serralada "Pyrénées" | la serralada "Pyrénées" |

Cap cim. Amb `SC007_ENFORCED` la prova ara falla si un cim surt per sobre d'una carena.

### Pobles a z10 (T014, 2026-12-21)

Amb els arxius de la T014 i tots els pobles a z10, els Pirineus feien 60 etiquetes a z10,5 (36 pobles) per a un
límit de 35. L'Alex tria que a z10, en vista plana, només surtin els pobles amb `population_rank` 4 de Protomaps
(51 de 910 a la zona central dels Pirineus); en vista inclinada, tots. Després, a 1440 x 900:

| Vista | Etiquetes | Límit |
| --- | --- | --- |
| Pirineus z10,5 | 36 (20 cims, 12 pobles, 4 viles) | 35 |
| Pirineus z10,9 | 31 | 35 |
| Cerler z10,5 | 29 | 35 |
| Chamonix z10,5 | **43** (25 cims, 15 pobles, 3 viles) | 35 |
| Chamonix z10,9 | 26 | 35 |
| z10,95 sobre 41,998 N 0,744 E amb pitch 70 | 52 (27 pobles) | 70 |

## T022: comprovació final (2026-12-21)

- `pnpm check`: passa.
- `pnpm build` i `pnpm perf:budget`: JS 348,7 KB gzip (pressupost 420), CSS 13,2 KB gzip (pressupost 30).
- SC-010 (15 KB gzip o menys afegits): abans de l'spec 002 (`c213306`, MapLibre 6.22) el JS feia 368,8 KB i el CSS
  12,5 KB. Ara el JS fa 20,1 KB menys i el CSS 0,7 KB més. La comparació inclou el pas a MapLibre 6.23, així que no
  aïlla el pes de l'spec 002, però el total queda per sota del de partida.
- e2e: al CI de la PR #147 (les captures de referència de Linux només surten d'allà).
