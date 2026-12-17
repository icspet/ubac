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
3. **Given** la capa activa a qualsevol zoom des de la zoom mínima fins a 16, **When** moc el mapa, **Then** les tessel·les de pendent apareixen sense errors a la consola. Per sota de la zoom mínima la capa no es pinta i la interfície diu "Zoom in to see slope". La zoom mínima la fixa la mesura de T014 (probablement entre 11 i 12).
4. **Given** la capa activa, **Then** l'atribució o la llegenda diu d'on surt la dada i que el pendent no indica el risc d'allaus.
5. **Given** la capa activa, **When** miro una zona, **Then** la llegenda diu la font i la resolució de la dada que hi ha sota la vista (per exemple "CNIG MDT02, 2 m"), i l'atribució del mapa cita la llicència de cada font en ús.
6. **Given** la capa activa i el mapa allunyat, **Then** la llegenda diu "Steepest class in each pixel when zoomed out".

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

- Dada gruixuda: on només hi ha el model global de 30 m (z12), les cares dretes i curtes poden llegir-se més baixes que a la realitat (a z12 s'han mesurat fins a 22° per sota en cares trencades). La llegenda ho diu.
- Arxiu regional o tessel·la que falta: es torna a la tessel·la del planeta (z12) sense error visible.
- Vista allunyada: per sota de la zoom mínima la capa s'amaga i apareix "Zoom in to see slope"; mai es mostra un pendent suavitzat que pugui amagar cares dretes. Per sobre de la zoom mínima, cada píxel de sortida agafa la classe més alta que conté, sense fer mitjana del DEM.
- Vores de tessel·la: el pendent no pot mostrar línies ni costures visibles entre tessel·les (tasca de poliment).
- Zones planes o mar: sense pintar, sense errors.
- Latitud alta (Escandinàvia): la mida del píxel canvia amb la latitud i el càlcul ho ha de tenir en compte.
- Xarxa lenta o tessel·la que falla: el mapa segueix funcionant i la tessel·la queda buida.
- `prefers-reduced-motion`: cap animació en activar la capa.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: El mapa MUST mostrar el relleu 3D de tot Europa a partir d'un model d'elevació obert (Mapterhorn, PMTiles, codificació Terrarium).
- **FR-008**: El pendent MUST usar la millor dada oberta que hi hagi a cada lloc, no només a Catalunya. Per a zoom de mapa 13 o més, el sistema MUST llegir els arxius regionals de Mapterhorn (`https://download.mapterhorn.com/6-X-Y.pmtiles`, amb `X = x >> (z - 6)` i `Y = y >> (z - 6)`). Si l'arxiu o la tessel·la no hi són, MUST tornar a `planet.pmtiles` (z12) sobreescalat. No s'allotja res propi.
- **FR-009**: La zoom màxima de càlcul del pendent (z13 o z14, constant o per regió) MUST sortir de la mesura de T011, no d'una suposició. No es calcula amb dades més fines que z14.
- **FR-010**: Per sobre de la zoom mínima i sota la zoom de dades fines, cada píxel de sortida MUST pintar la classe més alta que conté. El DEM no es redueix abans de calcular. Cap text de la interfície no pot dir "conservative" ni res que suggereixi que és la banda segura.
- **FR-013**: Per sota de la zoom mínima de pendent, la capa MUST estar amagada i la interfície MUST mostrar "Zoom in to see slope". El sistema MUST NOT mostrar mai un pendent suavitzat o reduït que pugui amagar cares dretes. La zoom mínima la fixa T014 per mesura, amb un màxim de tessel·les DEM per tessel·la de pendent.
- **FR-011**: La llegenda MUST mostrar la font i la resolució de la vista actual, calculades amb les tessel·les de cobertura de Mapterhorn i `attribution.json`. L'atribució del mapa MUST citar la font i la llicència correctes de cada font en ús.
- **FR-012**: La llegenda MUST mantenir "Slope is not avalanche danger." i MUST dir que les cares dretes i curtes poden llegir-se més planes on la dada és gruixuda.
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
- **SC-002**: El pendent calculat difereix menys de 3° del d'un mapa oficial en 5 punts de control dels Pirineus. Es torna a mesurar amb les dades d'alta resolució (T017). Amb les dades de z12 no passa (Pedraforca, +4,0°; vegeu `validation.md`), i T010 (issue #9) es queda obert fins que passi.
- **SC-003**: El JS de l'app es manté per sota del pressupost (420 KB gzip).
- **SC-004**: Zero errors de consola en les proves e2e amb la capa activa.
- **SC-005**: La tria de zoom de càlcul (T011) es fa amb una referència de la mateixa resolució i origen que la dada, amb punts no triats per la classe de la referència, i el resultat queda a `validation.md`.
- **SC-006**: A zoom de mapa 13 o més, una tessel·la de pendent segueix costant 5 tessel·les DEM i menys de 4 ms al fil principal (T018). A la zoom mínima, el nombre de tessel·les DEM per tessel·la de pendent no passa d'un màxim fixat i mesurat a T014.

## Decisions (2026-12-17)

Preses per l'Alex amb l'evidència de `research-hires.md` i `validation.md`.

1. **Fidelitat**: el pendent ha de ser molt fidel, amb la millor dada oberta a tot Europa on existeixi, no només a Catalunya.
2. **Font**: llegir els arxius regionals de Mapterhorn (`6-X-Y.pmtiles`) per a zoom 13 o més. `planet.pmtiles` (z12) és la reserva on no hi ha arxiu o tessel·la. Sense allotjament propi de moment.
3. **Catalunya**: hem demanat a Mapterhorn el model ICGC de 5 m (issue 395). Si no es mou en unes poques setmanes, construirem les nostres tessel·les catalanes (T019, diferida i condicionada a aquest issue).
4. **Vista allunyada**: es pinta la classe més alta de cada píxel de sortida, sense reduir el DEM. Text de la llegenda: "Steepest class in each pixel when zoomed out". Mai "conservative" ni paraules de banda segura. Motiu: reduir el DEM fa desaparèixer el 69 a 74 % de les cel·les 45+ a z10 en un model sobre l'ICGC; la classe màxima no en perd cap, però pinta 1,7 vegades l'àrea real a z12 i 3,1 a 3,6 a z10, i la llegenda ho ha de deixar clar. Per no pagar 4^n tessel·les DEM, la capa només es mostra des d'una zoom mínima (T014, probablement entre 11 i 12); per sota s'amaga amb "Zoom in to see slope". Decisió de l'Alex: mostrar el pendent només on pot ser fidel, mai un pendent suavitzat que amagui cares dretes.
5. **Llegenda i atribució**: font i resolució de la vista actual, amb les tessel·les de cobertura i `attribution.json` de Mapterhorn, atribució correcta per font, "Slope is not avalanche danger." i l'avís que les cares curtes i dretes poden llegir-se més planes on la dada és gruixuda.
6. **Pregunta oberta, primera tasca (T011)**: calcular a z13 o a z14, constant o per regió. L'evidència és mixta: z14 guanya a Suïssa i al terreny trencat de Catalunya; a Aragó i als Pirineus francesos l'error puja de z13 a z14; a Catalunya llisa la cua 45+ és pitjor a z14 (17,2°) que a z12 (12,4°). Es mesura contra una referència adequada abans de publicar, i les tasques d'implementació en depenen.

## Assumptions

- L'arxiu `planet.pmtiles` i els arxius regionals `6-X-Y.pmtiles` de Mapterhorn són accessibles amb CORS des del navegador. Mapterhorn permet l'ús comercial, la memòria cau i l'allotjament propi (https://mapterhorn.com/faq).
- Mapterhorn no fa servir el LiDAR 5 m de l'ICGC; a Catalunya serveix MDT02 i MDT05 del CNIG. Hem demanat que l'afegeixin (https://github.com/mapterhorn/mapterhorn/issues/395).
- Andorra es tracta com a no verificada: no hi ha cap DEM obert oficial per comparar.
- Els colors `risc` són provisionals fins a validar-los amb esquiadors.
