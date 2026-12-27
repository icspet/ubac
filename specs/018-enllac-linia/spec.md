# Feature Specification: Enllaç amb la línia

**Feature Branch**: `163-plan-link`
**Created**: 2026-12-26
**Status**: Aprovat per l'Alex: la línia viatja dins l'enllaç, retallada com es veu, amb un avís abans de copiar i sense nom si no l'escrius. Sense servidor.
**Input**: Targeta #163. La targeta de butxaca (imatge) queda per a un altre PR.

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
