# Feature Specification: Perill oficial al punt

**Created**: 2026-12-24
**Status**: Esborrany. L'Alex vol el bloc (2026-12-24). El canvi de norma de sota espera la seva aprovació, i no es construeix res abans.
**Input**: Petició de l'Alex: «perill al punt si que ho vull», sense el text complet del butlletí

## Context

La fitxa d'una zona diu el perill per altitud i els problemes amb les orientacions. Qui mira una pala ha de buscar pel seu compte quina fila li toca. La targeta del punt ja en sap l'alçada i l'orientació: pot triar la fila i ensenyar-la.

## Canvi de norma que cal aprovar

La spec 007 diu avui, a la FR-001, que els graus i els problemes no s'interpreten ni es barregen amb el pendent. I a la FR-007, que amb una altra vista activa no es demana cap butlletí. Proposta:

> **FR-001**: Els graus, els problemes i les orientacions MUST ser els que publica el servei. L'app MAY triar quines files publicades corresponen a l'alçada i l'orientació d'un punt (spec 014), i MUST NOT calcular cap grau propi ni fer servir els graus de pendent per pujar-lo o baixar-lo.
>
> **FR-007**: (s'hi afegeix) Un punt fixat MAY demanar el butlletí de la seva zona en qualsevol vista.

## Fora d'aquesta feature

El text complet del servei, la traducció, pintar el mapa per altitud o orientació, un índex de risc propi, el perill al llarg d'una línia i la vista d'allaus, que continua amb la fitxa de zona.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Llegir el perill oficial d'aquest punt (Priority: P1)

**Independent Test**: fixar un punt al nord i un al sud de la mateixa zona amb un butlletí gravat.

**Acceptance Scenarios**:

1. **Given** un butlletí amb 2 per sota de 1.800 m i 3 per sobre, **When** fixo un punt a 2.300 m, **Then** la targeta diu «3 Considerable», la franja «above 1800 m», el servei i fins quan val.
2. **Given** un problema publicat per a N, NE i E, **When** el punt mira al NE i és dins de la franja, **Then** surt el problema, amb les orientacions publicades.
3. **Given** el mateix butlletí, **When** el punt mira al S, **Then** el grau de perill continua a la vista i el text diu «The bulletin names no problem for this aspect and elevation. The danger level still applies.»
4. **When** obro el detall, **Then** veig totes les files i tots els problemes de la zona, i l'enllaç oficial.

### User Story 2 - No enganyar quan no se sap (Priority: P1)

**Acceptance Scenarios**:

1. **Given** que no hi ha butlletí, no es pot llegir, ha caducat o no carrega, **Then** la targeta ho diu, amb un text diferent per a cada cas i l'enllaç oficial.
2. **Given** una franja que depèn del límit del bosc, **Then** surt el grau més alt de les files possibles i ho diu.
3. **Given** un punt pla o sense orientació, **Then** surten els problemes de la seva alçada amb les orientacions publicades, sense triar-ne cap.
4. **Given** un problema sense orientacions publicades, **Then** surt sempre que l'alçada hi encaixi, amb «Aspects not given».

### Edge Cases

- **A prop del límit d'una franja**: a menys de 100 m d'alçada, surt el grau més alt de les dues files.
- **A prop del límit d'una orientació**: a menys de 10 graus, compten totes dues.
- **Matí i tarda**: surten els dos graus amb el seu període.
- **Dos serveis al mateix lloc**: surten tots dos, el més alt primer.
- **Suïssa i Liechtenstein**: només el grau de la zona i l'enllaç, com ara.
- **Punt a la frontera de dues zones**: la zona que toca el punt, amb el seu nom a la vista.

## Requirements _(mandatory)_

- **FR-001**: El grau MUST ser sempre un dels publicats per a aquella zona i aquell dia. En cas de dubte, el més alt dels que hi poden correspondre.
- **FR-002**: El grau MUST sortir sempre abans que els problemes, i MUST quedar a la vista encara que cap problema coincideixi amb el punt.
- **FR-003**: Cap text ni color MUST dir ni suggerir que un punt fora dels problemes publicats és segur, millor o recomanable (constitució I).
- **FR-004**: La targeta MUST dir que el butlletí és per a tota una zona i no per a aquella pala.
- **FR-005**: El grau de pendent i el perill MUST anar separats a la targeta, sense cap valor que els combini.
- **FR-006**: El servei, la validesa i l'enllaç oficial MUST ser visibles.
- **FR-007**: MUST NOT enviar-se enlloc el punt exacte: es demanen els mateixos fitxers públics de zona que ara.
- **FR-008**: La línia MUST NOT moure els graus ni el botó de tancar en arribar, també a 390 px.

## Success Criteria _(mandatory)_

- **SC-001**: En 20 punts de butlletins reals, de quatre serveis o més, la fila triada és la que tria una persona amb el butlletí oficial al davant.
- **SC-002**: Una prova recorre totes les orientacions i alçades d'un butlletí gravat i comprova que el grau no surt mai per sota del publicat per a aquella franja.
- **SC-003**: Una prova comprova que cap estat deixa la targeta sense grau i sense explicació.

## Decisions per confirmar

1. El canvi de les FR-001 i FR-007 de la spec 007, tal com surt a dalt.
2. El perill surt a la targeta en totes les vistes, i no només en obrir un detall.
3. Els marges de 100 m i 10 graus, que són una proposta de prudència i no una norma de cap servei.
