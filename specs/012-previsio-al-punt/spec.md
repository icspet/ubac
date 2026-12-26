# Feature Specification: Previsió de neu al punt

**Feature Branch**: `276-snow-forecast`
**Created**: 2026-12-24
**Status**: L'Alex ha aprovat el bloc i enviar el lloc arrodonit a Open-Meteo. Els detalls són decisions de Claude: vegeu «Decisions per confirmar».
**Input**: Targeta #276, part de #176

## Context

La targeta del punt diu com és el terreny. Aquesta feature hi afegeix quanta neu nova i quanta pluja es preveuen allà, i a quina alçada hi ha els 0 °C. La font i els motius són a l'ADR-0006.

## Fora d'aquesta feature

Gruix de neu, vent, qualitat de la neu, colors sobre el mapa, previsió al llarg d'una línia i més de 72 hores.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Saber si nevarà en aquesta pala (Priority: P1)

Un esquiador fixa un punt i llegeix quanta neu nova s'hi preveu.

**Independent Test**: fixar un punt amb una resposta gravada i llegir la targeta.

**Acceptance Scenarios**:

1. **Given** un punt fixat amb alçada, **When** arriba la previsió, **Then** la targeta diu la neu nova de les pròximes 24 hores com a interval dels dos models, per exemple «2–4 cm».
2. **When** obro el detall, **Then** veig la neu i la pluja a 24 i 72 hores, l'alçada dels 0 °C, els models i l'hora de la previsió.
3. **Given** que els dos models diuen el mateix un cop arrodonit, **Then** surt un sol número.
4. **Given** que passo el ratolí sense fixar cap punt, **Then** no es demana res.

### User Story 2 - Saber quan no se sap (Priority: P1)

**Independent Test**: respostes amb buits, error i sense connexió.

**Acceptance Scenarios**:

1. **Given** que un model no dona una dada, **Then** surt el valor de l'altre i el seu nom. Una dada que falta no surt mai com a 0.
2. **Given** que no en dona cap, **Then** la targeta diu «No data for this place», que no es pot llegir com un zero.
3. **Given** un error, massa espera o cap connexió, **Then** ho diu en una línia, amb un botó per tornar-ho a provar. El pendent i les coordenades continuen a la vista.

### Edge Cases

- **Canvi ràpid de punt**: només compta l'última petició; les altres es cancel·len.
- **El mateix lloc arrodonit**: es reaprofita la resposta durant 30 minuts, per als 50 llocs més recents. L'hora de cada model és la mateixa per a tots els llocs i es reaprofita 5 minuts: si en aquests minuts surt una passada nova, la fitxa pot dir l'anterior, mai una de més nova que les xifres.
- **Previsió caducada**: passats 30 minuts es torna a demanar, i mentrestant no s'ensenya la vella. Amb la pàgina amagada no es demana; es comprova quan es torna a mirar.
- **Punt sense alçada**: no es demana, perquè el resultat seria d'una altra alçada.
- **Enllaç amb un punt**: en obrir-lo es demana la previsió d'ara, no la de qui el va enviar.
- **Prop de zero**: menys de mig centímetre surt com a «under 1 cm», no com a 0.

## Requirements _(mandatory)_

- **FR-001**: La previsió MUST demanar-se només per a un punt fixat i amb alçada coneguda.
- **FR-002**: La petició MUST portar només el lloc arrodonit a 0,01°, l'alçada arrodonida a 50 m i les variables, sense cookies ni adreça de la pàgina (`no-referrer`).
- **FR-003**: Els valors MUST sortir com a interval entre ICON-EU i ECMWF IFS, amb el més alt arrodonit cap amunt i el més baix cap avall, a centímetres sencers (la pluja, a mil·límetres sencers).
- **FR-004**: Una dada que falta, una petició en marxa, un error i un zero de veritat MUST ser quatre estats diferents. Una quantitat impossible en una hora (més de 50 cm de neu o 350 mm de precipitació, o negativa) és una dada que falta.
- **FR-004b**: La pluja MUST incloure els ruixats. Es demana `precipitation` i no `rain`, que els deixa fora, i per hora i model és `max(0, precipitation − snowfall / 0,7)`: 7 cm de neu són 10 mm d'aigua ([documentació d'Open-Meteo](https://open-meteo.com/en/docs)). Com que els valors venen arrodonits, en una hora amb neu un residu de 0,1 mm o menys compta com a 0.
- **FR-005**: Una suma MUST NOT sortir si li falta alguna hora d'aquell model. A una hora de pluja li falta si és nul·la la precipitació o la neu.
- **FR-006**: La targeta MUST dir que és una previsió, amb la font, els models i l'hora. La previsió no espera les hores dels models. Mentre una no arriba, o si no es pot llegir, diu quan s'ha demanat.
- **FR-007**: El text MUST NOT dir ni suggerir que un lloc és segur ni que la neu serà bona. MUST dir «Forecast, not avalanche danger» i enllaçar els butlletins oficials (constitució I).
- **FR-008**: A la vista d'allaus i mentre es dibuixa no hi ha targeta del punt, i MUST NOT demanar-se cap previsió.
- **FR-009**: La previsió MUST NOT moure els graus ni el botó de tancar en arribar, ni tapar el punt. Cap a 390 px.
- **FR-010**: Open-Meteo i els dos serveis meteorològics MUST sortir citats, amb la llicència CC BY 4.0, al detall i, mentre hi ha previsió a la targeta, a l'atribució del mapa (constitució VI).
- **FR-011**: La previsió MUST NOT fer servir els colors càlids de pendent i allaus.

**Límits**: un model fa la mitjana de quilòmetres i no veu el vent. La neu pot ser molt diferent dues pales més enllà. Si el punt és on ets, Open-Meteo rep una zona d'1 km i la teva IP. Un punt fixat sobre un GPX o una línia dibuixada li diu una zona d'1 km de la ruta, més fina que la que la spec 004 declara per a Mapterhorn (3,5 km).

## Success Criteria _(mandatory)_

- **SC-001**: La neu nova de 24 hores es llegeix amb un sol toc.
- **SC-002**: Una prova comprova que cap petició porta el punt exacte ni l'adreça de la pàgina.
- **SC-003**: Una prova comprova que un buit no surt mai com a 0.
- **SC-004**: Cap dependència nova, i el JS puja menys de 5 KB comprimits.

## Decisions per confirmar

1. Es demana sola en fixar el punt, sense cap botó.
2. A la vista només hi ha la neu nova de 24 hores, i a sota, sempre, «Forecast, not avalanche danger»; la resta és darrere d'un botó de detall. El pla en deia una línia: l'avís s'ha quedat a la vista (constitució I).
3. Dos models en interval, i no un sol número.
4. El gruix de neu no surt, perquè els models no hi estan d'acord.
5. Diem «0 °C level» i no «snow line»: la cota de neu sol ser més avall i no la dona cap dels dos models.
6. L'alçada dels 0 °C és només d'ICON-EU (ECMWF IFS no en dona). Surt la més alta de les pròximes 24 hores, que és la que avisa que s'escalfa; si en falta alguna hora, no surt.
