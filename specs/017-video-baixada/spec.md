# Feature Specification: Vídeo de la baixada per compartir

**Feature Branch**: `162-descent-video`
**Created**: 2026-12-26
**Status**: Construïda. Falta la prova als mòbils (T007).
**Input**: Targeta #162

## Context

Amb una línia oberta o dibuixada, l'app fa un vídeo vertical d'uns 20 segons per compartir amb els amics. La càmera segueix la línia en 3D i s'hi llegeixen el pendent del terreny, l'orientació i el desnivell.

El vídeo surt de l'app i viatja sense el mapa. Els avisos i les fonts han d'anar dins de la imatge (constitució I i VI).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Fer el vídeo d'una línia (Priority: P1)

Obre un GPX, prem «Make video», veu com es fa i el desa.

**Independent Test**: una línia sobre un relleu inventat de pendent conegut. El fitxer s'obre al navegador, dura el que toca i fa 1080 x 1920.

**Acceptance Scenarios**:

1. **Given** una línia oberta, **When** premo «Make video», **Then** veig la imatge avançar i quant falta, i al final puc desar un MP4.
2. **Given** que el vídeo s'està fent, **When** el cancel·lo, **Then** no queda cap fitxer i el mapa torna on era.
3. **Given** una línia retallada, **Then** el vídeo només ensenya el tros que queda, i les dades del fitxer no porten coordenades.
4. **Given** un navegador que no pot fer vídeos, **Then** es llegeix que aquest navegador no pot, i el botó no enganya.

### User Story 2 - Llegir el pendent al vídeo (Priority: P1)

**Independent Test**: els graus, la classe i el color d'un moment del vídeo són els de la targeta del punt al mateix lloc.

**Acceptance Scenarios**:

1. **Given** el vídeo, **Then** s'hi llegeixen el pendent del terreny en graus, cap on mira la pala, el desnivell baixat, l'altitud i el perfil amb els colors de pendent.
2. **Given** un tros de línia sense dades, **Then** hi surt «No data», mai 0° ni el color de menys de 30°.
3. **Given** el final, **Then** es llegeixen el pendent màxim de la línia, el desnivell total i la distància.

### User Story 3 - Fer un pòster de la línia (Priority: P2)

Al mateix diàleg del vídeo tria «Poster», hi escriu un nom i una data si vol, i desa un PNG vertical per imprimir o regalar (targeta #164).

**Independent Test**: el PNG fa 2400 x 3200 i porta l'avís, la llegenda i les fonts.

**Acceptance Scenarios**:

1. **Given** una línia oberta, **When** trio «Poster», **Then** el nom i la data són buits: res no surt del fitxer.
2. **Given** el pòster fet, **Then** s'hi veu la línia sobre la foto en 3D, els colors de pendent amb la llegenda, la distància, el desnivell baixat, el punt més alt i el més baix, la marca i les fonts.
3. **Given** que falta foto o relleu, **Then** es llegeix al pòster i al diàleg.
4. **Given** un aparell que no pot dibuixar 2400 x 3200, **Then** el pòster surt a 1800 x 2400 o a 1200 x 1600.

### Edge Cases

- **Línia que puja i baixa**: el vídeo la segueix tal com ve. «Drop» compta els metres baixats.
- **Línia molt llarga**: el vídeo dura el mateix i la càmera s'allunya.
- **Canviar de pestanya o bloquejar el mòbil**: el vídeo s'atura i continua en tornar, o diu que ha fallat.
- **Tessel·la que no arriba**: s'hi torna un cop. Si falta relleu, el vídeo ho diu en lloc d'ensenyar terreny pla.
- **Zona sense foto aèria**: es veu el relleu ombrejat, com a la vista «Aerial».
- **Poca memòria**: si el mòbil no pot, es diu i el mapa continua viu.

## Requirements _(mandatory)_

- **FR-001**: El vídeo MUST fer-se al navegador. Cap línia, imatge ni vídeo s'envia enlloc. La foto i el relleu de la zona es demanen als mateixos serveis que el mapa.
- **FR-002**: El pendent MUST ser el del perfil de la línia, que llegeix les mateixes dades que la targeta del punt. Cada xifra MUST ser la més dreta del tros que representa.
- **FR-003**: Una xifra arrodonida MUST NOT passar a la classe següent ni a l'anterior.
- **FR-004**: Dins de la imatge i durant tot el vídeo MUST llegir-se «Slope is not avalanche danger.», la llegenda de colors, on trobar els butlletins oficials i les fonts del relleu, la foto i el mapa, senceres. Hi MUST sortir també els avisos que l'app dona per a aquella línia: pales curtes, dades menys fines, línia dibuixada i camins.
- **FR-004b**: Un tram sense dades, o amb una part que no s'ha pogut llegir, MUST sortir ratllat al perfil i a la llegenda, i mai amb una altitud inventada. Si el relleu o la foto no arriben, abans o mentre es fa el vídeo, la imatge ho MUST dir des d'aquell moment.
- **FR-005**: Cap text MUST dir ni suggerir que la línia és segura, fàcil o recomanada. No hi ha rècords, velocitat ni comparacions entre línies.
- **FR-006**: El vídeo MUST respectar el retall de la línia, i les dades del fitxer MUST NOT dur coordenades.
- **FR-006b**: El nom de la línia MUST llegir-se dins de la imatge quan en té, amb dues línies com a màxim. Abans de fer el vídeo, l'app MUST dir que el nom hi surt.
- **FR-007**: Els textos MUST tenir un contrast de 4,5:1 sobre qualsevol foto.
- **FR-008**: Fer, cancel·lar i desar MUST poder-se fer amb teclat i amb controls de 48 px.

### Pòster

- **FR-009**: El pòster MUST fer-se al navegador, amb la línia retallada, sense enviar ni publicar res.
- **FR-010**: Dins de la imatge MUST llegir-se «Slope is not avalanche danger.», la llegenda, on trobar els butlletins, els avisos de la línia, que el relleu pot amagar trossos de la línia, també els més drets, i les fonts, amb el contrast de FR-007. MUST dur el pendent més dret de la línia («Steepest on the line, estimated»), el mateix que el final del vídeo: «≥» si hi falten dades i «No data» si no se sap. A la imatge només hi ha noms de cims, pocs, i cap tapa la línia. Un tram dibuixat recte perquè no hi ha camí s'hi diu, com al panell. FR-005 també val per al pòster.
- **FR-011**: El nom i la data MUST ser els que escriu l'usuari, opcionals i buits d'entrada. El PNG MUST NOT dur coordenades a les dades del fitxer.
- **FR-012**: La càmera MUST mirar la pala amunt, com l'enquadrament d'un GPX, inclinada 40° perquè una cresta amagui menys.
- **FR-013**: La foto i el relleu MUST haver carregat abans de dibuixar. El que no arriba o no té foto es diu; mai un buit en silenci. Massa lluny per a la foto (per sota de z9), no se n'acredita cap i es diu.
- **FR-014**: Les fonts del vídeo i del pòster MUST escriure les adreces `openstreetmap.org/copyright` i `mapterhorn.com/attribution`.

## Success Criteria _(mandatory)_

- **SC-001**: A l'iPhone 13 i a l'OPPO, un vídeo de 20 segons es fa en 60 segons o menys.
- **SC-002**: En deu moments triats, la classe de pendent del vídeo és la de la targeta del punt més dret del tros.
- **SC-003**: El fitxer s'obre a l'iPhone, a l'Android i en un xat, i no passa de 25 MB.
- **SC-004**: L'Alex en faria servir un de seu per compartir-lo.

## Fora d'abast

Plantilles i colors a triar per al pòster, vendre'l (abans cal revisar les llicències), música, text lliure al vídeo, format horitzontal, triar la durada, fotos pròpies, velocitat i publicar directament a cap xarxa.

## Decisions

Preses amb l'Alex:

1. La càmera mira amunt, cap a la pala que s'ha baixat, i es veu la muntanya sencera. Acceptada el 2026-12-26.
2. El vídeo es fa sobre la foto aèria, encara que el mapa tingui una altra vista. Acceptada el 2026-12-26.
3. Hi surt el nom de la línia. Decidit per l'Alex el 2026-12-26. Pot dir on o quan s'ha anat, i per això l'app avisa que hi surt.
