# Feature Specification: Detall de prop (relleu a z15 i pendent sense quadrats)

**Feature Branch**: una per targeta (#139 i #170)
**Created**: 2026-12-22
**Status**: Aprovada per l'Alex el 2026-12-22 en els punts de «Decisions de l'Alex». La pregunta del final, resposta el 2026-12-26
**Input**: Targetes #139 i #170. Petició de l'Alex: «a molt zoom es veu borros. el nivell de detall ha de ser brutal! igual amb el relleu del mapa!!!»

## Context

De prop, el mapa estira dades massa gruixudes. El relleu i l'ombrejat s'aturen a z12, uns 14 m per píxel als Pirineus. Els colors del pendent s'aturen a z13, uns 7 m per píxel, i es veuen com a quadrats.

Aquesta feature canvia dues coses independents, una per targeta:

- **Relleu (#139)**: es llegeix fins a z15, uns 2 m per píxel, on hi ha dades fines.
- **Pendent (#170)**: el càlcul continua sent a z13, però de prop els graus s'interpolen abans de posar el color. Desapareixen els quadrats, i dins de cada tram el color és gradual.

La comparació es va fer a l'Aneto, l'Aiguille du Midi i el Bec des Rosses, a zoom 15. Les mesures són als comentaris de #170 i el prototip a la branca `proto-close-up`.

## Decisions de l'Alex (2026-12-22)

1. **Relleu a z15.** z16 es descarta: a l'Aneto mostra ratlles falses del vol làser.
2. **Vores netes.** Accepta que una part del que avui es pinta de 45° o més baixi un color a tocar d'una vora: el 6,6 % a l'Aneto, el 4,9 % a la Midi i el 7,7 % al Bec des Rosses, a menys d'un píxel de z13. Hi ha punts que pugen, i la superfície total de 45° o més canvia 0,3 punts o menys.
3. **Colors graduals dins de cada tram**, amb un salt clar a 30, 35, 40 i 45°. De 45° en amunt, el violeta és pla. L'Alex va dir «potser» i ho va aprovar el 2026-12-26, amb una captura de l'app abans i després.
4. **Colors opacs** (#154, tancada). Amb el pendent activat, el relleu fi es nota en la forma 3D i no en l'ombrejat.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure la forma real del terreny de prop (Priority: P1)

Un esquiador s'acosta a una canal del Bec des Rosses i en veu els esperons, les roques i l'entrada, no un pendent suavitzat.

**Why this priority**: és la queixa de l'Alex i no depèn de res més.

**Independent Test**: obrir els tres llocs a zoom 15 i comparar-los amb les captures de z15 del prototip.

**Acceptance Scenarios**:

1. **Given** un lloc amb dades fines, **When** m'acosto a zoom 15, **Then** l'ombrejat llegeix z15 i la forma 3D z13. MapLibre llegeix la forma dos nivells per sota del zoom del mapa: z14 a zoom 16 i z15 de zoom 17 en amunt.
2. **Given** un lloc on les dades fines s'aturen abans, **When** m'hi acosto, **Then** el mapa mostra la millor dada que hi ha, sense forats, esglaons ni errors a la consola.
3. **Given** una vista amb terreny fi al costat de terreny gruixut, **Then** no s'hi veu cap paret ni cap escletxa a la vora.
4. **Given** una lectura que falla, **Then** el terreny es queda amb la dada més gruixuda i mai no surt pla.

---

### User Story 2 - Llegir el pendent sense quadrats (Priority: P1)

Una esquiadora s'acosta a una pala i veu on passa de 35 a 40° amb una vora neta. Dins de cada tram, el color li diu si és a la part baixa o a la part alta.

**Why this priority**: és l'altra meitat de la queixa. No depèn de la primera història.

**Independent Test**: a zoom 15, tocar punts a banda i banda d'una vora i comprovar que els graus i el color coincideixen.

**Acceptance Scenarios**:

1. **Given** el pendent activat a zoom 13 o més, **Then** les vores no fan quadrats i el color és gradual dins de cada tram.
2. **Given** dos punts a banda i banda de 30, 35, 40 o 45°, **Then** el salt de color es veu clarament més que qualsevol canvi dins d'un tram.
3. **Given** qualsevol zoom, **When** toco un punt, **Then** els graus de la fitxa són del tram que hi ha pintat, o de més avall si la vista és per sota de z13.
4. **Given** que les dades de prop fallen, **Then** es veuen els trams d'avui, amb quadrats. Mai no surt una zona sense pintar.
5. **Given** una fitxa oberta, **When** passo pel zoom 13, **Then** els graus es tornen a llegir i continuen quadrant amb el color.

---

### Edge Cases

- **Una cara dreta i estreta**: si només fa un píxel de z13 d'ample, interpolar-la la fa més prima, però el centre conserva els graus. No pot desaparèixer del tot.
- **Vora de tessel·la**: la interpolació fa servir els píxels de les veïnes. Si una veïna no existeix, val el pendent del píxel de la vora. Si la seva lectura falla, es pinten els trams precalculats.
- **Vista inclinada**: de lluny s'hi pinten tessel·les de menys de z13, amb els trams plans d'avui. El pas d'una cosa a l'altra ha de quedar discret.
- **Fora dels Pirineus i els Alps**: el relleu fi es veu on n'hi hagi. El pendent continua dient «No slope data here yet», encara que el navegador el pogués calcular.
- **Colors i daltonisme**: el degradat no pot fer que el final d'un tram sembli l'inici del següent.
- **Connexió lenta**: primer surt el relleu gruixut i després el fi. El mapa es pot moure mentrestant.

## Requirements _(mandatory)_

### Functional Requirements

#### Relleu

- **FR-001**: L'ombrejat i la forma 3D MUST llegir dades fins a z15. On no n'hi ha, MUST fer servir el nivell més fi que hi hagi. En pantalles denses que no són mòbils, l'ombrejat llegeix a més un nivell per sobre del zoom del mapa amb el mapa quiet (spec 009, FR-007), de manera que arriba a z15 abans.
- **FR-002**: Una lectura fallida MUST deixar la dada més gruixuda i MUST quedar registrada. Mai no es pot pintar com a terreny pla.
- **FR-003**: L'atribució MUST cobrir les fonts que es veuen, també les dels arxius regionals.
- **FR-004**: Les dades MUST poder venir de Mapterhorn o d'una còpia nostra només canviant una adreça.

#### Pendent

- **FR-005**: El pendent MUST continuar calculant-se a z13 amb la finestra de 21 m. Aquesta feature no promet més precisió, i cap text MUST suggerir-ho.
- **FR-006**: De zoom 13 en amunt, el color MUST sortir dels graus interpolats de manera bilineal entre els centres dels píxels de z13. Per sota, MUST continuar sent el tram més alt de cada píxel, com avui.
- **FR-007**: El valor interpolat MUST estar entre el mínim i el màxim dels quatre píxels que l'envolten. On tots quatre són de 45° o més, el punt MUST continuar pintat de 45° o més.
- **FR-008**: La fitxa del punt MUST llegir el valor que es pinta, amb el pendent o amb el filtre (spec 003): de zoom 13 en amunt, l'interpolat al centre del píxel pintat, i per sota el del píxel de z13. L'altitud i l'orientació s'interpolen igual que els graus (#315). En una vista inclinada compta la tessel·la de sota el punt, que de lluny és més gruixuda. On es veuen els trams precalculats, i a les vistes que no pinten ni pendent ni filtre, val el píxel de z13. Així la fitxa mai no diu un tram més alt que el color.
- **FR-009**: El color MUST ser gradual dins de cada tram i MUST fer un salt a 30, 35, 40 i 45°. Els colors dels extrems surten de `packages/design-tokens`. Per sota de 30° no es pinta res.
- **FR-010**: La llegenda MUST mostrar el degradat de cada tram i conservar els textos d'avui.
- **FR-011**: Els colors del pendent MUST ser opacs.
- **FR-012**: Si la lectura de prop falla, la capa MUST pintar els trams precalculats.
- **FR-013**: La cobertura MUST continuar sortint dels arxius de pendent.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (detall): als tres llocs, a zoom 15, l'ombrejat ve de z15. Es comprova amb les tessel·les que carrega cada font i mirant les captures.
- **SC-002** (coherència): en 1.000 punts repartits, i en tots els que cauen a menys de mig píxel d'una vora, el tram de la fitxa és el tram pintat de zoom 13 en amunt. Per sota, mai no és més alt.
- **SC-003** (cares dretes): als tres llocs, no més d'un 8 % del que avui és de 45° o més baixa de tram, i cap punt a més d'un píxel de z13 d'una vora. La superfície de 45° o més canvia 0,5 punts o menys.
- **SC-004** (precisió): SC-002 de la spec 001 dona el mateix resultat que abans. Es mesura al centre dels píxels, on interpolar no canvia res.
- **SC-005** (fil principal): cap tasca nova passa de 4 ms al fil principal (constitució V).
- **SC-006** (fluïdesa): l'òrbita de prova a zoom 15 no perd més d'un 10 % de fotogrames respecte d'avui en mòbil simulat. En un iPhone 13 i al Xiaomi de l'Alex es mesura amb `pnpm perf --phone`.
- **SC-007** (dades): una vista nova a zoom 15 baixa 9 MB o menys de relleu. El prototip en baixava entre 5,7 i 8,5. Els MB del pendent de prop es mesuren i es publiquen a `validation.md`.
- **SC-008** (inici): el temps fins a veure el relleu en obrir l'app no empitjora més d'un 5 %.

## Fora d'abast

- Calcular el pendent a z14 o més fi (spec 001, decisions 8 i 12b).
- Un tram nou per sobre de 50° i pintar de 25 a 30°.
- Transparència.
- Allotjar la còpia del relleu: va amb el desplegament (#66).
- Corbes de nivell i imatge aèria.

## Pregunta resposta

1. **Com es pinta de 45° en amunt?** El violeta fosc del prototip feia que el terreny més dret semblés el menys marcat. L'Alex va aprovar el violeta pla, com ara, el 2026-12-26 amb captures dels tres llocs a zoom 15. La variant que s'aclareix cap amunt no es va arribar a fer.
