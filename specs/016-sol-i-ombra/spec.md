# Feature Specification: Sol i ombra per dia i hora

**Feature Branch**: `223-sun-shade`
**Created**: 2026-12-24
**Status**: Aprovat per l'Alex el 2026-12-25, amb les dues propostes de «Decisions».
**Input**: Targeta #223

## Context

A l'hivern, saber quines pales toca el sol a cada hora ajuda a triar on esquiar. Es calcula amb la posició del sol i el relleu que el mapa ja té, comptant l'ombra de les muntanyes del voltant. No calen dades noves.

El mapa diu on toca el sol. No diu com és la neu (constitució I).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure el sol i l'ombra a una hora (Priority: P1)

Tria «Sun», mou l'hora i veu avançar l'ombra per la vall.

**Independent Test**: un relleu inventat amb una carena, on l'ombra es pot calcular a mà, i captures reals a l'Aneto i a Chamonix.

**Acceptance Scenarios**:

1. **Given** la vista «Sun», **Then** surt el dia d'avui i l'hora actual del lloc, i les zones a l'ombra es veuen més fosques i blaves. El relleu s'il·lumina des d'on és el sol, perquè una pala assolellada no surti més fosca que l'ombra.
2. **Given** una vall tapada per una carena, **When** el sol és darrere la carena, **Then** el fons de la vall surt a l'ombra encara que el terreny miri al sol.
3. **Given** la vista activa, **When** moc l'hora, **Then** l'ombra es torna a pintar i el mapa continua responent.
4. **Given** el sol sota l'horitzó, **Then** es llegeix «The sun is down» i tot surt a l'ombra.

### User Story 2 - Saber què compta i què no (Priority: P1)

**Independent Test**: la llegenda i el relleu que no carrega.

**Acceptance Scenarios**:

1. **Given** la vista activa, **Then** la llegenda diu el dia, l'hora, la font del relleu i que és una estimació que no compta núvols ni arbres.
2. **Given** que falta relleu del voltant, **Then** aquella zona no surt com si tingués sol: surt en gris, i la llegenda diu que falten dades.

### Edge Cases

- **Vora de les dades**: una zona amb relleu del voltant incomplet es marca com a desconeguda, no com a assolellada.
- **Relleu que no s'ha pogut llegir**: queda com a desconegut i es torna a demanar sol, també quan torna la connexió. «Try again» hi continua sent. El que la font no té no es torna a demanar.
- **Canvi d'hora**: l'hora és la d'Europa central, també els dies que canvia.
- **Mapa vist de lluny**: per sota d'un zoom mínim no es calcula, i es llegeix que cal acostar-se.
- **Moure l'hora de pressa**: només compta l'última hora demanada.

## Requirements _(mandatory)_

- **FR-001**: L'ombra MUST comptar el relleu fins a 20 km en direcció al sol.
- **FR-002**: El càlcul MUST fer-se al navegador i fora del fil principal (constitució V).
- **FR-003**: L'ombra MUST pintar-se en blau fosc. Els colors càlids són per al pendent i les allaus (constitució II).
- **FR-004**: L'ombra MUST poder-se distingir sense dependre només del color: el valor del punt tocat diu «Sun» o «Shade».
- **FR-005**: Una zona sense prou dades MUST NOT semblar assolellada.
- **FR-006**: Cap text MUST parlar de l'estat de la neu ni suggerir que una pala és segura o millor a una hora. La llegenda diu: «Sun and shade from the terrain, an estimate. Clouds and trees are not counted.» L'Alex va treure el 2026-12-26 la frase sobre la neu i, de la «i», els 20 km i la font. La font del relleu (Mapterhorn) MUST continuar al crèdit del mapa.
- **FR-007**: El dia i l'hora MUST poder-se canviar amb el teclat i amb controls de 48 px.

## Success Criteria _(mandatory)_

- **SC-001**: En un relleu inventat, la vora de l'ombra cau a menys d'un píxel del relleu del lloc calculat a mà.
- **SC-002**: La posició del sol difereix menys de 0,1° d'una taula publicada en deu casos.
- **SC-003**: En moure l'hora, la nova ombra surt en 300 ms o menys a l'iPhone 13 i a l'OPPO, i cap tasca del fil principal passa de 4 ms.
- **SC-004**: Es comparen quatre captures reals amb fotos o webcams amb hora coneguda.

## Fora d'abast

Hores de sol acumulades del dia, núvols, arbres, temperatura i estat de la neu. L'enllaç amb el dia i l'hora pot venir després.

## Decisions

Acceptades per l'Alex el 2026-12-25:

1. Una vista pròpia, «Sun», en lloc d'una capa a sobre de les altres. Una ombra blava sobre els colors de pendent els canviaria i es podrien llegir malament.
2. L'hora és la del lloc que es mira, no la del telèfon. Tota la zona coberta fa servir l'hora d'Europa central.
3. El dia es tria en un calendari propi, no en el del navegador. L'Alex ho va demanar el 2026-12-26.
