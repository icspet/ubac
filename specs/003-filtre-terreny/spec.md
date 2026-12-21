# Feature Specification: Filtre del terreny (orientació, pendent, altitud i zones planes)

**Feature Branch**: `003-filtre-terreny`
**Created**: 2026-12-21
**Status**: Esborrany, pendent de les respostes de l'Alex (vegeu Preguntes per a l'Alex)
**Input**: Targetes #156 («N a NE, 30 a 35 graus, per sobre de 2.200 m») i #174 (zones planes on un snowboard o uns esquís es quedarien parats). Petició de l'Alex: «vull que analitzis tot el que incorporava fatmap i que ho fem igual o millor». L'anàlisi és a `docs/product/fatmap.md`.

## Context

Avui Ubac pinta el pendent en quatre classes a partir de 30°. No diu cap a on mira una pala ni on el terreny és pla. Aquesta feature hi afegeix un filtre: l'usuari tria orientacions, un rang de pendent i un rang d'altitud, i el mapa marca el terreny que compleix les tres condicions. Les zones planes són una capa a part, amb les mateixes dades.

FATMAP tenia el filtre i dues coses en què podem ser millors: es perdia en obrir una altra capa, i pintava el resultat de verd, que es llegeix com un permís.

**Què implica per a les dades.** Els arxius de pendent desen quatre classes a partir de 30° (spec 001, decisions 9 i 10), sense graus ni orientació. Per filtrar cal construir una vegada més els Pirineus i els Alps, amb l'orientació i el pendent més fi. L'altitud surt del relleu que el mapa ja baixa.

**La mida és el risc principal.** A T014 (spec 001) es va mesurar un sol bloc, a l'Aneto: desar els graus en passos de 0,5° fa la tessel·la unes quatre vegades més gran que les quatre classes (152 KB contra 37), i això sense l'orientació. Els arxius d'avui fan de 10,7 a 343 MB i dos ja passen del límit de 200 MB (#158). Amb passos fins, la majoria passarien del límit. La primera tasca del pla és mesurar passos més gruixuts, i si cal partir els arxius en trossos més petits.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Trobar les pales que compleixen el que busco (Priority: P1)

Una esquiadora ha llegit al butlletí que el problema és a les cares N i NE per sobre de 2.200 m. Obre el filtre, tria N i NE, de 30 a 45° i des de 2.200 m, i veu sobre el relleu quines pales són.

**Why this priority**: és el resultat de la targeta #156 i la base de les condicions per pala.

**Independent Test**: sobre l'arxiu de prova, posar un filtre i comprovar que un punt que compleix les tres condicions queda marcat i que tres punts que en fallen una cadascun no hi queden.

**Acceptance Scenarios**:

1. **Given** el filtre obert, **When** trio N i NE, de 30 a 35° i des de 2.200 m, **Then** es marca només el terreny que compleix les tres condicions alhora.
2. **Given** un filtre actiu, **When** toco un punt, **Then** la lectura diu els graus, l'orientació i l'altitud, i coincideix amb el que hi ha marcat.
3. **Given** un filtre actiu, **When** canvio l'orientació, **Then** el mapa ho reflecteix sense tornar a baixar les dades de la vista.
4. **Given** un filtre que no troba res a la vista, **Then** la interfície ho diu amb «Nothing in view matches this filter», i no ho confon amb «encara carrega» ni amb «aquí no hi ha dades».
5. **Given** un filtre actiu, **Then** hi ha a la vista la nota que el filtre descriu la forma del terreny i no les condicions, i l'enllaç al butlletí.

---

### User Story 2 - No perdre el filtre i poder-lo enviar (Priority: P2)

L'esquiadora activa els colors de pendent, mou el mapa i torna l'endemà: el filtre hi és. Envia l'enllaç al company i ell veu la mateixa vista amb el mateix filtre.

**Why this priority**: perdre el filtre en canviar de capa era la queixa que hem trobat sobre el de FATMAP.

**Independent Test**: posar un filtre, activar i desactivar el pendent, recarregar i obrir l'enllaç en un navegador net; el filtre és el mateix en els quatre casos.

**Acceptance Scenarios**:

1. **Given** un filtre actiu, **When** activo o desactivo una altra capa, **Then** el filtre no canvia.
2. **Given** un filtre actiu, **When** obro l'enllaç en un altre navegador, **Then** veig la mateixa vista i el mateix filtre.
3. **Given** un enllaç amb un filtre mal format, **Then** el mapa s'obre sense filtre i sense errors de consola.
4. **Given** un filtre actiu amb el panell plegat, **Then** es continua veient que hi ha un filtre i quin és, i es pot treure amb un toc.

---

### User Story 3 - Veure on em quedaré parat (Priority: P2)

Un snowboarder mira la sortida d'una vall, activa les zones planes i veu els trams on hauria de remar.

**Why this priority**: FATMAP ho tenia (#174) i fa servir les mateixes dades que la primera història.

**Independent Test**: sobre l'arxiu de prova, activar la capa i comprovar que un pla conegut queda marcat i una pala de 20° no.

**Acceptance Scenarios**:

1. **Given** la capa de zones planes activa, **Then** es marca el terreny per sota del llindar de graus, amb un dibuix que no s'assembla ni al del pendent ni al del filtre.
2. **Given** la capa activa, **Then** es veu el text «Flat ground can lie below slopes that avalanche.»
3. **Given** un lloc sense dades, **Then** no es marca com a pla i la interfície diu que no hi ha dades.

---

### Edge Cases

- **Terreny gairebé pla**: l'orientació no hi vol dir res i salta d'un costat a l'altre. Per sota d'un pendent mínim, un punt no té orientació i cap filtre d'orientació el marca.
- **Nord**: el rang N va de 337,5° a 22,5° i passa pel zero.
- **Vista allunyada**: un píxel cobreix molts trams amb orientacions diferents, i no es pot fer la mitjana. Vegeu la pregunta 4.
- **Sostre del pendent**: si el rang arriba al màxim del control, inclou tot el que és més dret. Una paret de 60° no pot desaparèixer del filtre «45° o més».
- **Llacs**: surten com a plans. A l'hivern poden estar glaçats o no, i la capa no ho sap.
- **Glaceres**: un pla de glacera pot tenir esquerdes. No es pinta res que ho desmenteixi; les esquerdes són a #146.
- **Tessel·la que falla**: es diu, i no es confon amb terreny que no compleix el filtre.
- **Fora dels Pirineus i els Alps**: «No slope data here yet», com la capa de pendent.
- **Pantalla de mòbil (390 px) i guants**: tot el filtre es pot fer amb zones tàctils de 48 px i sense arrossegar res amb precisió.

## Requirements _(mandatory)_

### Functional Requirements

#### Filtre

- **FR-001**: El filtre MUST combinar orientació (qualsevol conjunt de N, NE, E, SE, S, SW, W i NW), pendent (mínim i màxim) i altitud (mínim i màxim). El terreny marcat compleix totes les condicions posades; una condició buida no filtra.
- **FR-002**: El pendent del filtre MUST ser el mateix que pinta la capa de pendent i que diu la lectura del punt, també a 30, 35, 40 i 45°.
- **FR-003**: L'orientació MUST ser la direcció cap on baixa la pala, calculada amb la mateixa finestra que el pendent.
- **FR-004**: El terreny marcat MUST NOT ser verd ni fer servir cap color càlid, i MUST NOT dur cap símbol d'aprovació. El color surt de `packages/design-tokens`.
- **FR-005**: Amb el filtre i el pendent alhora, les quatre classes de pendent MUST continuar distingint-se, dins i fora del terreny marcat.
- **FR-006**: El filtre MUST mantenir-se en canviar de capa, en moure el mapa i en recarregar, i MUST anar a l'enllaç de la vista. El format de l'enllaç es decideix amb #155.
- **FR-007**: La lectura del punt MUST afegir-hi l'orientació, en lletres i en graus.
- **FR-008**: «Encara carrega», «no hi ha dades», «ha fallat» i «res no compleix el filtre» MUST ser quatre estats diferents a la pantalla.

#### Zones planes

- **FR-009**: La capa de zones planes MUST poder-se activar sola, amb el pendent o amb el filtre.
- **FR-010**: Amb la capa activa, el text que un pla pot ser a sota d'una pala que descarrega MUST ser visible, també amb la llegenda del mòbil plegada.

#### Text

- **FR-011**: Cap text MUST dir o suggerir que el terreny marcat és recomanable, ni que el que no ho està és pitjor o millor (constitució I). El botó diu «Filter terrain», mai «Find good slopes».
- **FR-012**: El filtre MUST mostrar la font i la resolució de les dades, com la capa de pendent.

#### Dades

- **FR-013**: L'orientació i el pendent MUST calcular-se fora de línia, amb la mateixa construcció i la mateixa font que el pendent (spec 001, decisions 9 i 10). Els arxius d'avui continuen valent per a la capa de pendent.

### Key Entities

- **Filtre**: orientacions triades, rang de pendent, rang d'altitud.
- **Arxiu de terreny de regió**: per a cada cel·la de z13, el pendent en passos més fins que avui i l'orientació, o «sense orientació» si és gairebé plana.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (correcció): en 200 punts repartits entre els Pirineus i els Alps, el que marca el filtre coincideix amb la lectura del punt en tots. Els punts a menys de mig pas d'un límit es compten a part.
- **SC-002** (orientació): contra una referència independent amb la mateixa finestra, l'error d'orientació és de 10° o menys en el 95 % dels punts amb 20° de pendent o més.
- **SC-003** (temps): canviar el filtre amb la vista ja carregada es veu en 200 ms o menys a l'escriptori i 500 ms o menys en un iPhone 13.
- **SC-004** (fil principal): cap tasca del filtre passa de 4 ms al fil principal (constitució V), i l'òrbita de prova no perd més d'un 10 % de fotogrames amb el filtre actiu.
- **SC-005** (dades): cap arxiu passa de 200 MB, el límit que l'Alex ha posat als de pendent. Depèn de la pregunta 2.
- **SC-006** (accessibilitat): tot el filtre es pot fer amb teclat i amb lector de pantalla, i axe no hi troba cap error.
- **SC-007** (text): cap cadena nova conté les paraules prohibides de la constitució I; ho comprova un test.

## Fora d'abast

- Ombra real per dia i hora, i perfil sota el dit: són idees de #156 que no necessiten aquestes dades. Proposta: una targeta a part cadascuna.
- Creuar el filtre amb el butlletí del dia (condicions per pala).
- Guardar més d'un filtre amb nom.
- Suggerir vessants.

## Preguntes per a l'Alex

Cada pregunta porta una proposta. Amb «d'acord amb totes» n'hi ha prou.

1. **Com es marca el terreny que compleix el filtre?** a) Un vel de color fred al damunt. b) Enfosquir tota la resta. Proposta: a). Amb b) es perden de vista les pales dretes del voltant, que és just el que cal mirar. El to i la trama es trien amb una maqueta.
2. **El pendent es tria lliure o per límits fixos?** a) De grau en grau. b) Límits fixos: 5, 20, 25, 30, 35, 40, 45 i 50°. Proposta: b). Cobreix les classes que ja pintem i les zones planes, i els arxius haurien de créixer molt menys que amb a), tot i que la mida no està mesurada.
3. **Zones planes: a partir de quants graus?** Proposta: menys de 5°, com a punt de partida. No tinc cap mesura que ho avali. Es fixa a l'app amb dos o tres llocs on sàpigues que et quedes parat.
4. **Fins on es pot allunyar el mapa amb el filtre?** De lluny, un píxel barreja moltes orientacions. Proposta: el filtre es veu des de z12 i, més lluny, el mapa diu «Zoom in to see the filter». Es pot baixar si una mesura mostra que no enganya.
5. **El filtre entra abans o després del detall de prop (#139 i #170)?** Tots dos poden demanar reconstruir les dades. Proposta: decidir primer el detall i construir una sola vegada.
6. **El filtre és gratuït?** El pla d'empresa posa el pendent i l'orientació al pla gratuït i no diu res del filtre. Proposta: gratuït.
