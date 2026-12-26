# Feature Specification: Perill oficial al punt

**Created**: 2026-12-24
**Status**: Aprovat per l'Alex el 2026-12-24, amb el canvi de norma. Els marges de «Decisions per confirmar» són una proposta.
**Input**: Petició de l'Alex: «perill al punt si que ho vull», sense el text complet del butlletí. Targeta #281

## Context

La fitxa d'una zona diu el perill per altitud i els problemes amb les orientacions. Qui mira una pala ha de buscar pel seu compte quina fila li toca. La targeta del punt ja en sap l'alçada i l'orientació: pot triar la fila i ensenyar-la.

## Canvi de norma aprovat

La spec 007 deia, a la FR-001, que els graus i els problemes no s'interpreten ni es barregen amb el pendent. I a la FR-007, que amb una altra vista activa no es demana cap butlletí. L'Alex va aprovar el 2026-12-24 aquest canvi:

> **FR-001**: Els graus, els problemes i les orientacions MUST ser els que publica el servei. L'app MAY triar quines files publicades corresponen a l'alçada i l'orientació d'un punt (spec 014), i MUST NOT calcular cap grau propi ni fer servir els graus de pendent per pujar-lo o baixar-lo.
>
> **FR-007**: (s'hi afegeix) Un punt fixat MAY demanar el butlletí de la seva zona en qualsevol vista.

## Fora d'aquesta feature

El text complet del servei, la traducció, pintar el mapa per altitud o orientació, un índex de risc propi, el perill al llarg d'una línia i la vista d'allaus, que continua amb la fitxa de zona.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Llegir el perill oficial d'aquest punt (Priority: P1)

**Independent Test**: fixar un punt al nord i un al sud de la mateixa zona amb un butlletí gravat.

**Acceptance Scenarios**:

1. **Given** un butlletí amb 2 per sota de 1.800 m i 3 per sobre, **When** fixo un punt a 2.300 m, **Then** la targeta diu «3 Considerable», la franja «above 1800 m», el servei i fins quan val.
2. **Given** un problema publicat per a N, NE i E, **When** el punt mira al NE i és dins de la franja, **Then** surt el problema, amb les orientacions publicades.
3. **Given** el mateix butlletí, **When** el punt mira al S, **Then** el grau de perill continua a la vista i el text diu «The bulletin names no problem for this aspect and elevation. The danger level still applies.»
4. **When** obro el detall, **Then** veig totes les files i tots els problemes de la zona, i l'enllaç oficial.

### User Story 2 - No enganyar quan no se sap (Priority: P1)

**Acceptance Scenarios**:

1. **Given** que no hi ha butlletí, no es pot llegir, ha caducat o no carrega, **Then** la targeta ho diu, amb un text diferent per a cada cas i l'enllaç oficial.
2. **Given** una franja que depèn del límit del bosc, **Then** surt el grau més alt de les files possibles i ho diu.
3. **Given** un punt pla o sense orientació, **Then** surten els problemes de la seva alçada amb les orientacions publicades, sense triar-ne cap.
4. **Given** un problema sense orientacions publicades, **Then** surt sempre que l'alçada hi encaixi, amb «Aspects not given».

### Edge Cases

- **A prop del límit d'una franja**: a menys de 100 m d'alçada, surt el grau més alt de les dues files.
- **A prop del límit d'una orientació**: a menys de 10 graus, compten totes dues.
- **Matí i tarda**: surten els dos graus amb el seu període.
- **Dos serveis al mateix lloc**: surten tots dos, el més alt primer.
- **Suïssa i Liechtenstein**: només el grau de la zona i l'enllaç, com ara.
- **Punt a la frontera de dues zones**: la zona que toca el punt, amb el seu nom a la vista.

## Requirements _(mandatory)_

- **FR-001**: El grau MUST ser sempre un dels publicats per a aquella zona i aquell dia. En cas de dubte, el més alt dels que hi poden correspondre.
- **FR-002**: El grau MUST sortir sempre abans que els problemes, i MUST quedar a la vista encara que cap problema coincideixi amb el punt.
- **FR-003**: Cap text ni color MUST dir ni suggerir que un punt fora dels problemes publicats és segur, millor o recomanable (constitució I).
- **FR-004**: La targeta MUST dir que el butlletí és per a tota una zona i no per a aquella pala.
- **FR-005**: El grau de pendent i el perill MUST anar separats a la targeta, sense cap valor que els combini.
- **FR-006**: El servei, la validesa i l'enllaç oficial MUST ser visibles.
- **FR-007**: MUST NOT enviar-se enlloc el punt exacte: es demanen els mateixos fitxers públics de zona que ara.
- **FR-008**: La línia MUST NOT moure els graus ni el botó de tancar en arribar, també a 390 px. A les pantalles baixes (menys de 800 px d'alt al mòbil, o 500 o menys a qualsevol aparell) la targeta d'un punt fixat MUST anar fixada a baix, a tot l'ample, des que es fixa el punt: MUST NOT moure's quan arriben les dades, MUST quedar dins de la pantalla i MUST NOT tapar la fila de dalt. Si el contingut no hi cap, es desplaça per dins amb els graus i el botó de tancar fixos.

## Success Criteria _(mandatory)_

- **SC-001**: En 20 punts de butlletins reals, de quatre serveis o més, la fila triada és la que tria una persona amb el butlletí oficial al davant.
- **SC-002**: Una prova recorre totes les orientacions i alçades d'un butlletí gravat i comprova que el grau no surt mai per sota del publicat per a aquella franja.
- **SC-003**: Una prova comprova que cap estat deixa la targeta sense grau i sense explicació.

## Com queda (decidit en construir-ho)

**Dubtes sobre el grau**. Sempre surt el més alt i la targeta ho marca amb «Highest»:

- Dues files amb graus diferents i un límit a 100 m o menys del punt.
- Dues files amb graus diferents sense cap alçada (passa a Andorra i a l’ICGC).
- Un límit del bosc: no se situa a cap alçada, així que compten totes dues files.
- Cap fila del període cobreix l'alçada: compten totes les files del període i les que cobreixen l'alçada en un altre.
- El resum del dia i les files del butlletí no coincideixen: mai per sota del resum.
- Les files no es poden llegir, no arriben o no hi són: surt el grau més alt del dia a la zona, i ho diu.

**Aspectes propensos de Météo-France** (de tota la zona, sense alçada): surten tal com es publiquen, iguals per a qualsevol punt («Prone aspects, whole region: N NE E.»), amb la rosa al detall. No es marca si el punt hi és o no, perquè un punt fora no sembli millor.

**Zona del punt**: es llegeix la tessel·la z10 del punt. A 100 m o menys d'una frontera compten les dues zones, la del grau més alt primer. Dues zones del mateix servei que diuen el mateix surten un sol cop. El servidor del butlletí veu quina tessel·la de 30 km es demana, com quan es mou el mapa amb la vista d'allaus. No rep el punt.

**Què es veu** (FR-006, a totes les mides i sense obrir la «i»): grau (número, paraula i color), «Whole region, not this slope», fins quan val, el servei i l'enllaç oficial. Cada grau és ell mateix l'enllaç, amb la validesa i el servei a sota, en un objectiu de com a mínim 48 px. Amb dos graus (matí i tarda, o dos serveis) van un sota l'altre a tota l'amplada, i cada un porta la seva validesa, el seu «Expired», el seu «Highest» i, si el servei es repeteix, el nom de la zona. Res es talla: el text passa a la línia següent. Amb dos graus, els problemes són darrere de la «i» a totes les mides. A les pantalles altes (380 px d'ample i 800 d'alt o més) també es veuen el nom de la zona i els problemes; a les petites, els problemes i les files són darrere de la «i». La franja o el dubte surten en una línia sota el «Whole region». Si hi ha més de dos butlletins, diu quants en queden al detall.

**Data d'un grau sense validesa** (Suïssa, Liechtenstein, o quan només hi ha el resum del dia, o el butlletí no dona zona horària): «Highest of Thu 24 Dec», i a partir de les 16:00 «May have expired» amb el dia i, si no hi ha butlletí, el motiu.

**Butlletí caducat**: quan el d'avui ja ha acabat, es demana el de demà i es fa servir només si ja és vigent (`validFrom <= ara < validTo`); un que comença a les 00:00 no s'avança. Si no n'hi ha cap de vigent, el grau continua a la vista amb «Expired» i l'hora, i «A newer one may be out». El de demà també es mira quan el d'avui no carrega o no porta la zona. Amb la targeta oberta passa el mateix quan el butlletí s'acaba, i es torna a demanar cada 5 minuts durant la primera hora i després cada 30.

**Sense alçada** (el relleu no es pot llegir): surt el grau més alt del dia, amb «Highest» i «Elevation unknown, highest shown».

**«No distinct avalanche problem»** porta sempre «The danger level still applies.»

**Matí i tarda amb dos serveis alhora**: la targeta diu el més alt de cada servei i el detall els dos períodes.

**Targeta a baix a les pantalles baixes** (FR-008): la targeta té una sola alçada des del principi (320 px més la zona segura, 208 de costat), amb límit perquè la fila de dalt i el punt quedin a la vista. Tapa la llegenda, el canvi de zona, el crèdit plegat i el panell del traç, i mentre és oberta no s'hi pot arribar amb el dit ni amb el teclat. El filtre del terreny es plega quan es fixa un punt, i si s'obre després passa per sobre de la targeta. Si el punt quedava a sota, el mapa es mou el just per veure'l, només en fixar-lo i sense animació si es demana menys moviment. Quan hi ha contingut per sota, ho diu «More below». Arrossegada avall es tanca sencera: no té mida petita, perquè el grau s'ha de veure mentre hi ha el punt. A les pantalles altes i a l'escriptori la targeta continua al costat del punt.

## Decisions per confirmar

1. Els marges de 100 m i 10 graus, que són una proposta de prudència i no una norma de cap servei.
