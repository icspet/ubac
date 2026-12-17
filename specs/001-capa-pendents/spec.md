# Feature Specification: Mapa 3D d'Europa amb capa de pendents

**Feature Branch**: `001-capa-pendents`
**Created**: 2026-12-14
**Status**: Approved
**Input**: Primer lliurable d'Ubac: un mapa 3D de tot Europa, en local, amb una capa que pinta el pendent del terreny per classes rellevants per a allaus.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure on el terreny passa de 30° (Priority: P1)

Una esquiadora de muntanya obre Ubac, va a la zona on vol sortir i activa la capa **Pendent**. El terreny en 3D es pinta per classes (30–35°, 35–40°, 40–45°, més de 45°) i una llegenda explica els colors. El terreny de menys de 30° queda sense pintar.

**Why this priority**: el pendent és la primera dada que es mira per planificar en terreny d'allaus i és la base de totes les capes futures (orientació, ATES, condicions per pala).

**Independent Test**: obrir l'app, anar als Pirineus, activar Pendent i comprovar que les canals i cares fortes es pinten i que la llegenda apareix.

**Acceptance Scenarios**:

1. **Given** el mapa carregat, **When** activo Pendent, **Then** apareix la capa sobre el relleu 3D i una llegenda amb les quatre classes, amb les xifres en tipografia mono.
2. **Given** la capa activa, **When** la desactivo, **Then** la capa i la llegenda desapareixen i l'estat es manté en recarregar la pàgina.
3. **Given** la capa activa a qualsevol zoom des de la zoom mínima fins a 16, **When** moc el mapa, **Then** les tessel·les de pendent apareixen sense errors a la consola. Per sota de la zoom mínima la capa no es pinta i la interfície diu "Zoom in to see slope". La zoom mínima la fixa la mesura de T014 (probablement entre 11 i 12). És una restricció nova: avui la capa es pinta des de z0.
4. **Given** la capa activa, **Then** l'atribució o la llegenda diu d'on surt la dada i que el pendent no indica el risc d'allaus.
5. **Given** la capa activa, **When** miro una zona, **Then** la llegenda diu la font i la resolució de la dada que hi ha sota el centre de la vista, és a dir, el punt central del llenç del mapa (per exemple "CNIG MDT02, 2 m"). Si la vista creua diverses fonts, la llegenda diu la del centre, i l'atribució del mapa cita la llicència de cada font en ús.
6. **Given** la capa activa i el mapa a una zoom per sota de la zoom de càlcul, **Then** la llegenda diu "Steepest class in each pixel when zoomed out, so steep ground can look larger." (la segona part l'ha de validar l'Alex).

---

### User Story 2 - Llegir el pendent i l'altitud d'un punt (Priority: P2)

En tocar o passar el ratolí per un punt, una fitxa petita mostra l'altitud (m) i el pendent (°) d'aquell punt.

**Why this priority**: les classes de color són aproximades; la xifra exacta ajuda a decidir en una canal concreta.

**Independent Test**: tocar una cara coneguda i comparar altitud i pendent amb un mapa oficial (ICGC o swisstopo), amb tolerància de ±30 m i ±3°.

**Acceptance Scenarios**:

1. **Given** el mapa en 3D, **When** toco un punt, **Then** veig l'altitud i el pendent amb xifres mono, en una fitxa que no tapa el punt.
2. **Given** un punt fora de les dades d'elevació, **Then** la fitxa diu "No data" i no mostra xifres.

---

### Edge Cases

- Dada gruixuda: on només hi ha el model global de 30 m (z12), les cares dretes i curtes poden llegir-se més baixes que a la realitat (a z12, error absolut màxim de 22,6° i mitjana de -4,9° en 16 cares trencades). La llegenda ho diu.
- Cobertura o `attribution.json` no disponibles (error de xarxa, bloqueig, URL canviada): la llegenda diu "Source unknown" amb l'atribució genèrica de Mapterhorn, i la capa no es bloqueja mai.
- Arxiu regional o tessel·la que falta: es torna a la tessel·la del planeta (z12) sense error visible.
- Vista allunyada: per sota de la zoom mínima la capa s'amaga i apareix "Zoom in to see slope"; mai es mostra un pendent suavitzat que pugui amagar cares dretes. Per sobre de la zoom mínima, cada píxel de sortida agafa la classe més alta que conté, sense fer mitjana del DEM.
- Zoom mínima del mapa: no es pot allunyar més enllà d'uns z5 (`minZoom` del mapa), de manera que no es veu el globus, però sí tots els Pirineus o els Alps per anar d'una regió a l'altra. Un enllaç directe (`#map=...`) o una vista desada per sota d'aquesta zoom es retalla a la zoom mínima del mapa, sense error. La zoom mínima de la capa de pendent (Zmin) és més alta.
- Vores de tessel·la: el pendent no pot mostrar línies ni costures visibles entre tessel·les (tasca de poliment).
- Zones planes o mar: sense pintar, sense errors.
- Latitud alta (Escandinàvia): la mida del píxel canvia amb la latitud i el càlcul ho ha de tenir en compte.
- Xarxa lenta o tessel·la que falla: el mapa segueix funcionant i la tessel·la queda buida.
- `prefers-reduced-motion`: cap animació en activar la capa.

## Requirements _(mandatory)_

### Functional Requirements

Definicions. **Zoom de càlcul (Zc)**: la zoom de la tessel·la DEM més fina que fa servir el càlcul. És z13, decidida a T011 (decisió 8). **Zoom mínima (Zmin)**: la zoom per sota de la qual la capa s'amaga, fixada per T014. **La vista**: el punt central del llenç del mapa. Les zooms són zooms de tessel·la de 512 px.

- **FR-001**: El mapa MUST mostrar el relleu 3D de tot Europa a partir d'un model d'elevació obert (Mapterhorn, PMTiles, codificació Terrarium).
- **FR-008**: El pendent MUST usar la millor dada oberta que hi hagi a cada lloc, no només a Catalunya. Per a zoom de mapa 13 o més, el sistema MUST llegir els arxius regionals de Mapterhorn (`https://download.mapterhorn.com/6-X-Y.pmtiles`, amb `X = x >> (z - 6)` i `Y = y >> (z - 6)`). Si l'arxiu o la tessel·la no hi són, MUST tornar a `planet.pmtiles` (z12) sobreescalat. No s'allotja res propi.
- **FR-009**: La zoom de càlcul del pendent MUST ser z13, constant per a tot Europa, tal com surt de la mesura de T011 i de la decisió 8. No es calcula amb dades més fines que z13.
- **FR-010**: Entre Zmin i Zc (la zoom de la vista és més baixa que Zc i no més baixa que Zmin), cada píxel de sortida MUST pintar la classe més alta que conté. El DEM no es redueix abans de calcular. Cap text de la interfície no pot dir "conservative" ni res que suggereixi que és la banda segura.
- **FR-013**: Per sota de la zoom mínima de pendent, la capa MUST estar amagada i la interfície MUST mostrar "Zoom in to see slope". El sistema MUST NOT mostrar mai un pendent suavitzat o reduït que pugui amagar cares dretes. Zmin i el màxim de tessel·les DEM filles per tessel·la de pendent els fixa T014 per mesura, també en un mòbil.
- **FR-014**: El mapa MUST tenir una zoom mínima pròpia (`minZoom`, uns z5; el valor exacte el confirma T014). L'usuari no pot allunyar-se per sota, i un enllaç directe o una vista desada per sota es retalla a aquesta zoom. La capa de pendent continua amagada per sota de Zmin (uns 11 a 12) amb "Zoom in to see slope".
- **FR-011**: La llegenda MUST mostrar la font i la resolució de la vista actual, calculades al centre de la vista amb les tessel·les de cobertura de Mapterhorn i `attribution.json` (una baixada per sessió). L'atribució del mapa MUST citar la font i la llicència correctes de cada font en ús. Si la cobertura o `attribution.json` fallen, la llegenda MUST dir "Source unknown" amb l'atribució genèrica de Mapterhorn, i la capa no es bloqueja. Són crides noves a tercers (Mapterhorn, el mateix servei que el DEM); la constitució VI ho permet i aquest requisit en dona el motiu.
- **FR-012**: La llegenda MUST mantenir "Slope is not avalanche danger." i MUST dir que les cares dretes i curtes poden llegir-se més planes on la dada és gruixuda, i que el pendent es calcula sobre trams d'uns 7 m.
- **FR-002**: El sistema MUST calcular el pendent a partir del model d'elevació al navegador, sense servidor propi.
- **FR-003**: La capa MUST pintar quatre classes: 30–35°, 35–40°, 40–45° i ≥45°, amb els colors `risc` de `@ubac/design-tokens`. Per sota de 30° no es pinta res.
- **FR-004**: L'usuari MUST poder activar i desactivar la capa amb un control accessible (teclat, lector de pantalla, 48 px).
- **FR-005**: El sistema MUST recordar l'estat de la capa entre sessions (localStorage).
- **FR-006**: La llegenda MUST indicar la font (Mapterhorn) i el text "Slope is not avalanche danger."
- **FR-007**: En tocar un punt, el sistema MUST mostrar altitud i pendent (US2).

### Key Entities

- **Tessel·la d'elevació**: imatge Terrarium de 512 px, z/x/y; elevació = R·256 + G + B/256 − 32768.
- **Tessel·la de pendent**: imatge RGBA de la mateixa mida amb el color de la classe de cada píxel.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Calcular una tessel·la de pendent de 512 px triga menys de 25 ms en un portàtil normal (mesurat a la prova de rendiment).
- **SC-002**: El pendent calculat difereix menys de 3° del d'un mapa oficial en 5 punts de control dels Pirineus. Es torna a mesurar amb les dades d'alta resolució (T018), amb almenys 40 punts més triats sense mirar la classe de la referència. Amb les dades de z12 no passa (Pedraforca, +4,0°; vegeu `validation.md`), i T010 (issue #9) es queda obert fins que passi.
- **SC-003**: El JS de l'app es manté per sota del pressupost (420 KB gzip).
- **SC-004**: Zero errors de consola en les proves e2e amb la capa activa.
- **SC-005**: La tria de zoom de càlcul (T011) es fa amb una referència de la mateixa resolució i origen que la dada, amb almenys 40 punts triats sense mirar la classe de la referència, i el resultat queda a `validation.md`.
- **SC-006**: A zoom de mapa 13 o més, una tessel·la de pendent segueix costant 5 tessel·les DEM i menys de 4 ms al fil principal (T019). A Zmin, no més de 16 tessel·les DEM filles per tessel·la de pendent (uns 2,5 MB); límit provisional que T014 pot refinar o contradir amb mesures, mòbil inclòs.

## Decisions (2026-12-17)

Preses per l'Alex amb l'evidència de `research-hires.md` i `validation.md`.

1. **Fidelitat**: el pendent ha de ser molt fidel, amb la millor dada oberta a tot Europa on existeixi, no només a Catalunya.
2. **Font**: llegir els arxius regionals de Mapterhorn (`6-X-Y.pmtiles`) per a zoom 13 o més. `planet.pmtiles` (z12) és la reserva on no hi ha arxiu o tessel·la. Sense allotjament propi de moment.
3. **Catalunya**: hem demanat a Mapterhorn el model ICGC de 5 m (issue 395). Si no es mou en unes poques setmanes, construirem les nostres tessel·les catalanes (T020, diferida i condicionada a aquest issue).
4. **Vista allunyada: decidit mostrar el pendent només on pot ser fidel.** Per sota de Zmin la capa s'amaga i la interfície diu "Zoom in to see slope"; mai no es mostra un pendent suavitzat que pugui amagar cares dretes. Es descarta mantenir la capa a totes les zooms. Entre Zmin i Zc es pinta la classe més alta de cada píxel de sortida, sense reduir el DEM. Text de la llegenda: "Steepest class in each pixel when zoomed out". Mai "conservative" ni paraules de banda segura. Motiu: reduir el DEM fa desaparèixer el 69 a 74 % de les cel·les 45+ a z10 en un model sobre l'ICGC; la classe màxima no en perd cap, però pinta 1,7 vegades l'àrea real a z12 i 3,1 a 3,6 a z10, i la llegenda ho diu. Motiu de Zmin: calcular a la resolució fina costa 4^n tessel·les DEM. Ordres de magnitud, no mesures: amb Zc = z14, una tessel·la de pendent a z12 vol 16 tessel·les DEM (uns 2,5 MB), a z10 256 (uns 46 MB i uns 10 s de CPU), a z8 4.096 (uns 740 MB); amb Zc = z13, 4, 64 i 1.024. Zmin (probablement 11 o 12) i el màxim de tessel·les filles es fixen per mesura a T014.
5. **Zoom mínima del mapa**: el mapa no es pot allunyar més enllà d'uns z5, així que no es veu el globus però sí tots els Pirineus o els Alps. Dues zooms diferents: la del mapa (uns z5) i la de la capa de pendent (Zmin, uns 11 a 12). El valor exacte el fixa la mesura de T014.
6. **Llegenda i atribució**: font i resolució de la vista actual, amb les tessel·les de cobertura i `attribution.json` de Mapterhorn, atribució correcta per font, "Slope is not avalanche danger.", el missatge "Zoom in to see slope" i l'avís que les cares curtes i dretes poden llegir-se més planes on la dada és gruixuda.
7. **Pregunta oberta, primera tasca (T011), resolta a la decisió 8**: calcular a z13 o a z14, constant o per regió. L'evidència és mixta: z14 guanya a Suïssa i al terreny trencat de Catalunya; a Aragó i als Pirineus francesos l'error puja de z13 a z14; a Catalunya llisa la cua 45+ és pitjor a z14 (error màxim 17,2° contra 12,4° a z12, tot i que l'error mitjà millora: -3,1° contra -4,9°). Es mesura contra una referència adequada abans de publicar, i les tasques d'implementació en depenen.

8. **Zc = z13 a tot arreu (T011, l'Alex, 2026-12-18)**: el color del pendent vol dir el pendent sobre trams d'uns 7 m (la cel·la de z13, finestra de Horn de 21 m), l'escala de 5 m de T010 i SC-002. Motiu: les cares curtes i dretes no s'han d'alisar, i z12 (cel·la de 14 m) en llegeix una classe per sota en 64 de 251 punts pintats contra 33 a z13. Sense taula per regió. Amb vista allunyada, les tessel·les DEM filles per tessel·la de pendent són 4, 16 i 64 a z12, z11 i z10. Mesures i les dues branques d'escala a `validation.md`. La llegenda diu que el pendent es calcula sobre trams d'uns 7 m.

## Assumptions

- L'arxiu `planet.pmtiles` i els arxius regionals `6-X-Y.pmtiles` de Mapterhorn són accessibles amb CORS des del navegador. Mapterhorn permet l'ús comercial, la memòria cau i l'allotjament propi (https://mapterhorn.com/faq).
- Mapterhorn no fa servir el LiDAR 5 m de l'ICGC; a Catalunya serveix MDT02 i MDT05 del CNIG. Hem demanat que l'afegeixin (https://github.com/mapterhorn/mapterhorn/issues/395).
- Andorra es tracta com a no verificada: no hi ha cap DEM obert oficial per comparar.
- Els colors `risc` són provisionals fins a validar-los amb esquiadors.
