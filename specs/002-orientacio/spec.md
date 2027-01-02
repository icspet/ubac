# Feature Specification: Orientació (noms, bruixola i cercador)

**Feature Branch**: `002-orientacio`
**Created**: 2026-12-18
**Status**: Approved per l'Alex el 2026-12-18, amb totes les propostes (vegeu Decisions)
**Input**: Peticions de l'Alex: "estaria bé tenir els noms dels cims al mapa, o alguna informació; si no, costa molt saber on ets", "quan posarem la bruixola?", "hi hauria d'haver un cercador a dalt que et porti a qualsevol lloc, per exemple si busco 'ordino arcalis'". Referència d'estil: una captura del mapa 3D de FATMAP ("en aquest estil, amb els cims i tot"), presa com a referència de densitat i llegibilitat, no per copiar-ne l'aspecte.

## Context

Avui el mapa és relleu 3D, ombrejat i la capa de pendent, sense cap nom. A z11 amb inclinació no se sap quina vall és quina. Aquesta feature afegeix tres coses que ajuden a situar-se: noms sobre el terreny (cims amb cota, pobles, valls, glaceres, refugis, remuntadors, pistes, carreteres i pistes forestals), una bruixola clara i un cercador que porta la càmera a un lloc.

La referència de FATMAP mostra el nivell que es vol: un triangle petit al cim, el nom i la cota a sota en dues línies ("Dufourspitze" sobre "4634m"), text clar amb halo fosc que es llegeix sobre neu i sobre roca, desenes de cims a zoom regional amb inclinació, sempre drets de cara a la pantalla; noms de glacera en cursiva; noms d'alps i llogarets en la mateixa lletra petita; una rosa dels vents rodona amb N, E, S i O que gira amb el mapa. L'aspecte d'Ubac surt de `DESIGN.md` i dels tokens: no es reprodueix ni la marca ni els colors de FATMAP.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Saber on soc pels noms del terreny (Priority: P1)

Un esquiador obre Ubac als Pirineus, inclina la vista i veu els noms dels cims amb la cota ("Pica d'Estats" i "3143 m" a sota), els pobles, les valls i els refugis. En allunyar-se, els noms petits desapareixen i queden els cims més alts i els pobles grans, com a Google Maps: el mapa no s'omple mai de text.

**Why this priority**: és el que l'Alex troba més a faltar ("costa molt saber on ets"), i el cercador i la bruixola són més útils quan el mapa ja té noms.

**Independent Test**: obrir el mapa a la vista dels Pirineus (z11,6, inclinació 62°), comprovar que hi ha almenys 10 cims amb nom i cota, allunyar fins a z9 i comprovar que en queden pocs i que són els més alts de la vista.

**Acceptance Scenarios**:

1. **Given** el mapa a z10 sobre el Pirineu central, **When** el miro sense inclinació, **Then** veig "Aneto" amb "3404 m" i "Pica d'Estats" amb "3143 m" (les cotes, les d'OSM a la data de la construcció), amb el nom en Atkinson Hyperlegible Next i la cota en Atkinson Hyperlegible Mono.
2. **Given** el mapa a z11 o més amb inclinació de fins a 80°, **When** giro la càmera, **Then** les etiquetes es mantenen dretes, de cara a la pantalla, i no se solapen.
3. **Given** qualsevol zoom, **When** moc el mapa, **Then** cada classe d'etiqueta només apareix a la seva franja de zoom (taula de FR-004) i, dins una franja, guanyen els cims més alts quan no hi caben tots.
4. **Given** la capa de pendent activa, **Then** cap etiqueta ni línia d'aquesta feature fa servir colors càlids (groc, taronja, vermell, porpra) i el pendent es continua llegint per sota.
5. **Given** un refugi, una pista o un remuntador al mapa, **Then** el text només en diu el nom i el tipus; mai diu ni suggereix que un lloc, una pista o un itinerari sigui segur o recomanat.
6. **Given** el mapa amb noms, **Then** l'atribució diu "© OpenStreetMap contributors" amb l'enllaç a la llicència, a més de la de Mapterhorn.

---

### User Story 2 - Anar a un lloc pel nom (Priority: P1)

L'Alex escriu "ordino arcalis" al cercador de dalt. Mentre escriu, surt una llista amb "Ordino-Arcalís, Ski area, Andorra" al primer lloc. Tria el resultat amb Enter i la càmera vola en 3D fins a l'estació, amb una zoom i una inclinació que deixen veure el domini i els cims del voltant.

**Why this priority**: és l'altra manera de saber on ets, i avui només es pot anar a tres vistes fixes (Europe, Pirineus, Chamonix).

**Independent Test**: amb respostes del cercador gravades, escriure "ordino arcalis", triar el primer resultat i comprovar on acaba la càmera.

**Acceptance Scenarios**:

1. **Given** el cercador buit, **When** escric com a mínim 2 caràcters i m'aturo, **Then** en menys de 600 ms veig fins a 6 suggeriments amb el nom, el tipus en anglès (Peak, Ski area, Village, Town, Hut, Pass, Glacier, Valley, Place) i el país o la regió.
2. **Given** els suggeriments, **When** en trio un amb el ratolí, amb el dit o amb les fletxes i Enter, **Then** la càmera vola al lloc en 2,4 s (o hi salta si hi ha `prefers-reduced-motion`), amb la zoom i la inclinació del tipus (FR-016), i una marca discreta assenyala el punt.
3. **Given** el cercador, **When** faig servir només el teclat ("/" per entrar-hi, fletxes, Enter, Escape), **Then** puc fer tota la cerca, i un lector de pantalla anuncia quants resultats hi ha i quin està triat.
4. **Given** una cerca sense resultats, **Then** la llista diu "No places found" i no mou la càmera.
5. **Given** el servei de cerca no respon o limita les peticions, **Then** el cercador diu "Search is unavailable right now" i el mapa segueix funcionant; Enter fa una cerca única al servei de reserva (FR-019).
6. **Given** el cercador, **Then** hi ha visible on va la cerca: "Search by Photon, © OpenStreetMap contributors".

---

### User Story 3 - Saber cap a on miro (Priority: P2)

Amb la vista girada, una bruixola rodona a dalt al centre mostra on és el nord amb una agulla que gira amb el mapa; les lletres N, E, S i O (en anglès, N, E, S, W) queden dretes i quietes (decisió 14). Un clic o Enter la torna al nord.

**Why this priority**: l'Alex la demana, i en 3D és fàcil perdre el nord. És un control petit, sobre un control que ja existeix.

**Independent Test**: girar el mapa 135°, comprovar que la punta nord de l'agulla apunta al nord del mapa, i fer-hi clic.

**Acceptance Scenarios**:

1. **Given** el mapa girat a qualsevol rumb, **Then** l'agulla de la bruixola gira amb el mapa i la seva punta nord apunta al nord, també amb inclinació; les lletres no giren.
2. **Given** el mapa girat, **When** faig clic a la bruixola o hi faig Enter o Espai amb el focus, **Then** el rumb torna a 0° en una animació curta (cap animació amb `prefers-reduced-motion`) i la inclinació no canvia.
3. **Given** el mapa en 3D sobre neu o sobre roca fosca, **Then** la bruixola es veu, sobre la superfície de vidre de `DESIGN.md`, amb una mida màxima de 48 px.

---

### Edge Cases

- Noms amb dues llengües a l'etiqueta `name` d'OSM ("Pica d'Estats / Pique d'Estats"): es mostra tal com és a `name` (decisió 6).
- Cim sense cota a OSM: es mostra el nom sense la segona línia; mai es posa una cota calculada del DEM com si fos la d'OSM.
- Cota amb format no numèric (`ele=3143 m`, `ele=~3000`): si no es pot llegir com a número de metres, no es mostra.
- Cim sense nom però amb cota: no es mostra a aquesta feature.
- Glaceres que ja no existeixen o han minvat: el nom surt d'OSM i pot estar desfasat; no es dibuixa cap polígon de glacera en aquesta feature, només el nom.
- Etiqueta darrere d'una carena amb inclinació: un cim no ha de flotar per sobre de la muntanya que el tapa (SC-007). Els noms de lloc s'amaguen a més de 3 vegades la distància al centre (FR-004); dins d'aquest tall, algun poble llunyà encara pot sortir per sobre d'una carena.
- Fora de les regions construïdes (Pirineus i Alps): hi ha el mapa base de noms generals si existeix, o cap etiqueta. El cercador funciona a tot Europa; si el resultat és fora de les regions, la càmera hi va igual i no hi ha noms de muntanya.
- Resultat del cercador amb una caixa (estació, glacera, vall): la càmera encaixa la caixa en lloc d'anar a un punt, amb un límit de zoom (FR-016).
- Peticions de cerca que arriben desordenades en escriure de pressa: es mostra només la resposta de l'última consulta i es cancel·len les anteriors.
- Sense xarxa: el cercador diu "Search is unavailable right now"; les etiquetes que ja s'han carregat es queden.
- `prefers-reduced-motion`: cap vol, la càmera salta; la bruixola no s'anima en tornar al nord.
- Pantalla de mòbil (390 px): tancat, el cercador és un botó de 48 px a la fila de dalt i no tapa la marca ni la bruixola, que queda centrada sota la fila (decisió 10). Obert, ocupa tota l'amplada i tapa la marca i l'interruptor del pendent fins que es tanca (decisió 11). La llista de resultats no passa del 60 % de l'alçada.
- Desenvolupament sense dades: si la carpeta de dades no té els arxius de noms, `pnpm dev` funciona i el mapa no té etiquetes, sense errors de consola.

## Requirements _(mandatory)_

### Functional Requirements

Definicions. **Zoom**: la zoom del mapa de MapLibre amb tessel·les de 512 px, com a la spec 001. **Franja**: un interval de zooms on es mostren unes classes d'etiqueta (FR-004). **Regió**: Pirineus i Alps, les mateixes caixes que la spec 001.

#### Noms al mapa

- **FR-001**: El mapa MUST mostrar etiquetes de dades obertes d'OpenStreetMap per a: cims (amb nom, i la cota en metres quan hi és), colls i ports, serralades, valls, glaceres, pobles i ciutats, llogarets, alps i paratges amb nom, refugis guardats i no guardats, estacions d'esquí, remuntadors, pistes d'esquí, carreteres i pistes forestals.
- **FR-002**: L'etiqueta d'un cim MUST tenir un triangle petit al cim, el nom i, a sota, la cota en Atkinson Hyperlegible Mono amb la unitat ("3143 m"). El text MUST quedar dret de cara a la pantalla a qualsevol inclinació i rumb.
- **FR-003**: Les etiquetes MUST seguir `DESIGN.md`: Atkinson Hyperlegible Next per als noms i Mono per a les xifres, mida mínima 13 px, sentence case (es respecta l'escriptura d'OSM; mai majúscules forçades ni lletres espaiades), text clar dels tokens `grafit` amb halo fosc dels tokens perquè es llegeixi sobre neu i sobre roca; la cota fa servir el mateix to clar que el nom (`neu`), no un gris (decisió 13). El nom va sota el triangle del cim i la cota sota el nom (decisió 15). Els noms de glacera van en cursiva. Cap color càlid (els reserven el pendent i les allaus) i cap color fora de `packages/design-tokens`.
- **FR-004**: Les etiquetes MUST aparèixer per franges de zoom, com a Google Maps, mai totes alhora. Franges fixades amb l'Alex a l'app (T013, 2026-12-21):

  | Franja | Què es mostra |
  | --- | --- |
  | z5 a z6 | Les ciutats grans (les que Protomaps ja mostra a z5). Cap cim. |
  | z7 a z8 | El de sobre, més la resta de ciutats i les viles (z8). Cap cim. |
  | z9 | El de sobre, més serralades. Cap cim. |
  | z10 | El de sobre, més les pistes amb grau (només les línies, a Relief: FR-022), els cims més alts o prominents de la vista i els pobles més grans (`population_rank` 4 de Protomaps); en una vista inclinada, tots els pobles. |
  | z11 a z12 | El de sobre, més la resta de pobles i la majoria de cims amb nom i cota, glaceres, valls, refugis i estacions d'esquí. |
  | z13 i més | El de sobre, més cims menors, colls i ports, alps i paratges, llogarets, remuntadors, pistes d'esquí i pistes forestals. |

  En una vista inclinada, els noms de lloc (ciutats, viles, pobles, llogarets i paratges) s'amaguen quan són a més de 3 vegades la distància entre la càmera i el centre del mapa. Els cims no.

- **FR-005**: Dins cada franja, quan no hi caben totes les etiquetes, MUST guanyar per aquest ordre: classe (poble i cim abans que paratge), cota, i prominència només per desempatar quan OSM la té (decisió 17). Les etiquetes no es poden solapar entre elles ni amb els controls de la interfície.
- **FR-006**: El nombre d'etiquetes visibles per pantalla MUST quedar per sota d'un màxim per franja (SC-003), amb llindars que l'Alex fixa a l'app.
- **FR-007**: Les línies de carreteres, pistes forestals, remuntadors i pistes d'esquí MUST ser primes i neutres (tokens `grafit`), per sota de les etiquetes i sense tapar el pendent. Les pistes d'esquí MUST NOT dur els colors de dificultat habituals (verd, blau, vermell, negre), perquè el vermell és un color de dada de pendent. Excepció (#144, decisió de l'Alex del 2026-12-26): a la vista Relief, sense cap línia oberta, una pista de descens d'estació MUST dur el color del seu grau (FR-022).
- **FR-008**: Cap text d'aquesta feature MUST dir o suggerir que un lloc, un refugi, una pista o un itinerari sigui segur o recomanat ("safe", "safe route", "recommended", "easy way") (constitució I). Els remuntadors i les pistes no diuen si estan oberts: OSM no ho sap.
- **FR-009**: Les dades de noms MUST venir d'arxius PMTiles per regió, amb el mateix model que el pendent: una carpeta de dades fora del repositori al portàtil de l'Alex en local (servida per `pnpm dev` amb peticions de rang), un arxiu de prova petit comès per a CI i e2e, i Cloudflare R2 en desplegar (com T034).
- **FR-010**: L'atribució del mapa MUST citar "© OpenStreetMap contributors" amb l'enllaç a https://www.openstreetmap.org/copyright, i el mapa base de Protomaps si se'n fa servir (ODbL, obra produïda).
- **FR-011**: Si l'arxiu de noms d'una regió no hi és o falla, el mapa MUST seguir funcionant sense etiquetes allà i sense errors de consola.
- **FR-021**: Les etiquetes MUST estar sempre actives, sense interruptor, en aquesta feature (decisió 7).
- **FR-022**: Les pistes d'esquí MUST dibuixar-se primes i neutres, amb el nom a z14 o més, i els itineraris d'esquí de muntanya d'OSM (`piste:type=skitour`) MUST NOT dibuixar-se (decisions 2 i 3). Excepció (#144): a la vista Relief, i només mentre no hi ha al mapa cap color de pendent ni de perill, una pista `piste:type=downhill` MUST dibuixar-se contínua amb el color de `piste:difficulty`: `novice` verd, `easy` blau, `intermediate` vermell i `advanced` negre amb vora clara (tokens `pista`), des de z10, perquè en una vista inclinada també es vegin les estacions del fons (capa `piste_grade` de `ubac-muntanya`; decisió de l'Alex del 2026-12-27). Les neutres comencen a z13 a totes les vistes. `expert`, `freeride`, `extreme`, les pistes sense grau, les `piste:grooming=backcountry` i les de fons es queden neutres. Com que una línia oberta pot marcar trams drets amb els colors de pendent, amb qualsevol línia oberta les pistes són neutres. La llegenda del relleu diu que el color és el grau de l'estació.

#### Glaceres (#146)

- **FR-023**: El mapa MUST marcar la superfície de les glaceres d'OpenStreetMap (`natural=glacier`, amb nom o sense; capa `glacier_area` de `ubac-muntanya`) des de z11, la mateixa zoom que el nom, amb un ratllat clar de traços curts en un to fred (token `glacera`), sense contorn i sense distingir cap part del gel. Els traços MUST tenir la mateixa mida a la pantalla a qualsevol zoom, i quedar clavats al terreny: els nous surten a poc a poc entre els que ja hi eren. Mentre es fa zoom, el mapa els torna a dibuixar tros a tros, i un tros pot anar un moment fins a mig nivell endarrerit (#332, decisió de l'Alex del 2026-12-27). Mentre n'hi ha alguna a les tessel·les de la pantalla (no només al que la consulta del mapa pintat troba, que amb el mapa inclinat en perd), cada vista MUST dir-ho a la llegenda: amb ratllat, "Glacier: crevasses possible anywhere on it, and outside the hatch too. Outline from OpenStreetMap, may be out of date."; sense, "Glacier in or near this view, not marked here: crevasses possible anywhere on it and around it. Relief shows its outline, from OpenStreetMap, may be out of date.". On la llegenda s'amaga (filtre, targeta de regió, targeta d'un punt acoblada, dibuix a Elevation al mòbil), la frase MUST ser on hi ha els altres avisos. Amb una línia oberta en un mòbil dret de 700 px d'alçada o menys, on el panell de la línia arriba sobre la llegenda (#341), la frase MUST ser al panell, sota el nom i els botons, es desplaça amb les xifres (amb "More below" si queda tallada) i la llegenda no la repeteix; a Relief només amb 600 px d'alçada o menys. En un mòbil dret de menys de 380 px d'ample, amb una línia compartida o la caixa "Copy link" oberta, el panell és més alt i la frase hi MUST ser també fins a 799 px d'alçada, a Relief inclòs. A Avalanche i dibuixant a Elevation es queda a la llegenda. Amb els gràfics de la línia oberts en un mòbil dret, el panell acaba just sobre la llegenda i la frase MUST ser a la llegenda, amb les altres notes (#157, 2026-12-29); a Avalanche, i a Elevation i Winter fins a 600 px d'alçada, es manté el que diu aquest requisit. Excepció coneguda: dibuixant a Elevation amb menys de 380 px d'ample i de 501 a uns 530 px d'alçada, el panell tapa el començament de la frase. La frase MUST NOT moure cap control: al full del filtre i a la targeta de regió del mòbil dret va a dalt de tot, sota l'agafador, i amb 700 px d'alçada o menys la rosa i el cos del full tenen la mateixa alçada amb frase o sense (a 320 x 568 s'accepta un petit moviment). La targeta d'un punt marcat que és sobre una glacera MUST dir "Glacier: crevasses possible anywhere. Outline from OpenStreetMap, may be out of date.", a qualsevol zoom, i si la lectura falla, "Glacier data did not load.". No hi ha dades d'esquerdes ni data del contorn, i cap text en suggereix (constitució I). Sense cap interruptor. Un arxiu construït sense la capa no dibuixa res, no diu res i no és cap error. Excepció: la pestanya dels llocs desats no ho diu (decisió de l'Alex del 2027-01-02, spec 022); les de la vista i la línia, sí.
- **FR-024**: El ratllat (amb una vora fosca, perquè es vegi sobre relleu clar) MUST anar per sota de tot el que pinta una vista, perquè no canviï cap color de pendent, de perill ni del filtre. Es dibuixa a Relief, Slope (sota les classes, que el tapen on n'hi ha) i Sun. A Elevation, Avalanche i Filter no es dibuixa, perquè tintaria colors translúcids o es confondria amb una banda o amb el ratllat de "sense butlletí". A Aerial la foto el tapa. L'avís i la targeta hi són a totes les vistes; a Avalanche no hi ha targeta de punt.

#### Bruixola

- **FR-012**: El mapa MUST tenir una bruixola rodona d'un màxim de 48 px, a dalt al centre de la pantalla (decisió 5), a la superfície de vidre de `DESIGN.md`, amb les lletres N, E, S i W dretes i fixes, de 13 px (el mínim de `DESIGN.md`), a prop de la vora del dial (la N en negreta, la resta més fines), i una agulla al centre, de 8 px de llarg per banda perquè no toqui les lletres, amb la punta nord en el token `accent`. Només l'agulla gira amb el rumb del mapa; les lletres no giren mai (decisió 14). Es veu sempre, també a rumb 0°. Al mòbil (390 px) va centrada just sota la fila de dalt (decisió 10).
- **FR-013**: Un clic, Enter o Espai sobre la bruixola MUST tornar el rumb a 0° sense canviar la inclinació; l'agulla torna a apuntar amunt. Té nom accessible ("Reset bearing to north"), focus visible i zona tàctil de 48 px.
- **FR-014**: La bruixola MUST substituir la `NavigationControl` actual (avui només mostra la bruixola, a dalt a la dreta), no afegir-ne una segona. La rotació s'aplica només a l'agulla, sense un render de React per fotograma.

#### Cercador

- **FR-015**: Hi MUST haver un cercador a la fila de dalt de la pantalla, amb suggeriments mentre s'escriu, de cims, estacions d'esquí, pobles i ciutats, refugis, colls i ports, glaceres i valls de tot Europa. Els resultats MUST estar restringits a Europa i afavorir els que són a prop de la vista actual.
- **FR-016**: Triar un resultat MUST portar la càmera al lloc en 3D, amb una zoom i una inclinació per tipus (cim z13 i 60°; estació d'esquí, encaixar-ne la caixa fins a z14 i 55°; poble z13 i 50°; ciutat z12 i 45°; refugi z14 i 55°; coll z13,5 i 55°; la resta, encaixar la caixa o z12), en 2,4 s, o un salt sense animació amb `prefers-reduced-motion`. El rumb es manté. Una marca d'accent (token `accent`, mai càlid) assenyala el punt fins a la cerca següent o Escape.
- **FR-017**: El cercador MUST seguir el patró combobox de WAI-ARIA 1.2: "/" hi posa el focus, fletxes per moure's, Enter per triar, Escape per tancar la llista i després per buidar el camp; el lector de pantalla anuncia el nombre de resultats. Text de la interfície en anglès: placeholder "Search peaks, resorts, places", "No places found", "Search is unavailable right now".
- **FR-018**: El cercador MUST enviar consultes al servei extern només quan l'usuari escriu (2 caràcters o més, després de 250 ms sense teclejar), cancel·lar les consultes velles, no enviar cookies ni cap identificador, i enviar com a molt la posició del centre de la vista arrodonida a 0,1° i el zoom de la vista arrodonit a un enter (de 0 a 18), perquè Photon doni més pes als llocs propers quan la vista és de prop. És una crida nova a un tercer: aquest requisit en dona el motiu (constitució VI).
- **FR-019**: Si el servei de cerca principal falla o limita, el cercador MUST dir-ho, i Enter MUST fer una sola consulta al servei de reserva, sense suggeriments mentre s'escriu (la política del servei de reserva prohibeix l'autocompletat).
- **FR-020**: El cercador MUST mostrar l'atribució del servei i de les dades ("Search by Photon, © OpenStreetMap contributors").

### Key Entities

- **Etiqueta**: un objecte amb nom i classe (cim, coll, serralada, vall, glacera, poble, llogaret, paratge, refugi, estació, remuntador, pista, carretera, pista forestal), cota i prominència opcionals, i una zoom mínima.
- **Arxiu de noms de regió**: PMTiles vectorial d'una regió, amb les capes de muntanya d'Ubac (vegeu `plan.md`) i el manifest de la construcció (data de les dades d'OSM, versió de l'eina).
- **Resultat de cerca**: nom, tipus, país o regió, punt i, si n'hi ha, caixa.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (cerca, cas de l'Alex): escriure "ordino arcalis" dona "Ordino-Arcalís" (estació d'esquí, Andorra) com a primer resultat, i triar-lo deixa el centre de la càmera a menys de 2 km de 42,627 N 1,491 E, a una zoom entre 12 i 14 i amb una inclinació de 45° o més. Comprovat amb el servei real el 2026-12-18 (primer resultat, `landuse=winter_sports`, amb caixa).
- **SC-002** (cerca, cobertura): en una llista de 12 consultes de prova (per exemple "ordino arcalis", "pica d'estats", "aneto", "refugi de colomers", "port de la bonaigua", "baqueira", "chamonix", "zermatt", "dufourspitze", "vall de nuria", "grossglockner", "mer de glace"), el lloc buscat és entre els 3 primers en 11 o més. Es mesura a mà contra el servei real i es desa el resultat; l'e2e fa servir respostes gravades.
- **SC-003** (densitat): en una pantalla d'escriptori de 1440 x 900, el nombre d'etiquetes visibles no passa de 20 a z5 a z8, 35 a z9 a z10, 75 a z11 a z12 i 80 a z13 o més; en una vista inclinada (45° o més), de 70 per sota de z11 i 140 a z11 o més; en una de mòbil de 390 x 844, la meitat. Cap etiqueta se solapa amb una altra ni amb els controls. Llindars fixats amb l'Alex a l'app (T013, 2026-12-21). L'Alex accepta que a la vora de dalt d'una franja es passi per 1 a 3 etiquetes (z8,9 a Chamonix, 23; z10,5 als Pirineus, 36) i els 43 de Chamonix a z10,5, sobretot cims (T014).
- **SC-004** (cims a zoom regional): a z10 sobre el Pirineu central es veuen "Aneto" amb la seva cota i "Pica d'Estats" amb la seva cota; a z10 sobre el Monte Rosa es veu "Dufourspitze" amb "4634 m"; a la vista Pirineus (z11,6, inclinació 62°) es veuen 10 cims o més amb nom i cota en metres. Cap cim a z8 o menys.
- **SC-005** (fil principal, constitució V): amb noms i pendent actius, en una òrbita automàtica de 10 s (90° de rumb, z11,6, inclinació 62°, vista Pirineus), el temps de fotograma p95 és de 20 ms o menys a l'escriptori i de 40 ms o menys al mòbil emulat (CPU 4x), sense cap tasca llarga de més de 50 ms després dels 2 primers segons. Es mesura amb noms i sense noms, i la diferència es desa.
- **SC-006** (cerca, temps): el p75 entre deixar d'escriure i veure els suggeriments és de 600 ms o menys amb xarxa 4G emulada. Cap consulta abans que l'usuari escrigui i cap consulta per a menys de 2 caràcters.
- **SC-007** (llegibilitat en 3D): a inclinacions de 0°, 45° i 70°, el text de les etiquetes queda horitzontal a la pantalla; la relació de contrast entre el text i el seu halo és de 4,5:1 o més; cap cim tapat per una carena es dibuixa sobre la carena que el tapa (es comprova en 3 vistes fixes amb baseline visual). Alguns noms de poble llunyans de la plana sí que s'hi poden dibuixar: l'Alex vol veure noms lluny (T013, 2026-12-21).
- **SC-008** (bruixola): a qualsevol rumb, la rotació de l'agulla és la del mapa amb un error de 1° o menys i les lletres queden a 0°; el clic o Enter torna el rumb a 0° en 1 s o menys i la inclinació no canvia; zona tàctil de 48 px; contrast de 3:1 o més del dibuix sobre la superfície de vidre.
- **SC-009** (accessibilitat): la cerca sencera es pot fer només amb el teclat, i una revisió amb axe del cercador obert no troba cap error.
- **SC-010** (pes): el JS de l'app es manté per sota del pressupost (420 KB gzip) i aquesta feature hi afegeix 15 KB gzip o menys, sense dependències noves al client. Una pantalla de mòbil a z12 baixa 1 MB o menys de tessel·les de noms.
- **SC-011** (cost i dades, constitució VI): les mides dels arxius de noms de cada regió i el cost mensual es desen a `plan.md` després de la primera construcció; el cost afegit és de 0 EUR mentre les dades càpiguen al nivell gratuït de R2 (10 GB amb el pendent) i el cercador faci servir el servei públic.
- **SC-012** (colors i textos): un test unitari falla si algun color de les capes d'etiquetes o de línies d'aquesta feature és un token `risc` o no és un token (les capes de grau de les pistes fan servir els tokens `pista`); `pnpm lint` passa sobre tota la còpia nova.

## Assumptions

- OpenStreetMap té els cims dels Pirineus i els Alps amb nom i la majoria amb `ele`; la prominència (`prominence`) hi és en pocs cims, de manera que l'ordre es basa sobretot en la cota.
- Les dades de noms es construeixen fora de línia al portàtil de l'Alex, com el pendent; la freqüència d'actualització (proposta: una vegada per temporada) no cal que sigui diària.
- El servei públic de Photon (komoot) es pot fer servir amb un ús raonable i sense clau; no té cap garantia de disponibilitat (vegeu `plan.md`).
- La primera versió és en anglès per a la interfície i amb els noms locals d'OSM al mapa.
- Les vistes fixes actuals (Europe, Pirineus, Chamonix) es queden; el cercador no les substitueix.
- El disseny del cercador i de la bruixola es fa abans amb `/ubac-mockups` (1440 i 390) i l'Alex el valida.

## Fora d'abast

- Itineraris de pujada o de baixada, i itineraris d'esquí de muntanya d'OSM (`piste:type=skitour`): no es dibuixen en aquesta feature (decisió 3, constitució I).
- Estat dels remuntadors o de les pistes (obert o tancat), horaris i preus.
- Cerca sense connexió i índex de cerca propi: és el camí a llarg termini (decisió 8), però no forma part d'aquesta feature.
- Etiquetes en diversos idiomes de la interfície (i18n ve després).
- Imatge de satèl·lit o ortofoto.

## Decisions (2026-12-18)

L'Alex ha aprovat la spec amb totes les propostes de les preguntes obertes.

1. **Fonts dels noms: opció A.** Un extracte del mapa base de Protomaps tallat a z14 per a carreteres, pobles, aigua i límits, més una capa pròpia `ubac-muntanya` construïda amb Planetiler i un esquema YAML per a la muntanya (`plan.md`, Recerca 3).
2. **Pistes d'esquí**: es dibuixen primes i neutres, sense colors de dificultat, amb el nom a z14 o més (FR-007, FR-022). Canviada el 2026-12-26 (#144): a la vista Relief porten el color del grau.
3. **Itineraris d'esquí de muntanya d'OSM** (`piste:type=skitour`): queden fora (constitució I).
4. **Format de la cota**: "3143 m", sense separador de milers.
5. **Bruixola**: a dalt al centre, com a la referència de FATMAP, sempre visible. El clic torna el nord i manté la inclinació (FR-012, FR-013).
6. **Noms amb dues llengües**: es mostren tal com són a `name` d'OSM ("Pica d'Estats / Pique d'Estats").
7. **Etiquetes**: sempre actives, sense interruptor de moment (FR-021).
8. **Cercador**: el servei públic de Photon ara. A llarg termini, un índex de cerca propi i estàtic per a les regions construïdes, fet amb la capa `ubac-muntanya` (spec a part quan toqui).
9. **Llindars de densitat**: es queda la proposta (20, 35, 60 i 80 etiquetes per pantalla a 1440 px a z5 a z8, z9 a z10, z11 a z12 i z13 o més; la meitat al mòbil). A la sessió d'ajust (T013, 2026-12-21) l'Alex puja z11 a z12 de 60 a 75, perquè l'excés eren cims i glaceres, i hi afegeix un límit per a la vista inclinada, perquè vol veure noms més lluny: 70 per sota de z11 i 140 a z11 o més (SC-003).

### Decisions sobre les maquetes de la T001 (2026-12-18)

L'Alex ha validat les maquetes del PR #101 amb aquests canvis:

10. **Bruixola al mòbil**: centrada just sota la fila de dalt, perquè a 390 px la fila no té lloc al centre (FR-012).
11. **Cercador obert al mòbil**: ocupa tota l'amplada i tapa la marca i l'interruptor del pendent mentre és obert (casos límit).
12. **Error del cercador**: només "Search is unavailable right now", sense segona línia (FR-017).
13. **Cota dels cims**: el mateix to clar que el nom (`neu`), perquè es llegeixi sobre neu (FR-003).
14. **Bruixola**: les lletres N, E, S i W queden dretes i quietes; només gira l'agulla, amb la punta nord en `accent` (FR-012 a FR-014, SC-008).
15. **Etiqueta del cim**: el nom sota el triangle del cim i la cota sota el nom (FR-002, FR-003).
16. **Lletres de la bruixola**: les lletres N, E, S i W fan 13 px, el mínim de `DESIGN.md` (Alex, 2026-12-19). La N va en negreta i la resta més fines; queden dretes dins el dial de 48 px, a prop de la vora, i l'agulla s'ha escurçat a 8 px per banda perquè no les toqui (FR-012).
17. **Ordre dels cims**: primer la cota i la prominència només per desempatar (Alex, 2026-12-20). Només un 3 a 4 % dels cims d'OSM tenen `prominence`; amb la prominència primer, un cim menor amb l'etiqueta passava per davant d'un de més alt sense. Es pot revisar si algun dia es calcula la prominència a partir del DEM.
18. **Un arxiu `ubac-muntanya` per regió**: el client llegeix `ubac-muntanya-pyrenees.pmtiles` i `ubac-muntanya-alps.pmtiles` com a fonts separades, perquè `pnpm dev` mostri els cims de la carpeta real sense fusionar arxius (Alex, 2026-12-20).
