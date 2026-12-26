# Feature Specification: Butlletí d'allaus sobre el mapa

**Created**: 2026-12-22
**Status**: Primera versió senzilla. Colors aprovats per l'Alex el 2026-12-22
**Input**: Targeta #221. Petició de l'Alex: «altres vistes com alçada, neu, allaus».

## Context

Avui Ubac només enllaça els butlletins. Aquesta vista pinta cada zona amb el perill oficial del dia. En tocar-la, diu què en diu el butlletí. No calcula res: ensenya el que publica cada servei.

**Decisió de l'Alex**: els colors són els de l'escala oficial europea, inclòs el verd per al perill 1, sempre amb el número i la paraula. És l'única excepció a la norma de no fer servir verd.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure el perill del dia (Priority: P1)

Una esquiadora tria «Avalanche» al matí i veu el perill de cada zona dels Pirineus i els Alps.

**Independent Test**: amb un butlletí gravat, comprovar el color, el número i la paraula de tres zones.

**Acceptance Scenarios**:

1. **Given** la vista d'allaus, **Then** cada zona amb butlletí es pinta amb el color oficial del seu perill més alt del dia, amb el número a dins. La llegenda diu el dia i els cinc graus amb la paraula.
2. **Given** una zona sense butlletí per a aquell dia, **Then** surt ratllada i diu «No bulletin». Mai no es veu com a perill baix.
3. **Given** que les dades no arriben, **Then** el mapa ho diu, no pinta cap zona i manté l'enllaç als butlletins.
4. **Given** que el butlletí de demà ja està publicat, **Then** el puc triar.

### User Story 2 - Llegir el butlletí d'una zona (Priority: P1)

Toca la zona i llegeix el perill per altitud, els problemes, les orientacions i fins quan val.

**Acceptance Scenarios**:

1. **Given** una zona amb butlletí, **When** la toco, **Then** veig el nom, el perill per altitud si n'hi ha, els problemes amb l'orientació i l'altitud si n'hi ha, el servei que el publica, la validesa i l'enllaç al butlletí oficial.
2. **Given** un butlletí que ja no és vigent, **Then** diu «Expired» i fins quan valia.
3. **Given** un servei que no dona orientacions o altituds, **Then** ho diu i envia al butlletí, en lloc d'ometre-ho.

### Edge Cases

- **Dos perills el mateix dia** (matí i tarda): es pinta el més alt i el text diu tots dos.
- **Dos serveis al mateix lloc** (Itàlia): es pinta el més alt, i la fitxa diu els dos.
- **Una zona amb perill diferent per altitud**: es pinta el més alt a tota la zona, i ho diu la llegenda.
- **Fora de temporada**: cap zona té butlletí, i el mapa ho diu.
- **Canvi de dia amb l'app oberta**: es torna a demanar.
- **Tarda**: molts serveis tanquen el butlletí cap a les 16:00 o les 17:00. Des de les 16:00, amb el dia d'avui al mapa, la llegenda diu que en poden haver caducat i envia al de demà o als oficials.
- **Rellotge en una altra zona horària**: el dia és el dels Alps i els Pirineus.
- **Un valor desconegut o mal format**: compta com a «No bulletin».

## Requirements _(mandatory)_

- **FR-001**: Els graus, els problemes i les orientacions MUST ser els que publica el servei. L'app MAY triar quines files publicades corresponen a l'alçada i l'orientació d'un punt (spec 014, aprovat per l'Alex el 2026-12-24), i MUST NOT calcular cap grau propi ni fer servir els graus de pendent per pujar-lo o baixar-lo.
- **FR-002**: Cada zona MUST pintar-se amb el perill més alt del dia. La llegenda MUST dir «Highest danger of the day in each region. It can change with elevation and aspect.»
- **FR-003**: El color MUST anar sempre amb el número, i la llegenda i la fitxa MUST dir la paraula oficial. Els colors oficials van als tokens i només els fa servir aquesta vista.
- **FR-004**: «No bulletin», «Loading», «Expired» i error MUST ser estats diferents.
- **FR-005**: El servei, la validesa i l'enllaç al butlletí oficial MUST ser visibles a la fitxa, i el dia a la llegenda.
- **FR-006**: Cap text MUST dir ni suggerir que una zona o una pala és segura, tampoc amb perill 1 (constitució I). La llegenda diu «Danger 1 is not zero danger.»
- **FR-007**: La vista MUST ser una entrada del selector de la spec 006. Amb una altra vista activa no es demana cap butlletí, tret del de la zona d'un punt fixat (spec 014).
- **FR-008**: El crèdit MUST nomenar `avalanche.report` i el servei de cada zona.
- **FR-009**: Els butlletins MUST demanar-se directament a la font pública. Cap dada de l'usuari s'hi envia.
- **FR-010**: Abans de publicar l'app, cal el permís o la llicència de cada font (#221). Fins aleshores és per a proves privades.
- **FR-011**: Les orientacions MUST dibuixar-se en una rosa de vuit trossos, nord a dalt i amb la N, en color neutre, a cada problema i a les orientacions de tota la zona (Météo-France). Les lletres es mantenen per als lectors de pantalla. Sense orientacions al butlletí, «Aspects not given» i cap rosa. Si les de tota la zona no es poden llegir, la fitxa ho diu. Sempre que hi hagi una rosa, la fitxa MUST dir a la vista «Light sectors: aspects named in the bulletin.», un sol cop.
- **FR-012**: El grau de perill MUST anar en Atkinson Hyperlegible Next Bold al mapa, a la llegenda i a la fitxa.
- **FR-013**: Cap avís ni el text «Loading» o «Incomplete» MUST moure un botó o un enllaç de la llegenda. Excepció: si l'avís d'avui surt sol (passades les 16:00) amb la llegenda al límit d'alçada, el contingut es desplaça una vegada, i si la llegenda estava desplaçada avall, l'avís queda a dalt, fora de la vista.
- **FR-014** (#303): el terreny entre dues zones dibuixades que cap de les dues cobreix MUST sortir ratllat com una zona sense butlletí, i mai amb un nivell copiat del costat. Passa perquè cada servei dibuixa la seva vora. Excepció: on un segon servei (METEOMONT) sí que publica, es pinta amb el seu nivell (si n'hi ha dos, el més alt), i tocar-ho obre la seva fitxa. Aquestes franges no porten el número a sobre, com demana l'FR-003: són tan estretes que semblaria el de la zona del costat. El diu la fitxa. Les franges surten de `scripts/bulletin_gaps.py`: les de fins a 1 km d'amplada, i els forats envoltats de zones de fins a 2 km. Queden sense ratllar les de menys d'una hectàrea. Tocar una franja ratllada no obre cap fitxa. La targeta d'un punt hi continua dient el que diu la spec 014: a menys de 100 m d'una zona, el butlletí d'aquella zona; més lluny, «No bulletin region here».
- **FR-015**: En un telèfon dret, la fitxa d'una zona MUST poder-se arrossegar avall per veure el mapa. Petita, conserva el grau, la validesa, tots els avisos («Expired», el del grau 1, el de dades que no quadren), el servei i l'enllaç oficial; més avall es tanca.

## Success Criteria _(mandatory)_

- **SC-001**: amb els butlletins gravats d'un dia, el 100 % de les zones pintades coincideixen amb la font.
- **SC-002**: cap estat sense dades es pinta amb un color de l'escala; ho comprova un test.
- **SC-003**: les zones es veuen en 2 s o menys en mòbil simulat, un cop triada la vista.
- **SC-004**: cap tasca nova passa de 4 ms al fil principal, i axe no hi troba cap error.

## Fora d'abast

Pintar per altitud dins de cada zona, creuar el perill amb les pales, traduir el text dels butlletins i el text llarg de cada servei. Venen després.
