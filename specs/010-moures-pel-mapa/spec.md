# Feature Specification: Moure's pel mapa (reobrir on eres, 2D/3D i on soc)

**Feature Branch**: `155-find-your-way`
**Created**: 2026-12-24
**Status**: L'Alex va aprovar fer les tres peces la nit del 2026-12-24. Els detalls són decisions de Claude i s'han de confirmar a «Decisions per confirmar».
**Input**: Targeta #155

## Context

El mapa sempre s'obre a Europa, s'inclina només amb gestos que molta gent no coneix i no diu on ets. Aquesta feature resol les tres coses amb la versió més simple. Compartir la vista ja és a la spec 003 (#218).

## Fora d'aquesta feature

El punt marcat a l'enllaç, el color de la classe a la targeta del punt i copiar-ne les coordenades. També seguir la posició mentre et mous i la brúixola del mòbil. Queden a #155.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Continuar on ho vaig deixar (Priority: P1)

Una esquiadora mira una vall, tanca la pàgina i l'endemà la torna a obrir a la mateixa vall.

**Independent Test**: moure el mapa, obrir l'adreça sense hash i comparar la càmera.

**Acceptance Scenarios**:

1. **Given** una visita anterior, **When** obro l'adreça sense hash, **Then** el mapa s'obre amb la mateixa càmera, sense vol des d'Europa.
2. **Given** un enllaç amb hash, **Then** l'enllaç guanya.
3. **Given** res de desat, dades que no es poden llegir o el magatzem bloquejat, **Then** s'obre Europa, sense errors.

### User Story 2 - Passar de 2D a 3D amb un toc (Priority: P1)

**Independent Test**: prémer el botó i llegir la inclinació.

**Acceptance Scenarios**:

1. **Given** el mapa pla, **When** premo «3D», **Then** s'inclina sense canviar de lloc, zoom ni orientació. Tornar-lo a prémer el deixa pla.
2. **Given** que l'inclino amb els dits, **Then** el botó diu l'estat real.
3. **Given** que demano menys moviment al sistema, **Then** canvia sense animació.

### User Story 3 - Veure on soc (Priority: P1)

**Independent Test**: posició simulada al navegador, amb permís, sense permís i sense resposta.

**Acceptance Scenarios**:

1. **Given** que no he premut el botó, **Then** la pàgina no demana cap permís ni llegeix la posició.
2. **When** el premo i dono permís, **Then** surt un punt on soc, amb un cercle de la precisió, i el mapa hi va.
3. **Given** permís denegat, cap senyal o massa espera, **Then** un missatge curt ho diu i el mapa no es mou.
4. **Given** que el punt ha quedat fora de la pantalla, **When** el torno a prémer, **Then** es llegeix una posició nova.
5. **Given** que el punt és a la vista, **When** el torno a prémer, **Then** el punt desapareix.

### Edge Cases

- **La posició a l'enllaç**: el hash diu el centre del mapa. Si el mapa se centrés just on soc, copiar l'enllaç diria on soc.
- **Posició vella**: el punt és d'un moment concret. Si em moc, no em segueix.
- **Precisió dolenta**: amb un cercle de quilòmetres, el mapa no s'acosta com si sabés on soc.
- **Fora de la zona amb dades**: el punt surt igual.

## Requirements _(mandatory)_

- **FR-001**: La càmera MUST desar-se al dispositiu quan el mapa es para, i només s'usa si l'adreça no en porta cap. MUST passar els mateixos límits que un enllaç.
- **FR-002**: El botó 2D/3D MUST tenir un nom fix i dir l'estat amb `aria-pressed`. MUST NOT moure cap altre botó.
- **FR-003**: La posició MUST demanar-se només en prémer el botó. MUST NOT desar-se, escriure's a l'adreça, sortir en cap enllaç o GPX ni enviar-se enlloc.
- **FR-004**: En anar a la posició, el centre del mapa MUST arrodonir-se a 0,01° (cap a 1 km), de manera que l'adreça i la càmera desada no diguin el punt exacte. El punt pintat sí que és exacte i MUST quedar a la vista.
- **FR-005**: El punt MUST portar el cercle de la precisió i MUST NOT fer servir cap color càlid.
- **FR-006**: El text MUST NOT dir ni suggerir que un lloc és segur, ni que la posició serveix per orientar-se en una emergència (constitució I).
- **FR-007**: Els botons MUST tenir 48 px, icona del joc comú i nom per al lector de pantalla.

**Límits**:

- L'arrodoniment de FR-004 només val per al moviment del botó. Si després t'acostes al punt, l'adreça, l'enllaç copiat i la càmera desada diuen aquell centre amb detall de metres: l'enllaç comparteix aquell lloc, com amb qualsevol altre.
- «No s'envia enlloc» val per a Ubac. El navegador o el sistema poden consultar el seu propi servei d'ubicació per trobar la posició.
- El mapa demana les tessel·les de la zona que es mira als servidors de dades, com amb qualsevol moviment. El relleu es demana fins a z15, on una tessel·la fa uns 900 m de costat en aquestes latituds: aquests servidors poden deduir una zona d'aquesta mida, no el punt.

## Success Criteria _(mandatory)_

- **SC-001**: Reobrir, inclinar i trobar-se costen un toc o cap.
- **SC-002**: Una prova comprova que, després de prémer «on soc», ni l'adreça ni el magatzem contenen la posició exacta, i que cap petició la porta.

## Decisions per confirmar

1. Els dos botons van al costat de la brúixola.
2. «On soc» fa una lectura per toc i no segueix la persona.
3. El 3D del botó són 60°.
4. Prémer «on soc» amb el punt a la vista el treu (`aria-pressed` diu si n'hi ha). Amb el punt fora de la vista, llegeix de nou.
5. El zoom és 12, o menys si el cercle no hi cap en 240 px. No depèn de la posició exacta.
6. Els botons van on va la brúixola: a la seva dreta; en columna a sota entre 721 i 1023 px d'ample, apartats d'un panell de la dreta; amb la pantalla baixa i ampla, en fila a sota fins a la brúixola; en un telèfon de costat (480 a 720 px), a la barra superior, al costat de la cerca, perquè les llegendes arriben a la filera de la brúixola.
7. El cercle de precisió és només una línia, sense farciment, per no canviar com es llegeixen els colors del pendent.
8. La ubicació d'una línia oberta tampoc es desa com a càmera: mentre l'adreça no la diu, no es desa res. Inclinar o girar (botó «3D», brúixola) no compta com a moviment; un desplaçament o un zoom sí, i llavors l'adreça i la càmera desada diuen la vista.
9. Si una llegenda o un panell obert tapen el lloc on cauria el punt, la càmera apunta al costat, tan poc com cal. El centre de l'adreça es desplaça segons la pantalla i el lloc arrodonit, mai segons la posició exacta.
10. La càmera només es desa quan el mapa és en un lloc diferent d'on s'ha obert.
11. En 3D una carena pot quedar davant del punt: llavors surt un anell buit al seu lloc, que desapareix quan el punt torna a ser a la vista.
12. «3D» premut durant un vol espera que el mapa pari i llavors inclina. Un segon toc mentre espera ho desfà.
