# Feature Specification: Estacions de neu

**Feature Branch**: `176-snow-stations`
**Created**: 2026-12-28
**Status**: Esborrany. L'Alex ha decidit el 2026-12-28 començar per les estacions, amagar les mesures de més de 48 hores i arribar més enllà dels Pirineus. La resta són suposicions: vegeu «Suposicions per confirmar».
**Input**: Targeta #176, primera entrega: Pirineus i Alps francesos

## Context

La vista «Winter» dibuixa una neu simulada i no diu res d'avui. La previsió (spec 012) dona el que calculen dos models. Falta el que s'ha mesurat: quants centímetres hi ha a cada estació i de quan és la mesura.

Dues fonts obertes donen gruix mesurat als Pirineus francesos i catalans i als Alps francesos. El 28 de desembre, 95 estacions tenien una mesura de menys de 48 hores: 75 de Météo-France i 20 de Meteocat.

## Decisions de l'Alex (2026-12-28)

1. Primer les estacions; la foto de satèl·lit, després.
2. Una mesura de més de 48 hores no s'ensenya.
3. També hi ha d'haver estacions de fora dels Pirineus. Primera entrega: Pirineus i Alps francesos. Després, Suïssa, i buscar fonts a Itàlia i Àustria.

## Fora d'aquesta entrega

L'estació més propera a la targeta d'un punt, Suïssa, Itàlia, Àustria, Aragó i Andorra, la neu nova, l'evolució dels últims dies i la foto de satèl·lit. **El gruix no es pinta mai sobre el terreny**: entre estacions no se sap, i un color faria veure que sí.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure quanta neu s'ha mesurat (Priority: P1)

Tria «Stations» i veu un punt per estació amb els centímetres al costat. En toca una i llegeix el nom, l'altitud, l'hora i la font.

**Independent Test**: amb respostes inventades de les dues fonts, triar la vista, llegir els números i obrir una estació amb el dit i amb el teclat.

**Acceptance Scenarios**:

1. **Given** els Pirineus o els Alps francesos, **When** trio «Stations», **Then** surt un punt a cada estació amb mesura de 48 hores o menys, i el gruix en cm on hi cap.
2. **Given** moltes estacions juntes, **Then** un número pot no sortir, però el punt sí, sempre.
3. **Given** una estació, **When** la toco, **Then** una targeta en diu el nom, l'altitud, el gruix, el dia i l'hora, quantes hores fa i la font.
4. **Given** el mapa amb el focus, **When** premo Enter, **Then** s'obre l'estació més propera al centre d'entre les que es veuen.
5. **Given** una targeta oberta, **When** toco on no n'hi ha cap, premo Escape o la tanco, **Then** marxa i el focus torna al mapa.
6. **Given** una altra vista, **Then** no es demana res a cap de les dues fonts.

### User Story 2 - No llegir-hi més del que hi ha (Priority: P1)

**Independent Test**: llegir la llegenda i la targeta a 390 px, amb una font tallada, amb les dues i en un lloc sense estacions.

**Acceptance Scenarios**:

1. **Given** la vista activa, **Then** es llegeix sempre, sense obrir res, que el número val per a aquell lloc, que no diu res dels vessants del voltant ni de l'estabilitat, i que on no hi ha estació no vol dir que no hi hagi neu.
2. **Given** una mesura de més de 24 hores, **Then** el punt és un anell buit, i la llegenda diu què vol dir.
3. **Given** una mesura que passa de 48 hores amb la vista oberta, **Then** desapareix en un minut o menys, i la seva targeta també.
4. **Given** una estació que mesura zero, **Then** diu «0 cm». **Given** una casella buida, **Then** compta l'última mesura que sí que hi és, si no té més de 48 hores.
5. **Given** una font que falla, **Then** es veuen les estacions de l'altra, i la llegenda diu quina falta i deixa tornar-ho a provar. Si falla en tornar-la a demanar, es queden les mesures que ja hi havia, fins a les 48 hores.
6. **Given** cap estació a la pantalla, **Then** la llegenda ho diu.

### Edge Cases

- **1 i 2 de gener**: el fitxer de Météo-France és d'un any natural (UTC). Es llegeixen el de l'any i el de l'anterior. Aquests dos dies, si el nou encara no existeix (404), no és cap error; si falta el de l'any anterior, sí.
- **Hores**: les dues fonts són en UTC (Meteocat ho diu a la descripció de la columna `data_lectura`, que marca l'inici de la mitja hora). Es mostren en l'hora del dispositiu, com la previsió.
- **Mesura del futur**: fins a una hora es pren per bona; més enllà, es descarta.
- **Unitats**: Météo-France en metres, Meteocat en centímetres. Tot es mostra en cm sencers.
- **Valors impossibles**: negatius, de més de 1.000 cm o que no són un número es descarten, com una casella buida.
- **Una estació sense lloc o sense altitud**: sense lloc no surt; sense altitud, la targeta diu «Elevation unknown».
- **Noms**: es treu el sufix «NIVO», els guions baixos i l'altitud entre parèntesis. La resta queda com l'escriu la font.
- **Glaceres i corbes de nivell**: com a «Relief», perquè la vista no pinta el terreny. La glacera es ratlla i la llegenda en porta l'avís (spec 002, FR-023).
- **Mentre es dibuixa una línia**: un toc hi afegeix un punt i no obre cap estació.
- **Sense connexió o resposta que no s'entén**: és una font que falla.

## Requirements _(mandatory)_

- **FR-001**: «Stations» MUST ser una entrada més del selector de vistes, també a l'adreça de la pàgina (`view=stations`), i apart de «Winter».
- **FR-002**: La llegenda MUST mostrar sempre: «Snow depth measured at each station. It says nothing of the slopes around it, nor of stability.» i «No station does not mean no snow.» La targeta d'una estació MUST portar la primera. On el panell d'una línia tapa la llegenda, les porta el panell, com a «Winter» (spec 019, FR-002).
- **FR-003**: La llegenda MUST enllaçar els butlletins oficials (constitució I), dir què volen dir el punt ple («Under 24 h old») i l'anell («24 to 48 h old»), i citar les dues fonts.
- **FR-004**: Darrere de la «i» MUST dir: «Readings over 48 h old are not shown. Some are automatic and not checked yet: a few centimetres can be an error of the sensor.» i «No stations yet from Aragon, Andorra, Switzerland, Italy or Austria.»
- **FR-005**: Cada mesura MUST portar font, dia i hora, i quantes hores fa.
- **FR-006**: Els punts i els números MUST fer servir colors freds o neutres de `design-tokens`, iguals per a qualsevol gruix: cap escala de color (constitució II).
- **FR-007**: En aquesta vista no hi ha la targeta de punt: un pendent al costat d'un gruix es llegiria com una valoració, igual que a «Avalanche» (spec 007, FR-001).
- **FR-008**: Càrrega en curs, font que falla i cap estació a la vista MUST veure's diferents. Mentre es carrega no es diu que no n'hi ha.
- **FR-009**: Cap text MUST dir ni suggerir que un lloc és segur o practicable (constitució I).
- **FR-010**: Les peticions MUST anar sense galetes ni adreça de la pàgina, i no diuen on mira l'usuari: són les mateixes per a tothom. La resposta es guarda en memòria 30 minuts i es torna a demanar si la vista continua oberta.
- **FR-011**: El fitxer de Météo-France MUST llegir-se fora del fil principal (constitució V).
- **FR-012**: El JS MUST quedar dins del límit de 500 KB. El límit no s'apuja.
- **FR-013**: El crèdit del mapa MUST citar cada font mentre la vista és activa, amb enllaç.
- **FR-014**: Cada font MUST poder-se treure amb un canvi en un sol lloc.

## Fonts i permisos

| Font | Què se'n llegeix | Llicència |
|---|---|---|
| [Météo-France, xarxa nivometeorològica](https://www.data.gouv.fr/datasets/archive-reseau-nivo-meteorologique) | `nivo_AAAA.csv.gz`, un fitxer al dia amb mesures del dia d'abans | [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): citar la font i la data |
| [Meteocat, XEMA](https://analisi.transparenciacatalunya.cat/d/nzvn-apee), variable 38 | Les últimes 48 hores i la [taula d'estacions](https://analisi.transparenciacatalunya.cat/d/yqwd-vj5e) | Per aclarir, vegeu a sota |

**Meteocat, abans de publicar l'aplicació.** Els dos textos no diuen el mateix (llegits el 2026-12-28):

- La fitxa enllaça la [llicència oberta de la Generalitat](https://administraciodigital.gencat.cat/ca/dades/dades-obertes/informacio-practica/llicencies/), que permet reutilitzar i transformar citant la font i la data. Hi afegeix que, si un conjunt té una llicència o avís propi, preval aquest.
- La descripció del conjunt diu «Propietat intel·lectual i industrial de METEOCAT» i remet al seu [avís legal](https://www.meteo.cat/wpweb/avis-legal/). Aquest deixa reutilitzar la informació que no té drets de propietat intel·lectual, citant la font i la data, i per a la que en té demana una llicència a Meteocat.

La fitxa també classifica el conjunt com a «Dades d'Alt Valor». Cal que Meteocat ho confirmi per escrit abans d'obrir l'aplicació al públic. Si diu que no, es treu la font (FR-014).

**Privacitat**: el navegador es connecta a dos serveis nous, que reben la IP de qui obre la vista i res més.

## Success Criteria _(mandatory)_

- **SC-001**: Amb les fonts reals, els gruixos, altituds i hores de deu estacions (cinc de cada font) coincideixen amb les dades originals.
- **SC-002**: A 390 px, les dues frases de FR-002 es llegeixen sense desplaçar res.
- **SC-003**: La feina al fil principal en arribar les dades no passa de 10 ms a l'ordinador.
- **SC-004**: `pnpm perf:budget` passa.

## Suposicions per confirmar

1. La vista es diu «Stations».
2. A partir de 24 hores la mesura es marca com a vella amb un anell. Les de França hi surten gairebé sempre així: el fitxer es publica cap a les 6.30 UTC amb mesures del matí d'abans.
3. En aquesta vista un toc no dona pendent ni altitud d'un punt.
4. Meteocat hi és mentre l'aplicació no és pública, i es confirma la llicència abans de publicar-la.
