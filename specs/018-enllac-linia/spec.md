# Feature Specification: Enllaç amb la línia

**Feature Branch**: `163-plan-link`
**Created**: 2026-12-26
**Status**: Aprovat per l'Alex: la línia viatja dins l'enllaç, retallada com es veu, amb un avís abans de copiar i sense nom si no l'escrius. Sense servidor.
**Input**: Targeta #163. L'enllaç va en un primer PR i la targeta de butxaca (imatge) en un segon.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Enviar la línia al grup (Priority: P1)

Obro un GPX (o dibuixo una línia), el retallo i copio un enllaç. L'amic l'obre i veu la línia en 3D sense instal·lar res.

**Independent Test**: obrir un fitxer inventat, retallar, copiar i obrir l'enllaç en una pàgina nova, a l'escriptori i al mòbil.

**Acceptance Scenarios**:

1. **Given** una línia al panell, **When** premo «Copy link», **Then** llegeixo «Anyone with the link can see this line.», hi ha un camp «Name» buit i el botó que copia. Amb Escape es tanca i el focus torna al botó.
2. **Given** l'enllaç copiat, **When** s'obre, **Then** hi ha la mateixa línia retallada, amb el títol «Shared line» (i el nom escrit) i el panell d'un fitxer: gràfics, llegenda de pendent, avisos i exportació.
3. **Given** un enllaç malmès, **Then** l'app s'obre normal i diu «The line in this link could not be read.»
4. **Given** un enllaç antic que només diu la càmera o la vista, **Then** funciona com abans.
5. **Given** una línia que no hi cap, **Then** es diu i no es fa cap enllaç.

### User Story 2 - Portar la línia a la butxaca (Priority: P2)

Al mateix diàleg del vídeo i del pòster trio «Card» i deso una imatge vertical per mirar-la al mòbil sense cobertura.

**Independent Test**: una línia inventada sobre un relleu inventat. El PNG fa 1080 x 1920 i porta les xifres del panell, els punts clau amb coordenades, l'avís, la data, les fonts i l'adreça del butlletí.

**Acceptance Scenarios**:

1. **Given** una línia oberta, **When** trio «Card», **Then** el camp del nom porta el títol que es veu al panell, o és buit per a una línia dibuixada, i el puc canviar o esborrar abans de fer la imatge.
2. **Given** la targeta feta, **Then** s'hi veu el mapa des de dalt amb el nord amunt, la línia amb els trams drets, el perfil, les xifres i els punts S, E, H i L amb cota i coordenades.
3. **Given** un tros de línia sense dades, **Then** es diu, i mai no surt com a terreny suau.
4. **Given** un lloc sense servei de butlletí conegut, **Then** hi diu que Ubac no en coneix cap.
5. **Given** una línia que travessa una frontera, **Then** hi ha els dos serveis.

## Requirements _(mandatory)_

- **FR-001**: La línia MUST anar al fragment (`#line=`) i MUST NOT anar a la query ni enlloc més. Res s'envia ni es desa (constitució VI).
- **FR-002**: En obrir-lo, el fragment MUST treure's de la barra d'adreces un cop llegit, i així no es torna a compartir sense voler ni queda a l'entrada de l'historial. Recarregar la pàgina perd la línia, com amb un fitxer. L'historial de pàgines visitades del navegador pot conservar l'adreça que va carregar.
- **FR-003**: L'enllaç MUST tenir com a màxim 2.000 caràcters. La línia se simplifica només el que cal per cabre-hi, i mai no s'allunya més de 10 m de la del panell (`LINK_MAX_DEVIATION`, arrodoniment inclòs). Si no hi cap, no hi ha enllaç i el panell ho diu. Com a màxim 1.500 punts, 100 trams i 300 km (`LINK_MAX_METRES`), i cap pas per l'antimeridià.\n- **FR-011** (constitució I): Si s'han deixat punts fora per cabre-hi, l'enllaç ho porta, i es llegeix «Simplified for the link: short steep parts can be missing.» a la capsa abans de copiar, al panell de qui l'obre, al vídeo i al GPX. Es manté si qui el rep el torna a compartir.\n- **FR-012**: El títol d'una línia compartida amb nom és «Shared line: {nom}». El GPX que se n'exporta porta a la descripció la nota de línia compartida.
- **FR-004**: L'enllaç porta els trams separats, el número de versió i una suma de control. MUST NOT portar altituds ni hores: l'altitud és la del relleu.
- **FR-005**: El nom només hi va si l'usuari l'escriu, com a text, amb 60 caràcters com a màxim i sense caràcters de control ni de direcció.
- **FR-006**: L'enllaç porta si la línia és dibuixada a mà, si en part segueix camins i quins trams són rectes (discontinus, spec 015 FR-004). El panell de qui l'obre repeteix «A sketch, not checked on the ground.» i l'avís dels camins (spec 015 FR-007).
- **FR-007**: La nota fixa d'una línia compartida és «A shared line is not advice, and not checked for today.» més l'avís de la línia. Cap text MUST dir ni suggerir que la línia és segura, recomanada o fàcil (constitució I).
- **FR-008**: Un enllaç es llegeix com a entrada hostil: límit de llargada abans de descodificar, límits de punts i de trams, coordenades dins de rang, versió desconeguda i text tallat. Si falla, un sol missatge. Si el que falla és baixar el codi, l'enllaç es guarda i es pot tornar a provar.
- **FR-009**: El botó no surt mentre hi ha les eines de dibuix.
- **FR-010**: Una línia compartida amb trams discontinus no es pot retallar, com cap línia dibuixada: els trams no es retallarien amb ella.

### Targeta de butxaca

- **FR-013**: La targeta MUST fer-se al dispositiu, en un PNG de 1080 x 1920, sense enviar la línia enlloc. Només demana les tessel·les del relleu, del mapa base i de les regions d'avís (eaws-regions), com fa el mapa.
- **FR-014**: El mapa MUST ser vist des de dalt, nord amunt, sobre el relleu ombrejat, amb la línia i les marques del mapa (spec 004, FR-015): cada classe amb el seu color i «sense dades» amb punts clars sobre fosc. El perfil fa servir els mateixos colors i ratlla el que no se sap. Les marques S, E, H i L van al costat de la línia, sense tapar-la.
- **FR-015**: Les xifres (distància, pujada, baixada, altura màxima i mínima, pendent més dret) MUST ser les del panell, escrites igual. El que falta es diu amb les frases del panell, i «Highest and lowest are of the known part only.» quan falten altures.
- **FR-016**: Els punts clau MUST dur cota i coordenades amb 5 decimals. Cap telèfon de rescat ni cap consell.
- **FR-017** (constitució I): Al peu MUST llegir-se la data en què s'ha fet, les fonts com al pòster i al vídeo, «Slope is not avalanche danger.», els avisos del panell, i d'on ve la línia: «From a GPX file.», «Drawn in Ubac.» o «From a shared link.».
- **FR-018** (constitució I): El butlletí MUST sortir com a text, amb el nom i l'adreça de cada servei de les regions per on passa la línia (llegides cada 100 m). Si tota o part de la línia no en té cap de conegut, o si les regions no s'han pogut llegir, es diu; en el segon cas, amb l'adreça d'avalanches.org. Una adreça no es talla mai.
- **FR-019**: El nom MUST ser el del camp, que surt omplert amb el títol del panell perquè es llegeixi abans. Cap text MUST dir ni suggerir que la línia és segura, fàcil o recomanada, i no hi ha cap comparació entre línies.
