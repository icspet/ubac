# Feature Specification: Moure's pel mapa (reobrir on eres, 2D/3D, on soc i la targeta del punt)

**Feature Branch**: `155-find-your-way`
**Created**: 2026-12-24
**Status**: L'Alex va aprovar fer les tres peces la nit del 2026-12-24. Els detalls són decisions de Claude i s'han de confirmar a «Decisions per confirmar».
**Input**: Targeta #155

## Context

El mapa sempre s'obre a Europa, s'inclina només amb gestos que molta gent no coneix i no diu on ets. Aquesta feature resol les tres coses amb la versió més simple. Compartir la vista ja és a la spec 003 (#218).

A més, el punt que has tocat es perd en tancar la pàgina, no es pot enviar a ningú i no en pots copiar les coordenades. La quarta història ho resol.

## Fora d'aquesta feature

Seguir la posició mentre et mous i la brúixola del mòbil. També desar punts o fer-ne una llista.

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
5. **Given** que el mapa és on l'ha portat el botó, **When** el torno a prémer, **Then** el punt desapareix.
6. **Given** que he arrossegat el mapa, **Then** el botó torna a la forma buida encara que el punt es vegi. **When** el premo, **Then** es llegeix una posició nova i el mapa hi torna.

### User Story 4 - Ensenyar un punt a algú (Priority: P2)

Un esquiador toca una pala, copia l'enllaç o les coordenades i les envia al company de sortida.

**Independent Test**: tocar un punt, obrir l'adreça en una pàgina nova i comparar la targeta; prémer el botó de copiar i llegir el porta-retalls.

**Acceptance Scenarios**:

1. **Given** un punt fixat, **Then** l'adreça porta `point=lat,lng` amb 5 decimals. En tancar la targeta desapareix. Una previsualització amb el ratolí no l'escriu.
2. **Given** una adreça amb un punt vàlid, **When** l'obro, **Then** la targeta surt fixada, sense agafar el focus.
3. **Given** un punt que falta, mal escrit o fora de rang, **Then** no surt res ni hi ha cap error.
4. **Given** la vista «Avalanche» o una línia que s'està dibuixant, **Then** no hi ha targeta i l'adreça no porta cap punt.
5. **Given** un punt fixat a la vista «Filter», **When** premo «Copy link», **Then** l'enllaç porta el punt.
6. **Given** un punt fixat amb 30° o més, **Then** al costat de la xifra del pendent hi ha una mostra del color de la seva classe. Per sota de 30° no hi ha mostra, ni marca ni text.
7. **Given** un punt fixat, amb dades o sense, **Then** la targeta diu les coordenades («42.63140, 0.65630») i un botó copia aquest text. Ho confirma a la vista i al lector de pantalla sense moure res. Si el porta-retalls es nega, el text surt en un quadre per copiar-lo a mà.

### Edge Cases

- **La posició a l'enllaç**: el hash diu el centre del mapa. Si el mapa se centrés just on soc, copiar l'enllaç diria on soc.
- **Posició vella**: el punt és d'un moment concret. Si em moc, no em segueix.
- **Precisió dolenta**: amb un cercle de quilòmetres, el mapa no s'acosta com si sabés on soc.
- **Fora de la zona amb dades**: el punt surt igual.
- **Enllaç amb punt i sense hash**: el mapa s'obre pla, a zoom 12, sobre el punt. Si una llegenda el taparia o la targeta no hi cabria a sobre, la càmera apunta al costat, tan poc com cal.
- **Enllaç amb punt i hash**: el hash mana. Si el punt queda fora de la pantalla, la targeta surt en moure el mapa cap a ell.
- **Punt d'un enllaç i relleu**: el punt és exacte i no es mou quan carrega el relleu. Un punt tocat sí que es torna a resoldre, i l'adreça el segueix.

## Requirements _(mandatory)_

- **FR-001**: La càmera MUST desar-se al dispositiu quan el mapa es para, i només s'usa si l'adreça no en porta cap. MUST passar els mateixos límits que un enllaç.
- **FR-002**: El botó 2D/3D MUST tenir un nom fix i dir l'estat amb `aria-pressed`. MUST NOT moure cap altre botó.
- **FR-003**: La posició MUST demanar-se només en prémer el botó. MUST NOT desar-se, escriure's a l'adreça, sortir en cap enllaç o GPX ni enviar-se enlloc.
- **FR-004**: En anar a la posició, el centre del mapa MUST arrodonir-se a 0,01° (cap a 1 km), de manera que l'adreça i la càmera desada no diguin el punt exacte. El punt pintat sí que és exacte i MUST quedar a la vista.
- **FR-005**: El punt MUST portar el cercle de la precisió i MUST NOT fer servir cap color càlid.
- **FR-006**: El text MUST NOT dir ni suggerir que un lloc és segur, ni que la posició serveix per orientar-se en una emergència (constitució I).
- **FR-007**: Els botons MUST tenir 48 px, icona del joc comú i nom per al lector de pantalla.

- **FR-008**: L'adreça MUST portar `point=lat,lng` (5 decimals, WGS84) només mentre hi ha un punt fixat a la pantalla. El format té una sola casa, `packages/map-engine/src/views/address.ts`, i només `useAddress` escriu la consulta. Un punt MUST NOT desar-se al dispositiu. El punt s'arrodoneix en fixar-lo, de manera que la targeta, les coordenades i l'enllaç llegeixen el mateix lloc. El lector del terreny arrodoneix igual, i per això la previsualització amb el ratolí i el gràfic d'una línia hi coincideixen. Mentre el hash està retingut (una línia oberta, fins que mous el mapa), el punt MUST NOT ser a l'adreça ni a «Copy link».
- **FR-009**: La mostra de color MUST sortir de `slopeClass` i dels tokens `--ubac-risc-*`, la mateixa classe que diu la xifra. MUST NOT haver-hi mostra, verd, marca ni text per sota de 30° (constitució I). La xifra és la informació: el color no és mai l'únic senyal.
- **FR-010**: El botó de copiar MUST tenir 48 px i MUST copiar exactament el text que es veu.

**Límits**:

- Un punt fixat a prop d'on ets, o sobre una línia oberta un cop has mogut el mapa, va a l'adreça perquè l'has tocat: l'adreça, l'historial del navegador i l'enllaç copiat en diran el lloc amb detall de metres. FR-003 parla de la posició llegida del dispositiu, que continua sense escriure's enlloc.
- La consulta, a diferència del hash, arriba al servidor de la pàgina en obrir-la o recarregar-la: aquest servidor pot veure el punt. La pàgina demana `referrer` «origin», així que les altres peticions només porten l'origen.
- La targeta passa per davant de la brúixola i dels botons «3D» i «on soc», que tornen en tancar-la. Queda per sota de la fila de dalt, les llegendes i els panells: un punt tocat a la seva vora pot quedar mig tapat, com abans, i ara la targeta és més alta.
- En obrir un enllaç en un telèfon petit o de costat, els crèdits del mapa poden tapar part de la targeta fins que es pleguen sols (5 s) o es toca el mapa.
- Per sota de 390 px d'ample, les xifres de la targeta passen a dues línies.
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
13. El punt a l'enllaç és `point=lat,lng` amb 5 decimals (cap a 1 m). S'accepta fins a 85,05° de latitud, el límit del mapa.
14. Un enllaç amb punt i sense hash s'obre pla, a zoom 12.
15. La mostra de color és la de la llegenda del pendent, al costat de la xifra. Per sota de 30° no hi ha res.
16. Les coordenades són en graus decimals, latitud i longitud, i només surten en un punt fixat. El botó diu «Copy» i després «Copied».
17. El punt d'un enllaç no agafa el focus; el lector de pantalla sí que sent les xifres quan arriben.
18. Desplaçar el mapa no treu el punt: l'adreça el porta mentre la targeta no es tanca, encara que quedi fora de la pantalla.
19. El pressupost de JS puja de 420 a 450 KB gzip. Això ho ha decidit l'Alex; la resta d'aquesta llista no.
20. Amb una línia GPX acabada d'obrir, el punt no va a l'adreça ni a «Copy link» fins que mous el mapa: l'enllaç obriria en un altre lloc i diria un punt de la línia. La targeta i les coordenades funcionen igual.
21. El botó «on soc» diu si el mapa és on ets, no si hi ha el punt. Acostar-se o girar no compta com a marxar-ne mentre el punt es veu. L'Alex ho va demanar el 2026-12-26.
22. L'escala del mapa va a baix a la dreta, amb la «i» dels crèdits, i creix amb cada pas del zoom. Mesura el terreny al mig de la pantalla.
