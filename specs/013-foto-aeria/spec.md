# Feature Specification: Foto aèria d'estiu

**Feature Branch**: `171-aerial-photo`
**Created**: 2026-12-24
**Status**: L'Alex ha aprovat el bloc, començar pels Pirineus i incloure Andorra si es pot. La resta són propostes: vegeu «Decisions per confirmar».
**Input**: Targeta #171

## Context

El relleu gris diu la forma del terreny, però no si hi ha roca, bosc, tartera o un camí. Una vista nova, «Aerial», posa la foto aèria sobre el relleu en 3D.

Prova feta el 2026-12-24 amb tessel·les soltes dels serveis públics:

| Lloc | Servei | Què s'ha vist |
|---|---|---|
| Espanya | PNOA, de l'IGN espanyol | Nítida. Passada la frontera, píxels grossos de satèl·lit |
| França | Géoplateforme, de l'IGN francès | Nítida. Passada la frontera, blanc opac |
| Andorra | Mapa base «orto» de l'ICGC | Nítida al Comapedrosa, amb neu de primavera. Al Pas de la Casa i a la vall central, de satèl·lit i borrosa de prop |
| Andorra | Govern d'Andorra, ortofoto de 2025 a 25 cm | Seria la millor. El dia de la prova el servei no responia, i un directori extern diu que l'ús comercial demana autorització |

## Fora d'aquesta feature

Els colors de pendent sobre la foto (segona part), els Alps, la imatge d'hivern (#172), les imatges recents de satèl·lit i allotjar cap còpia de les fotos.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure el terreny de debò (Priority: P1)

Una esquiadora tria «Aerial» i reconeix la canal, el bosc i la tartera de l'entrada.

**Independent Test**: triar la vista a l'Aneto, al Vinhamala i al Comapedrosa i mirar el mapa inclinat.

**Acceptance Scenarios**:

1. **Given** el mapa als Pirineus, **When** trio «Aerial», **Then** la foto cobreix el relleu en 3D, amb els noms, els cims i la línia GPX oberta a sobre.
2. **Given** la frontera a la vista, **Then** no hi ha blanc, negre ni píxels grossos d'un servei tapant la foto bona de l'altre.
3. **Given** la vista activa, **When** toco un punt, **Then** la targeta diu el mateix que a les altres vistes.
4. **Given** una altra vista activa, **Then** no es demana cap foto.

### User Story 2 - Saber què miro (Priority: P1)

**Independent Test**: llegir la llegenda als tres països i en un lloc sense foto.

**Acceptance Scenarios**:

1. **Given** la vista activa, **Then** la llegenda diu que la foto no mostra la neu d'avui i que la data canvia segons el lloc.
2. **Given** un lloc fora de la zona coberta, **Then** es veu el relleu d'ara i la llegenda diu «No aerial photo here».
3. **Given** un servei que no respon, **Then** la llegenda diu que la foto no s'ha pogut carregar, el relleu continua i es pot tornar a provar.

### Edge Cases

- **Límits de la zona** (vist en construir): la frontera surt de les zones d'`eaws-regions`, que van d'1,31° O a 2,68° E. Els extrems atlàntic i mediterrani no tenen foto. El límit sud, a Espanya, és una línia posada a mà.
- **Per sota del zoom 9**: es veu el relleu i la llegenda diu «Zoom in to see the photo».
- **Un servei amb tessel·les fallides**: la llegenda ho diu i deixa tornar-ho a provar. Es continua anomenant i acreditant mentre se'n vegi alguna foto.
- **404 dins la zona d'un servei**: s'amplia la tessel·la de sobre, sense avís.
- **Aigua del mapa base**: es dibuixa sota la foto. Queda amagada on hi ha foto i es veu a la resta, també per sota del zoom 9.
- **Llista de vistes amb la pantalla baixa** (mòbil de costat): dues columnes, perquè les sis vistes hi càpiguen.
- **ICGC**: es demana fins al nivell 17. Al nivell 18 hi ha tessel·les en blanc.
- **Més a prop del que dona la foto**: s'amplia l'última que hi ha, sense forats.
- **Un servei falla i els altres no**: només falta el seu tros.
- **Neu a la foto**: és la del dia del vol. La llegenda ho cobreix.
- **Satèl·lit al fons**: amb el mapa per sota del zoom 10,5, i a l'horitzó d'un mapa inclinat, Espanya i Andorra surten amb la imatge de satèl·lit del servei. A França passa per sota del zoom 9,5. Fer-ho amb foto demanaria 16 tessel·les o més per cada una d'ara.
- **Andorra de prop**: l'ICGC només hi té foto a l'oest. A la resta la imatge és de satèl·lit a tots els nivells, amb una ratlla negra d'origen on s'ajunten.
- **De lluny**: a escala d'Europa surt el relleu, no un requadre de foto solt.

## Requirements _(mandatory)_

- **FR-001**: «Aerial» MUST ser una entrada més del selector de vistes (spec 006), també a l'adreça de la pàgina.
- **FR-002**: Cada servei MUST pintar només el seu costat de la frontera. Cap tessel·la buida d'un servei pot tapar la d'un altre.
- **FR-003**: Les fotos MUST demanar-se només amb la vista activa i directament al servei públic, sense cookies ni adreça de la pàgina (`no-referrer`).
- **FR-004**: La llegenda MUST dir «Photo from a past flight, not today's snow. Dates vary by place.» i anomenar els serveis que es veuen.
- **FR-005**: El crèdit del mapa MUST citar cada servei que es veu, amb el text que demana la seva llicència.
- **FR-006**: Cap text MUST dir ni suggerir que un lloc és segur o practicable (constitució I).
- **FR-007**: Els noms i les línies MUST llegir-se sobre la foto clara i sobre la fosca.
- **FR-008**: Un lloc sense foto, una foto que es carrega i un error MUST ser estats diferents.
- **FR-009**: A Andorra, la vista MUST fer servir l'ICGC i no ampliar-la més enllà del nivell on encara aporta detall. El servei andorrà la substituirà si respon i dona permís.
- **FR-010**: Abans de publicar l'app cal confirmar el permís de cada font. Fins aleshores és per a proves privades.

- **FR-011**: La foto MUST demanar-se amb dos píxels per punt de pantalla, el màxim que admet la textura del relleu, i les muntanyes de darrere de la que es mira MUST sortir amb foto. El PNOA i l'ICGC només donen la foto a partir del nivell 14, i l'IGN francès a partir del 13. Per sota donen imatges de satèl·lit borroses. El nivell just anterior MUST muntar-se amb les quatre fotos del següent: el 13 d'Espanya i Andorra i el 12 de França.

**Privacitat**: cada servei veu la IP i la zona que es mira. El relleu ja ve avui d'un servidor extern, i amb aquesta vista s'hi afegeixen tres serveis públics.

## Permisos

| Font | Què se sap | Què falta |
|---|---|---|
| PNOA | [CC BY 4.0 amb citació](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf) | Si hi ha un límit de peticions |
| IGN francès | Servei gratuït, també per a apps comercials segons les [condicions](https://cartes.gouv.fr/cgu). Pot limitar un ús abusiu | El límit de peticions |
| ICGC | La informació pròpia és [CC BY 4.0](https://www.icgc.cat/conditions). Al seu [mapa base](https://www.icgc.cat/ca/Geoinformacio-i-mapes/Servei-de-Mapa-Base), a Andorra, fora de la foto espanyola la imatge és EOxCloudless 2024 (tessel·les comparades, correlació 0,999), amb [CC BY-NC-SA 4.0](https://cloudless.eox.at/license-non-commercial) i el text «EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)». Una part, com el Comapedrosa, és la foto PNOA servida per l'ICGC, i s'acredita també | **Només és gratuït mentre Ubac no sigui comercial.** Abans de qualsevol subscripció o anunci cal una llicència de pagament d'EOX o la foto del Govern d'Andorra |
| Govern d'Andorra | Té [ortofoto de 2025](https://www.cartografia.ad/serveis-ogc) | Que el servei respongui, i l'autorització |

## Success Criteria _(mandatory)_

- **SC-001**: A l'Aneto, al Vinhamala, al Comapedrosa i al Pas de la Casa surt foto, amb captures a 390 i 1440 px.
- **SC-002**: En cinc punts de la frontera no es veu blanc, negre ni un forat d'un servei.
- **SC-003**: Una prova comprova que amb les altres vistes no surt cap petició cap als serveis de foto.
- **SC-004**: El mapa passa les mateixes proves de fluïdesa que les altres vistes, i el JS es queda dins del límit de 450 KB.

## Decisions per confirmar

1. La vista es diu «Aerial».
2. Andorra surt amb la imatge de l'ICGC, menys nítida en una part del país.
3. La foto va sense ombrejat a sobre, perquè ja porta les seves ombres.
4. No es diu la data de cada foto, només que canvia segons el lloc.
