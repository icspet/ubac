# Feature Specification: Orientació (noms, bruixola i cercador)

**Feature Branch**: `002-orientacio`
**Created**: 2026-12-18
**Status**: Draft, pendent d'aprovació de l'Alex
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
3. **Given** qualsevol zoom, **When** moc el mapa, **Then** cada classe d'etiqueta només apareix a la seva franja de zoom (taula de FR-004) i, dins una franja, guanyen els cims més alts o més prominents quan no hi caben tots.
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

Amb la vista girada, una bruixola rodona a la cantonada mostra on és el nord amb les lletres N, E, S i O (en anglès, N, E, S, W). Un clic o Enter la torna al nord.

**Why this priority**: l'Alex la demana, i en 3D és fàcil perdre el nord. És un control petit, sobre un control que ja existeix.

**Independent Test**: girar el mapa 135°, comprovar que la N de la bruixola apunta al nord del mapa, i fer-hi clic.

**Acceptance Scenarios**:

1. **Given** el mapa girat a qualsevol rumb, **Then** la bruixola gira amb el mapa i la N apunta al nord, i també ho fa amb inclinació.
2. **Given** el mapa girat, **When** faig clic a la bruixola o hi faig Enter o Espai amb el focus, **Then** el rumb torna a 0° en una animació curta (cap animació amb `prefers-reduced-motion`) i la inclinació no canvia.
3. **Given** el mapa en 3D sobre neu o sobre roca fosca, **Then** la bruixola es veu, sobre la superfície de vidre de `DESIGN.md`, amb una mida màxima de 48 px.

---

### Edge Cases

- Noms amb dues llengües a l'etiqueta `name` d'OSM ("Pica d'Estats / Pique d'Estats"): es mostra tal com és a `name` (proposta; vegeu Preguntes obertes).
- Cim sense cota a OSM: es mostra el nom sense la segona línia; mai es posa una cota calculada del DEM com si fos la d'OSM.
- Cota amb format no numèric (`ele=3143 m`, `ele=~3000`): si no es pot llegir com a número de metres, no es mostra.
- Cim sense nom però amb cota: no es mostra a aquesta feature (pregunta oberta).
- Glaceres que ja no existeixen o han minvat: el nom surt d'OSM i pot estar desfasat; no es dibuixa cap polígon de glacera en aquesta feature, només el nom.
- Etiqueta darrere d'una carena amb inclinació: no ha de flotar per sobre de la muntanya que la tapa. Es mesura (SC-007); si MapLibre no ho fa bé, es redueix la densitat a la llunyania.
- Fora de les regions construïdes (Pirineus i Alps): hi ha el mapa base de noms generals si existeix, o cap etiqueta. El cercador funciona a tot Europa; si el resultat és fora de les regions, la càmera hi va igual i no hi ha noms de muntanya.
- Resultat del cercador amb una caixa (estació, glacera, vall): la càmera encaixa la caixa en lloc d'anar a un punt, amb un límit de zoom (FR-016).
- Peticions de cerca que arriben desordenades en escriure de pressa: es mostra només la resposta de l'última consulta i es cancel·len les anteriors.
- Sense xarxa: el cercador diu "Search is unavailable right now"; les etiquetes que ja s'han carregat es queden.
- `prefers-reduced-motion`: cap vol, la càmera salta; la bruixola no s'anima en tornar al nord.
- Pantalla de mòbil (390 px): el cercador no tapa la marca ni la bruixola, i la llista de resultats no passa del 60 % de l'alçada.
- Desenvolupament sense dades: si la carpeta de dades no té els arxius de noms, `pnpm dev` funciona i el mapa no té etiquetes, sense errors de consola.

## Requirements _(mandatory)_

### Functional Requirements

Definicions. **Zoom**: la zoom del mapa de MapLibre amb tessel·les de 512 px, com a la spec 001. **Franja**: un interval de zooms on es mostren unes classes d'etiqueta (FR-004). **Regió**: Pirineus i Alps, les mateixes caixes que la spec 001.

#### Noms al mapa

- **FR-001**: El mapa MUST mostrar etiquetes de dades obertes d'OpenStreetMap per a: cims (amb nom, i la cota en metres quan hi és), colls i ports, serralades, valls, glaceres, pobles i ciutats, llogarets, alps i paratges amb nom, refugis guardats i no guardats, estacions d'esquí, remuntadors, pistes d'esquí, carreteres i pistes forestals.
- **FR-002**: L'etiqueta d'un cim MUST tenir un triangle petit al cim, el nom i, a sota, la cota en Atkinson Hyperlegible Mono amb la unitat ("3143 m"). El text MUST quedar dret de cara a la pantalla a qualsevol inclinació i rumb.
- **FR-003**: Les etiquetes MUST seguir `DESIGN.md`: Atkinson Hyperlegible Next per als noms i Mono per a les xifres, mida mínima 13 px, sentence case (es respecta l'escriptura d'OSM; mai majúscules forçades ni lletres espaiades), text clar dels tokens `grafit` amb halo fosc dels tokens perquè es llegeixi sobre neu i sobre roca. Els noms de glacera van en cursiva. Cap color càlid (els reserven el pendent i les allaus) i cap color fora de `packages/design-tokens`.
- **FR-004**: Les etiquetes MUST aparèixer per franges de zoom, com a Google Maps, mai totes alhora. Franges provisionals, que es mesuren i s'ajusten amb l'Alex a l'app:

  | Franja | Què es mostra |
  | --- | --- |
  | z5 a z8 | Països, regions i ciutats grans. Cap cim. |
  | z9 a z10 | El de sobre, més serralades i els cims més alts o prominents de la vista. |
  | z11 a z12 | El de sobre, més la majoria de cims amb nom i cota, pobles, glaceres, valls, refugis i estacions d'esquí. |
  | z13 i més | El de sobre, més cims menors, colls i ports, alps i paratges, llogarets, remuntadors, pistes d'esquí i pistes forestals. |

- **FR-005**: Dins cada franja, quan no hi caben totes les etiquetes, MUST guanyar per aquest ordre: classe (poble i cim abans que paratge), prominència quan OSM la té, cota. Les etiquetes no es poden solapar entre elles ni amb els controls de la interfície.
- **FR-006**: El nombre d'etiquetes visibles per pantalla MUST quedar per sota d'un màxim per franja (SC-003), amb llindars que l'Alex fixa a l'app.
- **FR-007**: Les línies de carreteres, pistes forestals, remuntadors i pistes d'esquí MUST ser primes i neutres (tokens `grafit`), per sota de les etiquetes i sense tapar el pendent. Les pistes d'esquí MUST NOT dur els colors de dificultat habituals (verd, blau, vermell, negre), perquè el vermell és un color de dada de pendent.
- **FR-008**: Cap text d'aquesta feature MUST dir o suggerir que un lloc, un refugi, una pista o un itinerari sigui segur o recomanat ("safe", "safe route", "recommended", "easy way") (constitució I). Els remuntadors i les pistes no diuen si estan oberts: OSM no ho sap.
- **FR-009**: Les dades de noms MUST venir d'arxius PMTiles per regió, amb el mateix model que el pendent: una carpeta de dades fora del repositori al portàtil de l'Alex en local (servida per `pnpm dev` amb peticions de rang), un arxiu de prova petit comès per a CI i e2e, i Cloudflare R2 en desplegar (com T034).
- **FR-010**: L'atribució del mapa MUST citar "© OpenStreetMap contributors" amb l'enllaç a https://www.openstreetmap.org/copyright, i el mapa base de Protomaps si se'n fa servir (ODbL, obra produïda).
- **FR-011**: Si l'arxiu de noms d'una regió no hi és o falla, el mapa MUST seguir funcionant sense etiquetes allà i sense errors de consola.

#### Bruixola

- **FR-012**: El mapa MUST tenir una bruixola rodona d'un màxim de 48 px, a la superfície de vidre de `DESIGN.md`, amb la N marcada i les lletres E, S i W més petites. Gira amb el rumb del mapa i es veu sempre, també a rumb 0°.
- **FR-013**: Un clic, Enter o Espai sobre la bruixola MUST tornar el rumb a 0° sense canviar la inclinació. Té nom accessible ("Reset bearing to north"), focus visible i zona tàctil de 48 px.
- **FR-014**: La bruixola MUST substituir la icona de la `NavigationControl` actual, no afegir-ne una segona.

#### Cercador

- **FR-015**: Hi MUST haver un cercador a dalt de la pantalla, amb suggeriments mentre s'escriu, de cims, estacions d'esquí, pobles i ciutats, refugis, colls i ports, glaceres i valls de tot Europa. Els resultats MUST estar restringits a Europa i afavorir els que són a prop de la vista actual.
- **FR-016**: Triar un resultat MUST portar la càmera al lloc en 3D, amb una zoom i una inclinació per tipus (cim z13 i 60°; estació d'esquí, encaixar-ne la caixa fins a z14 i 55°; poble z13 i 50°; ciutat z12 i 45°; refugi z14 i 55°; coll z13,5 i 55°; la resta, encaixar la caixa o z12), en 2,4 s, o un salt sense animació amb `prefers-reduced-motion`. El rumb es manté. Una marca d'accent (token `accent`, mai càlid) assenyala el punt fins a la cerca següent o Escape.
- **FR-017**: El cercador MUST seguir el patró combobox de WAI-ARIA 1.2: "/" hi posa el focus, fletxes per moure's, Enter per triar, Escape per tancar la llista i després per buidar el camp; el lector de pantalla anuncia el nombre de resultats. Text de la interfície en anglès: placeholder "Search peaks, resorts, places", "No places found", "Search is unavailable right now".
- **FR-018**: El cercador MUST enviar consultes al servei extern només quan l'usuari escriu (2 caràcters o més, després de 250 ms sense teclejar), cancel·lar les consultes velles, no enviar cookies ni cap identificador, i enviar com a molt la posició del centre de la vista arrodonida a 0,1°. És una crida nova a un tercer: aquest requisit en dona el motiu (constitució VI).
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
- **SC-003** (densitat): en una pantalla d'escriptori de 1440 x 900, el nombre d'etiquetes visibles no passa de 20 a z5 a z8, 35 a z9 a z10, 60 a z11 a z12 i 80 a z13 o més; en una de mòbil de 390 x 844, la meitat. Cap etiqueta se solapa amb una altra ni amb els controls. Els llindars són provisionals i l'Alex els fixa a l'app.
- **SC-004** (cims a zoom regional): a z10 sobre el Pirineu central es veuen "Aneto" amb la seva cota i "Pica d'Estats" amb la seva cota; a z10 sobre el Monte Rosa es veu "Dufourspitze" amb "4634 m"; a la vista Pirineus (z11,6, inclinació 62°) es veuen 10 cims o més amb nom i cota en metres. Cap cim a z8 o menys.
- **SC-005** (fil principal, constitució V): amb noms i pendent actius, en una òrbita automàtica de 10 s (90° de rumb, z11,6, inclinació 62°, vista Pirineus), el temps de fotograma p95 és de 20 ms o menys a l'escriptori i de 40 ms o menys al mòbil emulat (CPU 4x), sense cap tasca llarga de més de 50 ms després dels 2 primers segons. Es mesura amb noms i sense noms, i la diferència es desa.
- **SC-006** (cerca, temps): el p75 entre deixar d'escriure i veure els suggeriments és de 600 ms o menys amb xarxa 4G emulada. Cap consulta abans que l'usuari escrigui i cap consulta per a menys de 2 caràcters.
- **SC-007** (llegibilitat en 3D): a inclinacions de 0°, 45° i 70°, el text de les etiquetes queda horitzontal a la pantalla; la relació de contrast entre el text i el seu halo és de 4,5:1 o més; les etiquetes d'objectes tapats per una carena no es dibuixen sobre la carena que els tapa (es comprova en 3 vistes fixes amb baseline visual).
- **SC-008** (bruixola): a qualsevol rumb, la rotació de la bruixola és la del mapa amb un error de 1° o menys; el clic o Enter torna el rumb a 0° en 1 s o menys i la inclinació no canvia; zona tàctil de 48 px; contrast de 3:1 o més del dibuix sobre la superfície de vidre.
- **SC-009** (accessibilitat): la cerca sencera es pot fer només amb el teclat, i una revisió amb axe del cercador obert no troba cap error.
- **SC-010** (pes): el JS de l'app es manté per sota del pressupost (420 KB gzip) i aquesta feature hi afegeix 15 KB gzip o menys, sense dependències noves al client. Una pantalla de mòbil a z12 baixa 1 MB o menys de tessel·les de noms.
- **SC-011** (cost i dades, constitució VI): les mides dels arxius de noms de cada regió i el cost mensual es desen a `plan.md` després de la primera construcció; el cost afegit és de 0 EUR mentre les dades càpiguen al nivell gratuït de R2 (10 GB amb el pendent) i el cercador faci servir el servei públic.
- **SC-012** (colors i textos): un test unitari falla si algun color de les capes d'etiquetes o de línies d'aquesta feature és un token `risc` o no és un token; `pnpm lint` passa sobre tota la còpia nova.

## Assumptions

- OpenStreetMap té els cims dels Pirineus i els Alps amb nom i la majoria amb `ele`; la prominència (`prominence`) hi és en pocs cims, de manera que l'ordre es basa sobretot en la cota.
- Les dades de noms es construeixen fora de línia al portàtil de l'Alex, com el pendent; la freqüència d'actualització (proposta: una vegada per temporada) no cal que sigui diària.
- El servei públic de Photon (komoot) es pot fer servir amb un ús raonable i sense clau; no té cap garantia de disponibilitat (vegeu `plan.md`).
- La primera versió és en anglès per a la interfície i amb els noms locals d'OSM al mapa.
- Les vistes fixes actuals (Europe, Pirineus, Chamonix) es queden; el cercador no les substitueix.
- El disseny del cercador i de la bruixola es fa abans amb `/ubac-mockups` (1440 i 390) i l'Alex el valida.

## Fora d'abast

- Itineraris de pujada o de baixada, i itineraris d'esquí de muntanya d'OSM (`piste:type=skitour`): no es dibuixen en aquesta feature (pregunta oberta, constitució I).
- Estat dels remuntadors o de les pistes (obert o tancat), horaris i preus.
- Cerca sense connexió i índex de cerca propi (opció futura a `plan.md`).
- Etiquetes en diversos idiomes de la interfície (i18n ve després).
- Imatge de satèl·lit o ortofoto.

## Preguntes obertes

Per a l'Alex. Cada una té una proposta; si hi estàs d'acord, n'hi ha prou amb un sí.

1. **Llindars de densitat i zooms de les franges** (FR-004, SC-003): els números són provisionals. Proposta: construir-ho amb aquests valors i ajustar-los junts a l'app en una sessió de 30 minuts, mirant Pirineus i Alps a 1440 i a 390.
2. **D'on surten els noms** (`plan.md`, Recerca 1 a 3): el mapa base estàndard de Protomaps només té els cims a partir de z13 (alguns de famosos a z11), els refugis a z15, només els telefèrics (cap telecadira ni teleesquí) i cap pista d'esquí, coll, vall ni glacera amb nom. Proposta: opció A, una capa pròpia de muntanya construïda amb Planetiler (petita, amb les nostres franges) sobre un extracte del mapa base de Protomaps per a carreteres, pobles i aigua. Alternativa: només la capa pròpia, sense mapa base (menys dades, però cal fer-se les carreteres).
3. **Cercador, ara i després**: proposta, el servei públic de Photon ara (gratuït, sense clau, les consultes i la posició arrodonida de la vista van a komoot, a Alemanya). Després, una de dues: un índex de cerca propi i estàtic per a Pirineus i Alps, construït amb la capa de noms (0 EUR, sense tercers, funcionaria sense connexió al mòbil, però només cobreix les regions), o Photon propi en un servidor (cobreix Europa, però costaria una bona part dels 50 EUR al mes). Quina prefereixes per al llarg termini?
4. **Pistes d'esquí**: proposta, dibuixar-les primes i neutres, sense colors de dificultat, i el nom de la pista a z14 o més. Les vols veure? I els itineraris d'esquí de muntanya d'OSM, els deixem fora com proposa la spec?
5. **Format de la cota**: proposta "3143 m" (sense separador de milers, com els mapes de muntanya i com ho has escrit tu). L'alternativa en anglès seria "3,143 m".
6. **Bruixola**: proposta, a dalt a la dreta on hi ha ara el control, sempre visible, i el clic torna només el nord (manté la inclinació en 3D). La referència la té a dalt al centre: la vols allà?
7. **Noms amb dues llengües** ("Pica d'Estats / Pique d'Estats"): proposta, mostrar-los tal com són a OSM. Alternativa: només el primer.
8. **Interruptor de noms**: proposta, sempre actius i sense interruptor en aquesta feature (més simple). Vols poder-los amagar, per exemple per fer captures?
