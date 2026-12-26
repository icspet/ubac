# Feature Specification: La línia segueix els camins

**Feature Branch**: `243-snap-to-paths`
**Created**: 2026-12-24
**Status**: Aprovat per l'Alex: el bloc i que vingui apagat. La resta són propostes: vegeu «Decisions per confirmar».
**Input**: Targeta #243

## Context

L'aproximació sovint va per un camí o una pista, i marcar-ne cada revolt és feixuc. Amb aquesta opció encesa, el tram entre dos punts segueix els camins del mapa. A mà es continua dibuixant fora dels camins, que és on s'esquia.

La prova de dades del 2026-12-24 (comentari a #243) va llegir uns 8 x 8 km al voltant de sis llocs. Els camins del mapa base, d'OpenStreetMap, formen una xarxa que es pot seguir si s'uneixen els extrems solts que tenen un camí a menys de 8 m. No cal cap servei extern.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Seguir un camí (Priority: P1)

Encén «Follow paths», toca l'aparcament i el refugi, i la línia puja pel camí.

**Independent Test**: dos punts sobre una xarxa inventada, i una captura real a l'Aneto i a Chamonix.

**Acceptance Scenarios**:

1. **Given** el mode de dibuix, **Then** «Follow paths» hi és i està apagat.
2. **Given** l'opció encesa i dos punts a prop d'un camí, **When** marco el segon, **Then** el tram segueix el camí més curt entre tots dos.
3. **Given** una línia amb trams de les dues menes, **When** encenc o apago l'opció, **Then** els trams ja fets no canvien.
4. **Given** un tram que segueix un camí, **When** moc un dels seus punts, **Then** es torna a calcular. Desfer torna exactament a la línia d'abans.
5. **Given** la línia acabada, **Then** els números, els gràfics i el GPX exportat són els de la línia que es veu.

### User Story 2 - Saber quan no en segueix cap (Priority: P1)

**Independent Test**: un punt lluny de tot camí, dos camins que no es toquen i les dades que no carreguen.

**Acceptance Scenarios**:

1. **Given** un punt sense cap camí a prop, o dos punts sense connexió, **Then** el tram va recte, es dibuixa diferent dels que segueixen un camí i es llegeix «No path to follow in the map data. Straight line.»
2. **Given** que els camins no s'han pogut carregar, **Then** es llegeix «Cannot load paths. Straight line.» i es pot tornar a provar.

### Edge Cases

- **Punts molt separats**: la cerca té un límit de distància amb un sol nom al codi. Passat el límit, el tram va recte i es diu.
- **Volta molt llarga**: si el camí, amb els dos trossos rectes per arribar-hi, fa més de quatre vegades la distància recta, el tram va recte i es diu. Un pont o una vall pel mig no han de donar una sorpresa de quilòmetres.
- **El punt cau al costat del camí**: la línia comença al punt tocat i va recta fins al camí. Si aquest tros fa més de 30 m, es dibuixa discontinu, com els trams rectes.
- **Dos camins que es creuen a diferent alçada**: les dades no sempre ho distingeixen. La línia es veu i es pot corregir amb un punt més.
- **Un punt nou abans que arribi la resposta de l'anterior**: cada tram rep la seva, i una resposta vella no canvia res.

## Requirements _(mandatory)_

- **FR-001**: «Follow paths» MUST ser un control del mode de dibuix, de 48 px, apagat en obrir la pàgina.
- **FR-002**: Cada tram MUST recordar si segueix un camí. Encendre o apagar l'opció només afecta els trams nous i els que es mouen.
- **FR-003**: Els trams que segueixen un camí MUST passar per la geometria del camí, sense la corba suau de la spec 008 (FR-008), que el retallaria als revolts. Els altres trams la conserven.
- **FR-004**: Un tram recte amb l'opció encesa MUST distingir-se sense dependre del color.
- **FR-005**: La cerca MUST fer-se al navegador amb els camins del mapa base. Els punts MUST NOT enviar-se enlloc (spec 008, FR-006). El servidor del mapa veu quines tessel·les es demanen, com ara.
- **FR-006**: La cerca MUST fer-se fora del fil principal (constitució V).
- **FR-007**: Cap text MUST dir ni suggerir que un camí és segur, recomanat, obert o practicable a l'hivern (constitució I). En encendre l'opció es llegeix «Paths from OpenStreetMap. A path can need scrambling or climbing. In winter it can be buried or cross avalanche terrain.»
- **FR-008**: Ubac MUST NOT proposar destins ni alternatives: només uneix els punts que marca l'usuari.

## Success Criteria _(mandatory)_

- **SC-001**: En deu parells de punts reals, cinc als Pirineus i cinc als Alps, la línia segueix el camí que es veu al mapa. Es comproven mirant captures.
- **SC-002**: Un tram de 5 km surt en 1 s o menys amb els camins ja baixats, també en mòbil simulat.
- **SC-003**: Seguir camins no allarga la pitjor tasca del fil principal més d'un 10 % o 1 ms, el que sigui més gran, respecte de dibuixar sense l'opció, i el JS es queda dins del límit de 450 KB sense cap dependència nova.

SC-003 canviat el 2026-12-25 i acceptat per l'Alex: deia «cap tasca passa de 4 ms», i dibuixar sense l'opció ja en té de 7 ms pel pintat del mapa, el panell i els gràfics ([validation.md](validation.md)). La primera cerca, que llegeix tessel·les, no s'ha mesurat al fil principal.

## Fora d'abast

Pistes d'esquí i remuntadors, triar entre pujada i baixada, evitar terreny dret, calcular temps i proposar rutes.

## Decisions per confirmar

1. L'opció es diu «Follow paths».
2. També segueix pistes i carreteres petites, però no carreteres grans.
3. El camí triat és el més curt.
4. Es busca un camí a 30 m del punt tocat o a 24 px de la pantalla, el que sigui més gran, i mai a més de 300 m. De lluny un dit no és més precís, però un camí a més de 300 m ja és un altre lloc.
