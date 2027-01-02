# Feature Specification: Panell del mòbil

**Feature Branch**: una per targeta
**Created**: 2026-12-31
**Status**: Aprovada. L'Alex va aprovar el prototip i les icones el 2026-12-31.
**Input**: prova de l'Alex a l'iPhone 13 i [prototip](https://claude.ai/artifact/3v7QttrReHoiimymKwyh4x) (privat)

## Context

Al mòbil, els textos i la llegenda de cada vista tapen el mapa. El tauler del filtre es tanca quan s'arrossega avall i no es veu com tornar-lo a obrir. El panell d'una línia és una tercera peça, amb un comportament propi.

La referència és Flighty: un sol panell a baix, amb tres alçades, que es mou amb el dit i no marxa mai del tot.

## Decisions de l'Alex (2026-12-31)

- Un sol panell per a totes les vistes, el filtre i la línia, amb tres alçades: baixa, mitjana i completa.
- L'escala va just a l'esquerra de la «i» del mapa, a baix a la dreta. Totes dues són fixes: el panell les tapa quan puja.
- El selector Europe, Pyrenees, Chamonix marxa, al mòbil i a l'ordinador. Hi haurà llocs desats per l'usuari.
- A l'ordinador, el buscador va a baix, on ara hi ha el selector. La disposició és la A del [prototip d'ordinador](https://claude.ai/artifact/E929fb6vuhXiZdxCPnv5tS) (privat).
- A baix, tres pestanyes (vista, línia, llocs) i un botó rodó per buscar. La línia i la vista no comparteixen capçalera.
- Cap barra de desplaçament visible a l'alçada completa.
- El botó del logo marxa, al mòbil i a l'ordinador.
- La línia conserva totes les accions i icones: vista des de dalt, vídeo i imatges, exportar GPX, copiar l'enllaç, treure, gràfics i retallar.
- Icones de les vistes: el joc C, de formes plenes.
- El mapa arriba darrere la barra d'estat de l'iPhone.

## Fora d'aquesta entrega

- El panell de tres alçades a l'ordinador i a la tauleta.
- Desar llocs en un compte o compartir-los entre dispositius.
- Les targetes d'un punt i d'una regió, que conserven la seva forma.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Icones i capçalera (Priority: P1)

**Independent Test**: obrir la llista de vistes a 390 i a 1440 px.

1. **Given** qualsevol mida de pantalla, **Then** no hi ha cap botó amb el logo i la resta de la fila comença al marge.
2. **Given** la llista de vistes, **Then** cada vista té la seva icona plena, i la que està posada es distingeix pel fons i el color del text.
3. **Given** un lector de pantalla, **Then** la vista posada s'anuncia com ara (`aria-pressed`).

### User Story 2 - El panell de cada vista (Priority: P1)

**Independent Test**: a 390 x 844, passar per totes les vistes i arrossegar el panell amunt i avall.

1. **Given** una vista, **When** s'arrossega el panell, **Then** segueix el dit i s'atura a l'alçada més propera segons on és i la velocitat.
2. **Given** l'alçada baixa, **When** s'arrossega avall, **Then** cedeix una mica i torna. No es pot treure de la pantalla.
3. **Given** una vista amb dades de pendent o d'allaus, **Then** els colors, la data i l'avís es llegeixen també a l'alçada baixa.
4. **Given** l'alçada completa, **Then** el contingut es desplaça sense barra visible, i arrossegar avall des de dalt de tot baixa el panell.
5. **Given** el panell que puja, **Then** l'escala i la «i» no es mouen i queden tapades.
6. **Given** el teclat o un lector de pantalla, **Then** l'alçada es pot canviar amb un botó que té nom.

### User Story 3 - El filtre al panell (Priority: P2)

1. **Given** el filtre, **When** es baixa el panell, **Then** el filtre continua aplicat i el resum es llegeix a l'alçada baixa.
2. **Given** el filtre a l'alçada mitjana, **Then** els controls es poden fer servir i el mapa es veu a sobre. En una pantalla on els controls i els avisos no hi caben, el panell s'obre complet.
3. **Given** la vista Filter, **When** es tria a la llista, **Then** el panell s'obre a l'alçada mitjana, també si ja era la vista posada i el panell era baix.
4. **Given** qualsevol vista a qualsevol alçada, **Then** el seu nom es llegeix (l'Alex, 2027-01-01, després de provar-ho a l'iPhone).
5. **Given** el panell pujat, **When** el mapa vola cap a un lloc, **Then** el panell baixa i no el tapa.

### User Story 4 - La línia al panell (Priority: P2)

1. **Given** una línia dibuixada o un GPX obert, **Then** té la seva pestanya, amb el nom, les xifres i les icones a totes les alçades, i els gràfics, el retall i l'enllaç més amunt. Mentre es dibuixa, les eines també són a l'alçada baixa.
2. **Given** la pestanya de la vista, **Then** la línia continua al mapa. Triar una vista porta a la seva pestanya, menys mentre es dibuixa. Sense línia no hi ha pestanyes fins que arribin els llocs desats (història 5).
3. **Given** un avís de la línia, **Then** es llegeix a l'alçada baixa, també a la pestanya de la vista i a la targeta d'una regió o d'una estació.
4. **Given** la pestanya de la línia o la de llocs amb els colors de pendent, neu o allaus al mapa, **Then** l'avís i la data de la vista es continuen llegint (constitució I). A la de llocs només això: ni la glacera, ni la llegenda del gris, ni el resum del filtre, i res d'una vista sense colors (l'Alex, 2027-01-02).

### User Story 5 - Buscar i llocs desats (Priority: P2)

1. **Given** el botó de buscar, **Then** el panell puja a l'alçada completa amb el camp a dalt i el teclat obert.
2. **Given** un resultat o la vista actual, **When** es desa, **Then** surt a la pestanya de llocs i continua allà després de tancar el navegador.
3. **Given** un lloc desat, **When** es tria, **Then** el mapa hi va i el panell baixa. **When** es treu, **Then** es pot desfer.
4. **Given** cap lloc desat, **Then** la pestanya diu com desar-ne un.

### User Story 6 - L'ordinador (Priority: P2)

**Independent Test**: a 1440 x 900 i a 1024 x 768, passar per les vistes, una línia, el buscador i els llocs.

1. **Given** l'ordinador, **Then** a baix al mig hi ha una barra amb les pestanyes de vista, línia i llocs i el botó rodó de buscar, i el selector de zones no hi és.
2. **Given** una pestanya, **Then** el seu contingut surt en un panell a l'esquerra, que té el selector de vista com a primera fila (l'Alex, 2027-01-02). Els colors, la data i l'avís de la vista s'hi llegeixen sempre, i un botó obre la resta.
3. **Given** el botó de buscar, **When** es clica o es prem «/», **Then** la barra s'amplia fins al camp, i els resultats s'obren cap amunt. Buit i sense focus, torna a ser un botó.
4. **Given** qualsevol estat, **Then** la brúixola és a dalt al mig, el 3D i la ubicació a dalt a la dreta, i dibuixar i obrir un GPX a la pestanya de la línia.
5. **Given** la vora dreta del panell, **When** s'arrossega o es mou amb les fletxes, **Then** el panell s'eixampla fins a 640 px sense arribar a la brúixola, i l'amplada es recorda al dispositiu.
6. **Given** la roda del ratolí sobre qualsevol part del panell, **Then** el contingut es desplaça.

### Edge Cases

- **Mòbil de costat i pantalles baixes**: en un mòbil dret on no caben tres alçades hi ha la baixa i la completa. De costat (500 px d'alt o menys) es manté la llegenda d'abans.
- **Emmagatzematge ple o bloquejat**: el lloc no es desa i es diu. El mapa continua.
- **Un punt marcat amb el panell a l'alçada baixa**: la targeta del punt queda per sobre del panell i no tapa l'avís.
- **Moviment reduït**: el panell canvia d'alçada sense animació, però segueix el dit.

## Requirements _(mandatory)_

- **FR-001**: Un sol component MUST dur l'arrossegament, les alçades i l'animació de tots els continguts.
- **FR-002**: Els colors, la data, la font i l'avís d'una vista de pendent, neu o allaus MUST ser visibles o a un sol toc a qualsevol alçada; l'avís MUST ser sempre visible fins que el panell es canvia de pestanya (constitució I).
- **FR-003**: Els canvis de vista i d'alçada MUST NOT moure la càmera. L'escala i la «i» queden fixes sobre l'alçada baixa, i només pugen quan aquesta creix perquè hi càpiga un avís.
- **FR-004**: Cada zona tàctil MUST fer almenys 48 px.
- **FR-005**: Arrossegar MUST NOT fer cap lectura de dades ni tornar a dibuixar el mapa (constitució V).
- **FR-006**: Els llocs desats MUST quedar només al dispositiu, sense cap petició de xarxa (constitució VI).
- **FR-007**: El JS MUST quedar dins dels límits: 580 KB en obrir (eren 570 fins al 2027-01-01, quan l'Alex va acceptar apujar-los per acabar el panell) i 100 KB després.
- **FR-008**: Cap funció que hi ha avui MUST NOT perdre's.
- **FR-009**: Cap text MUST NOT dir ni suggerir que un lloc és segur (constitució I).

## Success Criteria _(mandatory)_

- **SC-001**: A 390 x 844, amb el panell baix, el panell i les pestanyes tapen com a màxim el 30 % de la pantalla en qualsevol vista sense línia. Amb una línia els avisos de tots dos passen davant, i poden arribar al 40 %.
- **SC-002**: A l'iPhone 13 i a l'OPPO de l'Alex, el panell segueix el dit sense salts.
- **SC-003**: Tornar a l'alçada mitjana des de la baixa demana un sol gest.
