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
