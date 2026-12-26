# Feature Specification: Dibuixar una línia i veure'n els gràfics

**Created**: 2026-12-22
**Status**: Primera versió senzilla. Ordre aprovat per l'Alex: després del butlletí (#221) i abans del filtre (#156)
**Input**: Targetes #175 i #200. Petició de l'Alex: «dibuixar una linia amb el ratoli, i veure grafics de com evolucionara el pendent, alçada,...»

## Context

Un esquiador vol mirar una línia abans de fer-la: on comença, quant baixa i on hi ha els trams drets. Aquesta feature li deixa dibuixar-la sobre el relleu i en mostra l'altitud i el pendent. Els mateixos gràfics serveixen per a un GPX obert (spec 004, històries 2 i 3).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Dibuixar una línia (Priority: P1)

Toca «Draw», marca punts pala avall i la línia es dibuixa sobre el relleu.

**Independent Test**: dibuixar cinc punts amb el ratolí i cinc amb el dit, moure'n un, desfer i esborrar.

**Acceptance Scenarios**:

1. **Given** el mode de dibuix, **When** toco el mapa, **Then** s'hi afegeix un punt i la línia hi arriba.
2. **Given** una línia, **When** arrossego un punt, **Then** la línia i els gràfics canvien.
3. **Given** una línia, **Then** puc desfer l'últim pas i esborrar-la tota.
4. **Given** el mode de dibuix, **When** arrossego el mapa, **Then** el mapa es mou i no s'afegeix cap punt.
5. **Given** que surto del mode de dibuix, **Then** la línia es queda i tocar el mapa torna a llegir un punt.

### User Story 2 - Veure com evoluciona (Priority: P1)

Sota la línia hi ha l'altitud i el pendent al llarg del recorregut.

**Independent Test**: una línia sobre un relleu inventat d'altitud i pendent coneguts.

**Acceptance Scenarios**:

1. **Given** una línia de dos punts o més, **Then** veig la distància, la pujada, la baixada i dos gràfics: altitud i pendent. El de pendent és una sola línia: l'alçada és la inclinació de la línia dibuixada i el color, la classe de pendent del terreny en aquell punt.
2. **Given** el gràfic, **When** hi passo el ratolí, el dit o les fletxes, **Then** un punt marca el lloc al mapa i llegeixo l'altitud, el pendent del terreny i la inclinació de la línia, cadascun amb el seu nom.
3. **Given** un terreny de 30° o més, **Then** la línia del gràfic hi té el color de la seva classe, igual que el mapa, encara que la línia el travessi en pla.
4. **Given** un GPX obert, **Then** veig els mateixos números i gràfics.

### User Story 3 - Amagar d'on surto (Priority: P2)

Amb un GPX obert, retallo l'inici i el final (spec 004, història 3).

### Edge Cases

- **Tram sense dades de relleu**: el gràfic hi té un forat i ho diu. No s'uneix amb una recta.
- **Un sol punt**: no hi ha gràfics, i es diu que en cal un altre.
- **Línia de desenes de quilòmetres**: es llegeixen menys punts per metre, i cada columna del gràfic és el punt amb el pendent de terreny més alt dels que s'hi llegeixen; la inclinació de la línia és la d'aquell mateix punt.
- **GPX i línia dibuixada alhora**: n'hi ha una. Començar a dibuixar amb un GPX obert pregunta abans de treure'l, i obrir un GPX amb una línia dibuixada també.

## Requirements _(mandatory)_

- **FR-001**: Dibuixar MUST funcionar amb ratolí i amb dit, amb zones de 48 px. Amb teclat, MUST poder-se afegir el centre del mapa.
- **FR-002**: El color del gràfic de pendent MUST ser la classe del pendent del terreny, amb els mateixos graus que la fitxa del punt. L'alçada MUST ser la inclinació de la línia (ajustada als punts de 15 m a cada costat, sense signe; la lectura diu si puja o baixa). El text i la lectura MUST anomenar tots dos valors de manera que no es puguin confondre, i el del terreny MUST poder-se llegir sense color. On falta una dada hi ha un forat, mai un pendent baix. Si es coneix el terreny però no la inclinació de la línia (un GPX sense altituds en un tram, o menys de 10 m amb altituds del relleu), la classe del terreny es veu en una franja a dalt del gràfic, i el text ho diu. Cada pendent diu d'on surt, al costat dels gràfics.
- **FR-008**: Els punts s'uneixen amb una corba suau (Catmull-Rom centrípeta, a la meitat del camí entre la recta i la corba sencera: `CURVE_AMOUNT`) que passa per tots els punts i no s'allunya de la recta més d'un 15 % del tram. La corba és la línia: la distància, el desnivell i el pendent es llegeixen sobre la corba.
- **FR-009**: Obrir un GPX amb una línia dibuixada de dos punts o més MUST preguntar abans de treure-la.
- **FR-010**: Un punt tocat mentre es carrega el relleu MUST tornar al lloc tocat quan arriba.
- **FR-003**: Els números i els gràfics MUST ser els mateixos per a una línia dibuixada i per a un GPX.
- **FR-004**: Quan el gràfic resumeix diversos punts en un, MUST quedar-se amb el pendent més alt.
- **FR-005**: Cap text MUST dir ni suggerir que una línia és segura, recomanada o fàcil, i no hi ha puntuacions (constitució I). Sempre es veu «Terrain above and beside the line can avalanche too.»
- **FR-006**: La línia es queda al navegador. MUST NOT enviar-se enlloc ni guardar-se en tancar la pestanya.
- **FR-011**: Una línia acabada es pot exportar com a GPX (spec 004, FR-013).
- **FR-007**: Les decisions 9 a 11 del pla de la spec 004 (desnivell, altitud i retall) valen aquí.

La decisió 4 de la spec 004 deia de no mostrar el pendent màxim d'un GPX, perquè un sol número convida a comparar. El gràfic de pendent, que l'Alex ha demanat, el deixa veure tram a tram. L'Alex la va canviar el 2026-12-26 (#304): el número surt ara al resum del terreny, també en una línia dibuixada (spec 004, FR-014).

## Success Criteria _(mandatory)_

- **SC-001**: en 50 punts d'una línia, els graus i l'altitud del gràfic coincideixen amb la fitxa del punt.
- **SC-002**: en una línia de 5 km, els gràfics surten en 1 s o menys a l'escriptori i 2 s o menys en mòbil simulat, amb el relleu ja llegit.
- **SC-003**: moure's pel gràfic no fa cap render de React per fotograma, i cap tasca passa de 4 ms al fil principal.
- **SC-004**: axe no hi troba cap error, i no hi ha cap dependència nova.

## Fora d'abast

Enganxar la línia als camins, desar i compartir rutes, calcular temps i proposar rutes.
