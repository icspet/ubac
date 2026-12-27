# Feature Specification: Obrir un GPX i veure'l en 3D

**Feature Branch**: `004-obrir-gpx`
**Created**: 2026-12-21
**Status**: Aprovada per l'Alex el 2026-12-22
**Input**: Targeta #161, que surt de la idea de l'Alex: «molaria compartir una baixada amb els teus amics, que vegin el recorregut que has fet en un video o algo aixi».

## Context

Qui grava una sortida amb el rellotge o amb el mòbil la pot exportar en GPX. Ubac encara no el sap obrir. Aquesta feature fa que l'usuari triï un fitxer i vegi la línia sobre el relleu, amb la distància, el desnivell i el perfil.

És la base del vídeo (#162), l'enllaç del pla (#163) i el pòster (#164). Aquí no es comparteix res: el fitxer es llegeix al navegador i no surt del dispositiu.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure la meva baixada sobre el terreny (Priority: P1)

Un esquiador arrossega el GPX del dissabte sobre el mapa. La càmera vola fins a la línia i la veu enganxada al relleu, amb l'inici i el final marcats.

**Why this priority**: és el resultat de la targeta; la resta en depèn.

**Independent Test**: obrir un GPX de prova i comprovar que la línia es dibuixa, que la càmera l'enquadra i que no surt cap petició amb dades del fitxer.

**Acceptance Scenarios**:

1. **Given** el mapa obert, **When** trio un GPX amb el botó o l'arrossego, **Then** la línia es veu sobre el relleu i la càmera l'enquadra sencera (hi salta amb `prefers-reduced-motion`).
2. **Given** una línia oberta, **When** giro i inclino el mapa, **Then** la línia segueix el terreny i les classes de pendent es llegeixen al seu voltant.
3. **Given** una línia oberta, **When** la trec, **Then** desapareix i no en queda cap còpia al navegador.
4. **Given** un fitxer que no és un GPX, que és buit o que és massa gran, **Then** un missatge diu què passa, i el mapa i la línia que hi hagués es queden com estaven.
5. **Given** qualsevol fitxer, **Then** ni les coordenades, ni les hores, ni el nom del fitxer surten del dispositiu.

---

### User Story 2 - Llegir el recorregut (Priority: P2)

Amb la línia oberta, l'esquiador veu la distància, el desnivell de pujada i de baixada, i el perfil. Passa el dit pel perfil i un punt es mou per la línia.

**Why this priority**: és el que dona sentit a la línia un cop s'ha vist, i el vídeo i el pòster reaprofiten aquests números.

**Independent Test**: obrir un GPX sintètic de distància i desnivell coneguts i comparar els números.

**Acceptance Scenarios**:

1. **Given** una línia oberta, **Then** veig la distància, la pujada, la baixada i les altituds màxima i mínima, amb la font de l'altitud.
2. **Given** el perfil, **When** hi passo el dit, el ratolí o les fletxes, **Then** un punt marca el lloc a la línia i es llegeix l'altitud.
3. **Given** un GPX sense altituds, **Then** el perfil surt del relleu i la interfície ho diu.

---

### User Story 3 - Amagar d'on surto (Priority: P3)

L'esquiador no vol que es vegi on aparca. Retalla els primers 300 m de la línia abans de fer-ne una captura.

**Why this priority**: la targeta ho demana, però només és imprescindible quan es pugui compartir (#162 a #164).

**Independent Test**: retallar l'inici i el final i comprovar que la línia, els números i el perfil fan servir només el tram que queda.

**Acceptance Scenarios**:

1. **Given** una línia oberta, **When** en retallo l'inici o el final, **Then** el tram retallat desapareix del mapa, dels números i del perfil.
2. **Given** una línia retallada, **When** desfaig el retall, **Then** torna a ser sencera. El fitxer original no canvia mai.

---

### Edge Cases

- **Diversos trams o pistes al mateix fitxer**: es dibuixen tots, i els salts entre trams no s'uneixen amb una recta ni sumen distància.
- **Rutes (`rte`) sense pistes (`trk`)**: es dibuixen igual. Un fitxer que només té punts (`wpt`) diu que no té cap línia.
- **Pujada en remuntador**: compta com a pujada. No s'endevina què és remuntador i què no.
- **Soroll del GPS**: aturat, el GPS suma metres i desnivell que no existeixen. El desnivell es calcula amb un llindar, i el pla diu quin.
- **Error d'uns metres al costat d'una cresta**: la línia pot sortir a l'altre vessant. Es dibuixa el que diu el fitxer, sense corregir-lo.
- **Dades personals del fitxer** (pulsacions, dispositiu, nom de l'autor): no es llegeixen ni es mostren.
- **Fora dels Pirineus i els Alps**: la línia es veu sobre el relleu general, i la capa de pendent diu que no té dades.
- **XML maliciós**: el fitxer no pot carregar res de fora ni posar HTML a la pàgina. El nom de la pista es mostra com a text.
- **Mòbil**: el botó obre el selector de fitxers del sistema. Arrossegar és només una drecera d'escriptori.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: L'usuari MUST poder obrir un fitxer GPX 1.0 o 1.1 amb un botó, i a l'escriptori també arrossegant-lo.
- **FR-002**: El fitxer MUST llegir-se al navegador. Cap dada del fitxer MUST enviar-se enlloc. Les tessel·les del mapa que es demanen en enquadrar la línia revelen la zona que es mira, igual que en moure el mapa a mà. Per fer el gràfic del pendent es demanen a Mapterhorn totes les tessel·les z13 per on passa la línia, també quan el fitxer porta altituds: això revela el corredor de la línia, amb una precisió d'uns 3,5 km.
- **FR-003**: La línia MUST seguir el relleu i distingir-se sobre neu, sobre roca i sobre les quatre classes de pendent. El color surt dels tokens i no és càlid ni verd, tret dels trams drets (FR-015).
- **FR-004**: La línia MUST NOT acolorir-se per velocitat ni risc, i la interfície MUST NOT comparar línies ni donar punts, rècords o rànquings. El pendent del terreny s'hi marca segons la FR-015 (canviat per l'Alex el 2026-12-26).
- **FR-005**: La interfície MUST mostrar distància, pujada, baixada i altituds màxima i mínima, i dir si l'altitud és del fitxer o del relleu.
- **FR-006**: El perfil MUST poder-se recórrer amb el dit, el ratolí i el teclat.
- **FR-007**: L'usuari MUST poder retallar l'inici i el final. Tot el que en surti més endavant (vídeo, enllaç, pòster, exportació) fa servir només la línia retallada.
- **FR-008**: Cap text MUST dir o suggerir que una línia és segura, recomanada o fàcil, ni que ho és perquè algú ja hi ha passat (constitució I). Amb una línia oberta es veu la nota «A recorded track says where someone went, not that it can be skied today.»
- **FR-009**: Els errors MUST dir què ha passat: no és un GPX, no té cap línia o és massa gran.
- **FR-010**: Llegir el fitxer i calcular els números MUST ser funcions pures amb tests a `packages/`.

- **FR-011**: La línia es dibuixa com una corba suau que passa per tots els punts del fitxer i no s'allunya més de 3 m de les rectes entre ells (`GPX_MAX_DEVIATION`), ni més d'un 15 % de cada tram. Només canvia el dibuix: la distància, el desnivell, el pendent i el gràfic surten dels punts del fitxer. Els trams separats no s'uneixen.
- **FR-012**: El retall és una sola línia amb dos tiradors, l'inici i el final (decidit per l'Alex el 2026-12-26). MUST deixar sempre almenys 50 m de línia, i el panell MUST NOT canviar de mida mentre s'arrossega el control.
- **FR-013** (#134): El panell d'una línia, oberta o dibuixada i acabada, MUST deixar-la exportar com a GPX 1.1, feta al navegador i sense enviar res enlloc. El fitxer porta exactament el que descriuen els números: amb el retall aplicat, una pista i un segment per cada tram. D'un fitxer obert amb altituds s'escriuen els seus punts i les seves altituds, no la corba del dibuix. D'una línia dibuixada, o d'un fitxer sense cap altitud, s'escriuen els punts de la línia mesurada (la corba, si és dibuixada) i d'intermedis fins que no n'hi ha dos a més de 5 m, amb l'altitud del relleu on se sap i sense on no. Excepció: en una línia de més de 200 km el pas s'allarga fins a la longitud entre 40.000 (`MAX_SAMPLES`), com al perfil. Un fitxer amb altituds s'exporta de seguida, sense esperar el relleu. Si el relleu no es pot llegir, la línia s'exporta sense altituds i el panell ho diu. No s'escriu cap altitud que no sigui de terreny (fora de -500 a 9000 m), i les longituds van de -180 a 180. El creador és «Ubac»; MUST NOT portar hores, pulsacions, dispositiu, autor ni data. Una línia dibuixada hi porta com a descripció la mateixa frase del panell: «A sketch, not checked on the ground.» El nom del fitxer surt del nom de la línia, net per a Windows, iOS i Android, i és `ubac-line.gpx` quan no en té.
- **FR-014** (#304): Amb els gràfics oberts, el panell MUST resumir el terreny que hi ha sota la línia: metres sobre 30° o més i sobre 35° o més, el pendent més dret i on és, l'orientació principal, i quina part de la línia té dades. Tot MUST ser de la línia retallada i de les mateixes dades que el gràfic.
  - Un tram entre dos punts llegits compta pel més dret dels dos, i els metres s'arrodoneixen cap amunt.
  - L'orientació principal és la que té més metres de línia sobre terreny de més de 5°. El percentatge MUST ser de tota la línia, arrodonit cap avall, i no només del que s'ha pogut llegir.
  - Mentre es recalcula, cap xifra de la línia anterior MUST quedar a la vista.
  - Si falten dades d'una part, els metres i el pendent MUST dur «≥» o dir que en falten, i mai llegir-se com a terreny planer.
  - Tocar el pendent més dret en marca el lloc al gràfic i al mapa.
  - El resum MUST NOT puntuar la línia, qualificar-la ni comparar-la amb una altra (FR-004).
- **FR-015**: Sobre el mapa, la línia MUST marcar els trams que passen per terreny de 30°, 35°, 40° i 45° o més amb els colors de pendent, amb les mateixes dades que el gràfic: cada tram porta la classe del pendent més dret que s'hi ha llegit.
  - Un tram sense dades, o llegit a mitges i per sota de 30°, MUST sortir puntejat, i mai com el terreny de menys de 30°.
  - Mentre es recalcula, cap marca de la línia o del retall anterior MUST quedar al mapa.
  - El panell MUST dir què vol dir cada color, també amb els gràfics plegats, fora de la part que es desplaça i a totes les mides de pantalla. Al costat MUST dir «Slope is not avalanche danger.», portar l'enllaç als butlletins i, si part del relleu és més groller, dir-ho.
  - Si el relleu no es pot llegir, tota la línia MUST sortir sense dades.
  - Un tram dret curt MUST NOT desaparèixer en allunyar el mapa.
  - A la vista d'allaus la línia MUST NOT portar els colors de pendent, que s'hi llegirien com a nivells de perill. Al filtre tampoc, perquè el seu panell pot tapar el que els explica.
  - Els trams rectes sense camí (spec 015) MUST continuar a ratlles, també quan són drets.

- **FR-016** (#165): El panell d'una línia, oberta o dibuixada i acabada, MUST tenir un botó «View from the top» que porti la càmera enrere i per sobre del punt més alt de la línia retallada, mirant-la avall: aquest punt i els primers metres de la baixada MUST quedar a la part lliure de la pantalla, a prop de baix, i la línia puja per la pantalla des d'allà. Mentre s'hi és, el botó queda premut i torna a enquadrar la línia; qualsevol altre moviment del mapa o un canvi de la línia deixa la vista.
  - Quin extrem és amunt MUST sortir de les altituds del fitxer, o del perfil mesurat quan no en porta. Sense cap de les dues, o si al perfil li falten altituds d'una part, el botó MUST estar desactivat.
  - Una línia amb el punt més alt al mig mira avall pel camí més llarg. Amb diversos trams, val el del punt més alt.
  - La càmera MUST NOT quedar sota el terreny, tampoc si es parteix d'un mapa allunyat. Puja fins a 200 m més (mides del dibuix) per passar 10 m per sobre d'una cresta; una de més alta es queda davant.
  - El moviment és un vol, o un salt amb `prefers-reduced-motion`, no s'escriu a l'enllaç i posa el mapa en 3D; en tornar, un mapa que era pla torna a ser-ho.
  - La clau dels colors i els avisos del panell no canvien, i la vista MUST NOT suggerir que la línia és segura, fàcil o recomanada (FR-008).

### Key Entities

- **Línia**: trams, cadascun una llista de punts amb posició i, si hi són, altitud i hora.
- **Retall**: distància que s'amaga al principi i al final. No modifica la línia.
- **Resum**: distància, pujada, baixada, altitud màxima i mínima, i la font de l'altitud.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (temps): un GPX de 10.000 punts es veu dibuixat en 1 s o menys a l'escriptori i 2 s o menys en un iPhone 13, sense comptar el vol ni les tessel·les.
- **SC-002** (privacitat): un test e2e obre un GPX amb un nom i unes coordenades reconeixibles i comprova que no surten a cap petició.
- **SC-003** (números): en un GPX sintètic, la distància té un error de l'1 % o menys. En tres sortides reals, el desnivell queda a un 5 % o menys del que diu el rellotge o l'app que les va gravar.
- **SC-004** (fluïdesa): amb una línia de 10.000 punts, l'òrbita de prova no perd més d'un 10 % de fotogrames.
- **SC-005** (robustesa): cap dels fitxers dolents de prova (buit, tallat, no XML, amb HTML al nom, amb entitats externes, de 50 MB) trenca el mapa ni deixa la pestanya bloquejada.
- **SC-006** (pes): la feature afegeix 15 KB gzip o menys al JS, sense dependències noves, i no es carrega fins que s'obre un fitxer.
- **SC-007** (accessibilitat): obrir, llegir, retallar i treure una línia es pot fer amb teclat, i axe no hi troba cap error.

## Fora d'abast

- Vídeo (#162), enllaç i targeta (#163) i pòster (#164).
- Dibuixar o editar una ruta (#175).
- FIT, TCX i KML.
- Connectar amb Strava, Garmin o altres comptes.
- Diverses línies alhora (decisió 2).

## Decisions de l'Alex (2026-12-22)

1. **Desar**: la línia no es desa. En tancar la pestanya s'ha de tornar a obrir el fitxer.
2. **Quantes**: una. Obrir-ne una altra la substitueix. Diverses alhora es valoren amb «Amb el grup» (#166).
3. **Altitud**: mana la del fitxer. La del relleu només s'usa quan el fitxer no en porta.
4. **Pendent màxim de la línia**: no es mostra. El pendent es llegeix a la capa i en tocar un punt. **Canviada per l'Alex el 2026-12-26** (#304): ara surt al resum del terreny (FR-014).
5. **Velocitat i temps**: no es mostren. Es torna a mirar amb el vídeo (#162).
6. **Retallar**: entra ara, a mà. Quan es pugui compartir, el retall vindrà posat per defecte.
7. **GPX reals**: l'Alex en passarà dos o tres per a SC-003. Es queden al seu ordinador, i els tests fan servir fitxers inventats.
