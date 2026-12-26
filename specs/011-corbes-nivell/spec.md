# Feature Specification: Corbes de nivell

**Created**: 2026-12-24
**Status**: Primera versió senzilla. Petició de l'Alex: línies fines, amb l'altitud escrita, i que es puguin treure
**Input**: Targeta #173

## Context

Un esquiador vol llegir l'altitud i la forma del terreny com en un mapa topogràfic. Les corbes són una capa que s'afegeix a qualsevol vista i que es pot treure.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Posar i treure les corbes (Priority: P1)

A la llista de vistes hi ha, a sota i a part, l'interruptor «Contour lines».

**Independent Test**: obrir la llista, prémer l'interruptor, veure les línies, recarregar i tornar-lo a prémer.

**Acceptance Scenarios**:

1. **Given** una primera visita, **Then** l'interruptor és apagat i no es llegeix, calcula ni carrega res de les corbes.
2. **Given** qualsevol vista, **When** premo l'interruptor, **Then** les corbes surten sobre la vista, la vista no canvia, la llista continua oberta i res no es mou.
3. **Given** les corbes enceses, **When** recarrego, **Then** continuen enceses.
4. **Given** les corbes enceses, **When** premo l'interruptor, **Then** desapareixen.

### User Story 2 - Llegir-hi l'altitud (Priority: P1)

**Acceptance Scenarios**:

1. **Given** un zoom de 14 o més on hi ha dada fina (zoom 13 d'elevació), **Then** hi ha una corba cada 20 m i, cada 100 m, una de més gruixuda amb l'altitud escrita. **Given** dada gruixuda reescalada, **Then** només les de cada 100 m.
2. **Given** un zoom de 12 o 13, **Then** hi ha una corba cada 100 m i, cada 500 m, una de més gruixuda amb l'altitud escrita.
3. **Given** un zoom per sota de 12, **Then** no n'hi ha cap, i la fila de l'interruptor diu «Zoom in» sense moure res.
4. **Given** que m'acosto, **Then** les corbes de 100 m es queden on eren, amb el mateix gruix, i les de 20 m hi apareixen al mig. Cap corba canvia de forma en passar d'un zoom a l'altre a partir del 13.

### Edge Cases

- **Sense dades de relleu**: no hi ha línia. Mai una corba a 0 m ni una paret entre dades i buit.
- **Vora entre tessel·les**: les línies continuen d'una tessel·la a l'altra.
- **Vora entre dades fines i gruixudes**: les línies continuen. Es poden desplaçar lleugerament, perquè les dues fonts no mesuren el mateix.
- **Pla exactament a una cota**: la línia ressegueix la vora del pla, no l'omple.
- **Lluny en una vista inclinada**: les tessel·les llunyanes són de menys zoom i porten l'equidistància de 100 m.

## Requirements _(mandatory)_

- **FR-001**: L'interruptor MUST ser a la llista de vistes, separat de les vistes, amb rol `switch`, zona de 48 px i icona del joc de l'app (línia, i plena quan és encès). La llista MUST cabre sense barra de desplaçament a 390x844, 320x568 i 844x390.
- **FR-002**: Apagat per defecte. Es desa al dispositiu. No va a l'enllaç compartit.
- **FR-003**: Les línies MUST sortir del mateix model d'elevació que l'app ja llegeix (Mapterhorn), per la mateixa memòria cau. Cada tessel·la de corbes llegeix l'elevació del seu mateix zoom (fins al 13), perquè la forma no salti quan arriba la següent. Cap font de dades nova i cap crèdit nou: el de Mapterhorn ja surt al mapa.
- **FR-004**: El càlcul MUST anar fora del fil principal. El codi es carrega la primera vegada que s'encén.
- **FR-005**: Color neutre dels tokens, línies amb un gruix que depèn de l'altitud i no del zoom (cada 500 m, cada 100 m i la resta), sota els noms i la línia de l'usuari. No han de tapar el color de les classes de pendent. Sobre el relleu gris (Relief i Filter) són clares (`grafit-400`); sobre el terreny pintat (Slope, Elevation i Avalanche), fosques (`grafit-950`). La línia de l'usuari MUST quedar sobre les corbes, i l'ordre de les altres capes no canvia. Una xifra pot caure sobre la línia.
- **FR-007**: Si no s'ha pogut llegir l'elevació d'alguna tessel·la, l'interruptor MUST dir «Some are missing», sense moure res.
- **FR-006**: L'altitud s'escriu en metres, com la dels cims («2400 m»), en Mono.

## Success Criteria _(mandatory)_

- **SC-001**: amb l'interruptor apagat, cap petició ni cap codi nou.
- **SC-002**: moure el mapa amb les corbes enceses no afegeix tasques llargues al fil principal.
- **SC-003**: el JavaScript creix 4,2 KB comprimits (l'objectiu eren menys de 4) i el pressupost no puja.

## Decisions per confirmar

- **Dos colors segons la vista.** Cap gris sol es llegeix a la vegada sobre el relleu fosc i sobre el groc o el blanc. Amb tot, les línies clares es veuen poc als vessants més il·luminats, i les fosques poc al terreny sense pintar de la vista de pendent.
- **Zoom mínim 12 i canvi a 20 m al zoom 14.** Amb 20 m al zoom 13 les línies es toquen als pendents drets.
- **La llista es queda oberta** en prémer l'interruptor, perquè es vegi l'estat i no salti res.
- **Resolució.** Les corbes llegeixen l'elevació del seu zoom (canviat el 2026-12-26: abans en llegien un menys i canviaven de forma en acostar-se).

## Fora d'abast

Triar l'equidistància, posar les corbes a l'enllaç compartit, cotes puntuals i corbes a partir de dades més fines que el zoom 13.
