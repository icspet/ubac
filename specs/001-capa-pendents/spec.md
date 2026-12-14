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
3. **Given** la capa activa a qualsevol zoom entre 8 i 16, **When** moc el mapa, **Then** les tessel·les de pendent apareixen sense errors a la consola.
4. **Given** la capa activa, **Then** l'atribució o la llegenda diu d'on surt la dada i que el pendent no indica el risc d'allaus.

---

### User Story 2 - Llegir el pendent i l'altitud d'un punt (Priority: P2)

En tocar o passar el ratolí per un punt, una fitxa petita mostra l'altitud (m) i el pendent (°) d'aquell punt.

**Why this priority**: les classes de color són aproximades; la xifra exacta ajuda a decidir en una canal concreta.

**Independent Test**: tocar una cara coneguda i comparar altitud i pendent amb un mapa oficial (ICGC o swisstopo), amb tolerància de ±30 m i ±3°.

**Acceptance Scenarios**:

1. **Given** el mapa en 3D, **When** toco un punt, **Then** veig l'altitud i el pendent amb xifres mono, en una fitxa que no tapa el punt.
2. **Given** un punt fora de les dades d'elevació, **Then** la fitxa diu "Sense dades" i no mostra xifres.

---

### Edge Cases

- Vores de tessel·la: el pendent no pot mostrar línies ni costures visibles entre tessel·les (tasca de poliment).
- Zones planes o mar: sense pintar, sense errors.
- Latitud alta (Escandinàvia): la mida del píxel canvia amb la latitud i el càlcul ho ha de tenir en compte.
- Xarxa lenta o tessel·la que falla: el mapa segueix funcionant i la tessel·la queda buida.
- `prefers-reduced-motion`: cap animació en activar la capa.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: El mapa MUST mostrar el relleu 3D de tot Europa a partir d'un model d'elevació obert (Mapterhorn, PMTiles, codificació Terrarium).
- **FR-002**: El sistema MUST calcular el pendent a partir del model d'elevació al navegador, sense servidor propi.
- **FR-003**: La capa MUST pintar quatre classes: 30–35°, 35–40°, 40–45° i ≥45°, amb els colors `risc` de `@ubac/design-tokens`. Per sota de 30° no es pinta res.
- **FR-004**: L'usuari MUST poder activar i desactivar la capa amb un control accessible (teclat, lector de pantalla, 48 px).
- **FR-005**: El sistema MUST recordar l'estat de la capa entre sessions (localStorage).
- **FR-006**: La llegenda MUST indicar la font (Mapterhorn) i el text "El pendent no indica el risc d'allaus."
- **FR-007**: En tocar un punt, el sistema MUST mostrar altitud i pendent (US2).

### Key Entities

- **Tessel·la d'elevació**: imatge Terrarium de 512 px, z/x/y; elevació = R·256 + G + B/256 − 32768.
- **Tessel·la de pendent**: imatge RGBA de la mateixa mida amb el color de la classe de cada píxel.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Calcular una tessel·la de pendent de 512 px triga menys de 25 ms en un portàtil normal (mesurat a la prova de rendiment).
- **SC-002**: El pendent calculat difereix menys de 3° del d'un mapa oficial en 5 punts de control dels Pirineus.
- **SC-003**: El JS de l'app es manté per sota del pressupost (420 KB gzip).
- **SC-004**: Zero errors de consola en les proves e2e amb la capa activa.

## Assumptions

- La resolució del model gratuït (unes desenes de metres a zoom baix) és suficient per a aquesta primera versió; la resolució fina per zones és una feina posterior.
- L'arxiu `planet.pmtiles` de Mapterhorn és accessible amb CORS des del navegador.
- Els colors `risc` són provisionals fins a validar-los amb esquiadors.
