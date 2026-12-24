# Feature Specification: Vistes del mapa (selector i altitud)

**Created**: 2026-12-22
**Status**: Primera versió senzilla, segons la norma de l'Alex: «primer construir grans blocs, i despres refinar»
**Input**: Targetes #224 i #222. Petició de l'Alex: «altres vistes com alçada, neu, allaus».

## Context

Avui hi ha un botó que activa el pendent. Aquesta feature el canvia per un selector on cada vista nova té el seu lloc. La primera vista nova és l'altitud. El butlletí d'allaus (#221) i la neu (#176) s'hi afegiran amb la seva pròpia spec.

El 2026-12-24 (#264) el filtre del terreny (spec 003) passa a ser una vista més, «Filter». Abans era un botó a part que es pintava sobre qualsevol vista, i la trama sobre els colors de pendent costava de llegir.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Triar què veig al mapa (Priority: P1)

Un esquiador obre el selector, tria «Elevation» i el mapa es pinta per altitud. Torna a «Slope» amb un toc.

**Independent Test**: passar per les tres vistes amb el ratolí i amb el teclat i comprovar el mapa i la llegenda de cadascuna.

**Acceptance Scenarios**:

1. **Given** el mapa obert, **When** obro el selector, **Then** veig «Relief», «Slope» i «Elevation», i quina hi ha activa.
2. **Given** una vista activa, **When** en trio una altra, **Then** la substitueix. Mai no n'hi ha dues de color alhora.
3. **Given** una vista triada, **When** recarrego la pàgina, **Then** es manté. Qui tenia el pendent activat abans del canvi el continua tenint.

### User Story 2 - Llegir l'altitud d'un cop d'ull (Priority: P1)

Una esquiadora tria «Elevation» i veu què queda per sobre de 2.500 m.

**Independent Test**: a l'Aneto, comparar el color d'un punt amb l'altitud que diu la fitxa.

**Acceptance Scenarios**:

1. **Given** la vista d'altitud, **Then** el terreny es pinta per franges de 500 m, i la llegenda diu l'altitud de cada color i la font de la dada.
2. **Given** la vista d'altitud, **Then** es continuen llegint el relleu, els noms i una línia GPX oberta.

### Edge Cases

- **Vista desada desconeguda o emmagatzematge bloquejat**: s'obre «Relief», sense errors.
- **Sense dades de relleu**: no es pinta cap color.
- **Europa de lluny**: les franges baixes no tapen els noms.

## Requirements _(mandatory)_

- **FR-001**: El mapa MUST tenir una sola vista de color alhora, triada en un selector accessible amb teclat, lector de pantalla i zones de 48 px.
- **FR-002**: Afegir una vista MUST voler dir afegir una entrada a una llista, sense tocar el selector.
- **FR-003**: La vista triada MUST mantenir-se entre sessions i MUST respectar el que ja hi havia desat per al pendent. L'adreça de la pàgina també la diu, i la d'un enllaç guanya a la desada: el format és a la spec 003, FR-006 (#218).
- **FR-004**: La vista d'altitud MUST pintar-se del relleu que el mapa ja baixa, amb colors freds o neutres dels tokens. No hi ha cap color càlid ni verd.
- **FR-005**: La vista de pendent, la seva llegenda i els seus textos MUST NOT canviar. (Després, la targeta #241 en mou part darrere la "i": spec 001, FR-006 i FR-012.)
- **FR-007**: La vista «Filter» MUST seguir la spec 003: en triar-la s'obre el seu panell, no té llegenda a part i el que s'hi ha posat es guarda mentre es mira una altra vista (#264).
- **FR-006**: Cap text MUST relacionar una altitud amb neu, seguretat o condicions (constitució I).

## Success Criteria _(mandatory)_

- **SC-001**: en 20 punts, la franja pintada és la de l'altitud de la fitxa, amb un marge de 30 m.
- **SC-002**: canviar de vista no torna a baixar el relleu.
- **SC-003**: axe no hi troba cap error, i `pnpm perf:budget` passa sense pujar cap límit.

## Fora d'abast

Cota lliure amb control lliscant, franges configurables, dues vistes barrejades i afinar els colors. Es refinen després.
