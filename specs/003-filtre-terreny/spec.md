# Feature Specification: Filtre del terreny (orientació, pendent, altitud i zones planes)

**Feature Branch**: `003-filtre-terreny`
**Created**: 2026-12-21
**Status**: Aprovada per l'Alex el 2026-12-22. Amb pla i tasques
**Input**: Targetes #156 («N a NE, 30 a 35 graus, per sobre de 2.200 m») i #174 (zones planes on un snowboard o uns esquís es quedarien parats). Petició de l'Alex: «vull que analitzis tot el que incorporava fatmap i que ho fem igual o millor». L'anàlisi és a `docs/product/fatmap.md`.

## Canvi del 2026-12-24: el filtre és una vista (#264)

L'Alex va provar tres dibuixos en un mapa amb zoom i va decidir: el filtre és una vista més del desplegable (Relief, Slope, Avalanche, Filter; l'altitud hi continua), només n'hi ha una d'activa i el filtre no es barreja mai amb els colors de pendent. La trama costava de llegir sobre els colors i canviava d'amplada a cada nivell de zoom. Ara el terreny que compleix el filtre porta un blau suau amb una vora, sobre el relleu gris. Els apartats de sota ja ho recullen.

## Canvi del 2026-12-24: les zones planes són un preset del filtre (#174)

Ni capa ni worker nous. «Flat» és un botó a la part de pendent del panell del filtre: posa menys de 5°, sense mínim i sense orientacions, i es pinta amb el mateix blau del filtre. Per tant es veu a la vista «Filter» i mai alhora que el pendent.

## Canvi del 2026-12-26: la marca es pinta tan fina com el pendent (#315)

L'Alex va demanar que el blau fos més nítid de prop: pintat només a z13 i estirat, feia graons d'uns 7 m. Ara es pinta també a z14 i z15, amb el pendent, l'orientació i l'altitud calculats entre els centres dels píxels de z13 (spec 005). Les dades continuen sent les de z13. Canvia FR-005 i la decisió 4.

## Canvi del 2026-12-27: el filtre es veu des de zoom 10 (#331)

L'Alex va demanar veure el filtre de més lluny, com la vista «Sun». Ara es pinta des de zoom 10, també al fons d'una vista inclinada, excepte amb un màxim per sota de 30° («Flat» inclòs), que continua des de z13. Per sota de z13 el relleu gruixut fa el terreny més suau del que és, i per això el pendent surt dels arxius de classes, que guarden la classe més dreta de cada píxel. És una estimació i el panell ho diu. De z13 en amunt es pinta igual que abans; només mentre una tessel·la de z13 carrega o falla, el mapa hi pot ensenyar la de lluny, i llavors el panell ho diu (FR-005). La regla és a FR-013 i la mesura a `validation.md`.

## Context

Avui Ubac pinta el pendent en quatre classes a partir de 30°. No diu cap a on mira una pala ni on el terreny és pla. Aquesta feature hi afegeix un filtre: l'usuari tria orientacions, un rang de pendent i un rang d'altitud, i el mapa marca el terreny que compleix les tres condicions. Les zones planes són un preset del mateix filtre.

FATMAP tenia el filtre i dues coses en què podem ser millors: es perdia en obrir una altra capa, i pintava el resultat de verd, que es llegeix com un permís.

**D'on surten les dades.** Els arxius de pendent desen quatre classes a partir de 30°, sense graus ni orientació. La spec 005 ja fa que el navegador llegeixi el relleu z13 i en calculi els graus de prop. El filtre fa servir aquests mateixos graus i en treu l'orientació, sense construir cap arxiu. Guardar-ho en arxius ocuparia uns 3,5 GB i passaria del límit de 200 MB als quatre més grans (mesura a #156, 2026-12-22). Es faria només si calcular-ho al navegador és més lent (decisió 4).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Trobar les pales que compleixen el que busco (Priority: P1)

Una esquiadora ha llegit al butlletí que el problema és a les cares N i NE per sobre de 2.200 m. Tria la vista «Filter», tria N i NE, de 30 a 45° i des de 2.200 m, i veu sobre el relleu quines pales són.

**Why this priority**: és el resultat de la targeta #156 i la base de les condicions per pala.

**Independent Test**: sobre l'arxiu de prova, posar un filtre i comprovar que un punt que compleix les tres condicions queda marcat i que tres punts que en fallen una cadascun no hi queden.

**Acceptance Scenarios**:

1. **Given** la vista «Filter», que comença a 30–45°, **When** trio N i NE, de 30 a 35° i des de 2.200 m, **Then** es marca només el terreny que compleix les tres condicions alhora.
2. **Given** un filtre actiu, **When** toco un punt, **Then** la lectura diu els graus, l'orientació i l'altitud, i coincideix amb el que hi ha marcat.
3. **Given** un filtre actiu, **When** canvio l'orientació, **Then** el mapa ho reflecteix sense tornar a baixar les dades de la vista.
4. **Given** un filtre que no troba res a la vista, **Then** la interfície ho diu amb «Nothing in view matches this filter», i no ho confon amb «encara carrega» ni amb «aquí no hi ha dades».
5. **Given** un filtre actiu, **Then** hi ha a la vista la nota que el filtre descriu la forma del terreny i no les condicions, i l'enllaç al butlletí.

---

### User Story 2 - No perdre el filtre i poder-lo enviar (Priority: P2)

L'esquiadora passa a la vista de pendent, mou el mapa i torna al filtre: el que havia triat hi és. També hi és en recarregar, i pot enviar l'enllaç (#218).

**Why this priority**: perdre el filtre en canviar de capa era la queixa que hem trobat sobre el de FATMAP.

**Independent Test**: posar un filtre, passar per les altres vistes i tornar; el filtre és el mateix. També recarregant i obrint l'enllaç en un navegador net.

**Acceptance Scenarios**:

1. **Given** un filtre posat, **When** trio una altra vista i hi torno, **Then** el filtre no ha canviat.
2. **Given** un filtre actiu, **When** obro l'enllaç en un altre navegador, **Then** veig la mateixa vista i el mateix filtre.
3. **Given** un enllaç amb un filtre mal format, **Then** el mapa s'obre amb el valor per defecte a la part que falla, el panell diu el mateix que es marca i no hi ha errors de consola.
4. **Given** la vista «Filter» amb el panell plegat, **Then** es continua veient quin filtre hi ha, i se'n surt triant una altra vista.

---

### User Story 3 - Veure on em quedaré parat (Priority: P2)

Un snowboarder mira la sortida d'una vall, tria la vista «Filter», prem «Flat» i veu els trams on hauria de remar.

**Why this priority**: FATMAP ho tenia (#174) i fa servir les mateixes dades que la primera història.

**Independent Test**: sobre l'arxiu de prova, prémer «Flat» i comprovar que un pla conegut queda marcat i una pala de 20° no.

**Acceptance Scenarios**:

1. **Given** el panell del filtre, **When** premo «Flat», **Then** el pendent passa a menys de 5°, sense mínim i sense orientacions, l'altitud no canvia, i es marca el terreny per sota de 5° amb el blau del filtre.
2. **Given** «Flat» premut, **When** el torno a prémer, **Then** el pendent torna al rang inicial (30–45°). El botó surt premut sempre que el filtre és aquest rang, també quan s'hi arriba amb els passos o amb un enllaç, i no es mou en prémer'l.
3. **Given** un filtre que només marca terreny pla (màxim de 5° o menys), **Then** es veu el text «Flat ground can lie below slopes that avalanche.», amb el panell obert i plegat i a totes les mides de pantalla, mai darrere la «i», i un lector de pantalla l'anuncia un cop quan apareix.
4. **Given** un lloc sense dades, **Then** no es marca com a pla i la interfície diu que no hi ha dades.

---

### Edge Cases

- **Terreny gairebé pla**: l'orientació no hi vol dir res i salta d'un costat a l'altre. Per sota d'un pendent mínim, un punt no té orientació i cap filtre d'orientació el marca.
- **Nord**: el rang N va de 337,5° a 22,5° i passa pel zero.
- **Vista allunyada**: el filtre no es pinta per sota de zoom 10, ni per sota de 13 si el màxim de pendent és inferior a 30°. Més lluny diu «Zoom in to see the filter». En una vista inclinada, el fons pot quedar sense filtre («Distant ground is not filtered»), i el mapa no pot fer creure que allà no hi ha terreny que el compleixi.
- **De lluny (z10 a z12)**: quan alguna part de la vista es veu pintada per sota de z13, el panell diu «From far out this is an estimate.»; amb un màxim hi afegeix «Ground mixed with steeper ground is not marked.», i amb un mínim de 50°, «Any ground from 45° counts.», i amb un mínim per sota de 30° sense màxim, «Some matching ground is missing.». Si no hi ha res marcat, diu «Nothing is marked in view», i no que res no compleix el filtre. La marca no porta vora: al voltant de les taques petites omplia la imatge. Sense l'arxiu de classes d'una tessel·la no es pinta res: és «sense dades» o «ha fallat», mai el pendent gruixut sol. Els arxius omplen amb classe 0 un fill de z13 que no existeix (mar o buit, `reduce.ts`), i de lluny no es distingiria de «menys de 30°»: als set arxius construïts no en falta cap (mirat el 2026-12-27). Si una reconstrucció n'introdueix, cal resoldre-ho abans de publicar-la.
- **Altres vistes**: el filtre no es pinta mai sobre el pendent, l'altitud ni els colors de perill (una xifra de pendent al costat del nivell de perill es llegiria com una sola previsió, spec 007, FR-001). El que s'havia triat es guarda.
- **Sostre del pendent**: si el rang arriba al màxim del control, inclou tot el que és més dret. Una paret de 60° no pot desaparèixer del filtre «45° o més».
- **Llacs**: surten com a plans. A l'hivern poden estar glaçats o no, i les dades no ho saben. Amb el filtre pla, la «i» diu «Lakes show as flat ground, frozen or not.»
- **Vora sense veí**: on falta el relleu del costat, la finestra de Horn repeteix el píxel de la vora i el pendent surt a la meitat. Si el filtre té un màxim de pendent, aquesta vora d'un píxel no es marca, perquè un terreny dret no passi per un de més suau.
- **Pla amb orientació**: el terreny per sota de 5° no té orientació, i no pot coincidir res. La interfície ho diu amb «Flat ground has no aspect».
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
- **FR-004**: El terreny marcat porta un blau suau amb una vora més fosca, sense trama, sobre el relleu gris. MUST NOT ser verd ni fer servir cap color càlid, i MUST NOT dur cap símbol d'aprovació. El color surt de `packages/design-tokens`.
- **FR-005**: El filtre MUST ser una vista del mapa (spec 006): mai alhora que el pendent. En fer zoom la marca MUST NOT desaparèixer ni canviar de color: es queda la tessel·la més gruixuda fins que la fina és a punt. De zoom 14 en amunt es torna a pintar més fina (#315). Es pinta des de zoom 10, o des de 13 amb un màxim per sota de 30°, i per sota de z13 sense vora (#331). Mentre una tessel·la més fina carrega o si falla, MapLibre hi dibuixa la que hi ha a sobre o les filles: si allò que es veu s'ha pintat per sota de z13, el panell MUST dir que és una estimació, també a zoom 13 o més, i l'avís de la fallada MUST quedar.
- **FR-006**: El filtre MUST mantenir-se en canviar de vista, en moure el mapa i en recarregar, i l'adreça de la pàgina MUST descriure sempre la vista, de manera que copiar-la és compartir-la (#218).
  - **Format**: el hash `#zoom/lat/lng/bearing/pitch` de MapLibre no es toca. La resta va a la consulta: `?view=filter&slope=30-45&aspect=N,NE&elevation=2200-`. `view` és la vista (`relief`, `slope`, `elevation`, `avalanche` o `filter`). Les altres tres només hi són a la vista «Filter». Un rang és `des-de-fins` amb qualsevol extrem obert, o `any`. Sense `aspect` són totes les orientacions, sense `elevation` qualsevol altitud i sense `slope` el valor per defecte (30–45°). Només s'accepten els valors que els botons poden posar. El codi és a `packages/map-engine/src/views/address.ts`.
  - **Obrir**: l'adreça guanya al que hi ha desat. Amb `view=filter`, el filtre surt sencer de l'adreça, i una part que falta o falla pren el valor per defecte. Una vista desconeguda obre «Relief». Sense `view`, s'obre el que hi ha desat al dispositiu. El que s'obre queda desat.
  - **Desat**: el filtre es guarda al dispositiu amb les mateixes paraules. Qualsevol altra cosa vol dir 30–45°.
  - **Escriure**: sense entrades noves a l'historial, conservant els paràmetres que no són nostres. En anar enrere o endavant es torna a escriure, perquè digui el que es pinta. Si el filtre està apartat (spec 008), l'adreça guarda la vista triada. L'enllaç no porta mai la línia, cap GPX ni la posició de l'usuari.
  - **Copiar**: el panell té «Copy link», que confirma amb «Link copied» fins que el filtre canvia. L'enllaç copiat només porta els nostres paràmetres i el hash del mapa. Si el porta-retalls es nega, l'enllaç surt en un quadre per copiar-lo a mà.
  - #155 hi afegeix `point=lat,lng`, el punt fixat (spec 010, FR-008), també a l'enllaç copiat. Els paràmetres que no coneix aquesta versió es conserven.
- **FR-007**: La lectura del punt MUST afegir-hi l'orientació, en lletres i en graus.
- **FR-008**: «Encara carrega», «no hi ha dades», «ha fallat» i «res no compleix el filtre» MUST ser quatre estats diferents a la pantalla.

#### Zones planes

- **FR-009**: Les zones planes MUST ser un preset de la vista «Filter», amb la mateixa marca, mai alhora que el pendent. El llindar és un sol valor a `packages/map-engine`.
- **FR-010**: Sempre que el filtre només marqui terreny pla, el text que un pla pot ser a sota d'una pala que descarrega MUST ser visible sencer, amb el panell obert i amb el panell plegat, a totes les mides.

#### Text

- **FR-011**: Cap text MUST dir o suggerir que el terreny marcat és recomanable, ni que el que no ho està és pitjor o millor (constitució I). La vista es diu «Filter» i el panell «Filter terrain», mai «Find good slopes».
- **FR-012**: El filtre MUST mostrar la font i la resolució de les dades, com la capa de pendent.

- **FR-014**: En un telèfon dret, el panell MUST poder-se arrossegar avall per veure el mapa. Petit, conserva els avisos, l'estat de les dades i l'enllaç als butlletins; més avall es plega. També es fa amb el teclat.

#### Dades

- **FR-013**: L'orientació i el pendent del filtre MUST sortir dels mateixos graus de z13 que pinten el pendent i que llegeix la fitxa, abans i després de #170, calculats fora del fil principal. Finer que z13, el pendent i l'altitud s'interpolen de manera bilineal entre els centres dels píxels de z13, i l'orientació surt del gradient interpolat, mai de la mitjana de dos angles. No en té si el pendent o aquest gradient queden per sota de 5°. La fitxa llegeix el mateix al centre del píxel pintat. La cobertura MUST continuar sortint dels arxius de pendent. Per sota de z13 (#331) MUST pintar-se així, píxel a píxel:
  - **Mínim** de 30, 35, 40 o 45°: el píxel compleix si la classe més dreta que hi ha a sota hi arriba. Un mínim de 50°, que les classes no tenen, marca tota la classe de 45, perquè cap terreny dret quedi sense marcar per un relleu massa llis.
  - **Mínim** per sota de 30°: qualsevol píxel amb una classe de 30 o més el compleix. Només on la classe és 0 es mira el pendent del relleu del mateix zoom.
  - **Màxim** de 30° o més: un píxel amb terreny a partir del màxim MUST NOT marcar-se, encara que també n'hi hagi que compleix.
  - **Màxim** per sota de 30° («Flat», «under 20», «under 25»): MUST NOT pintar-se per sota de z13, perquè les classes comencen a 30° i no el poden guardar.
  - L'orientació i l'altitud surten del relleu del mateix zoom.
  - Les classes MUST NOT fer-se mitjana ni filtrar-se: es llegeixen píxel a píxel.

### Key Entities

- **Filtre**: orientacions triades, rang de pendent, rang d'altitud.
- **Terreny de prop**: per a cada punt, els graus interpolats de z13 i l'orientació, o «sense orientació» si és gairebé pla.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (correcció): en 200 punts repartits entre els Pirineus i els Alps, el que marca el filtre coincideix amb la lectura del punt en tots. Els punts a menys de mig pas d'un límit es compten a part.
- **SC-002** (orientació): contra una referència independent amb la mateixa finestra, l'error d'orientació és de 10° o menys en el 95 % dels punts amb 20° de pendent o més.
- **SC-003** (temps): canviar el filtre amb la vista ja carregada es veu en 200 ms o menys a l'escriptori i 500 ms o menys en un iPhone 13.
- **SC-004** (fil principal): cap tasca del filtre passa de 4 ms al fil principal (constitució V), i l'òrbita de prova no perd més d'un 10 % de fotogrames amb el filtre actiu.
- **SC-005** (dades): canviar el filtre no baixa cap dada nova de la mateixa vista.
- **SC-006** (accessibilitat): tot el filtre es pot fer amb teclat i amb lector de pantalla, i axe no hi troba cap error.
- **SC-007** (text): cap cadena nova conté les paraules prohibides de la constitució I; ho comprova un test.

- **SC-008** (navegador o arxiu): en mòbil simulat i amb la mateixa vista, el temps des d'activar el filtre fins a veure'l sencer es compara amb llegir-lo d'un arxiu de prova amb les mateixes dades. Es mesura amb el pendent activat i sense: sense, el navegador ha de baixar el relleu (uns 104 KB per tessel·la, contra uns 50 de l'arxiu). Si en algun dels dos casos la mediana del navegador és més d'un 10 % més lenta, es guarden arxius.

## Fora d'abast

- Ombra real per dia i hora, i perfil sota el dit: són idees de #156 que no necessiten aquestes dades. Proposta: una targeta a part cadascuna.
- Creuar el filtre amb el butlletí del dia (condicions per pala).
- Guardar més d'un filtre amb nom.
- Suggerir vessants.

## Decisions de l'Alex (2026-12-22)

1. **Marca** (canviada el 2026-12-24, #264): blau suau i vora, sense trama, sobre el relleu gris. La resta no s'enfosqueix, perquè les pales dretes del voltant s'han de continuar veient.
2. **Pendent**: límits fixos a 5, 20, 25, 30, 35, 40, 45 i 50°. Són límits on tothom pot entendre el que tria. Ja no depenen de la mida de cap arxiu.
3. **Zones planes** (preset del filtre des del 2026-12-24, #174): menys de 5°, com a punt de partida sense cap mesura que l'avali. Es fixa a l'app amb dos o tres llocs on l'Alex sap que es queda parat.
4. **Zoom i càlcul** (canviada el 2026-12-27, #331): el filtre es veu des de zoom 10, i des de 13 si el màxim de pendent és inferior a 30°. Més lluny, el mapa diu «Zoom in to see the filter». De z10 a z12 és una estimació (FR-013). Es calcula al navegador, i les tessel·les es pinten de z10 a z15, com les del pendent: passat el zoom 15 el mapa les estira (#315). Si això és més lent que llegir-ho d'un arxiu, es guarden arxius (l'Alex: «si calcularho al navegador implicar mes lent, gyardem arxius»). SC-008 diu com es mesura.
5. **Ordre**: primer es decideix el detall de prop (#139 i #170) i després es construeixen les dades una sola vegada. Decidit el 2026-12-22: el detall de prop no reconstrueix cap arxiu (spec 005), i per tant el filtre no l'ha d'esperar. El pla ha de resoldre com coincideixen el filtre i el pendent interpolat de prop (FR-002).
6. **Preu**: el filtre és gratuït.
