# Feature Specification: Terreny sense dades

**Feature Branch**: `355-no-terrain-data`
**Created**: 2026-12-29
**Status**: Esborrany. L'Alex va aprovar el gris el 2026-12-29.
**Input**: Targeta #355

## Context

A «Slope», el terreny de menys de 30° no es pinta. El terreny sense dades tampoc, i per això es llegeixen igual (constitució I). La llegenda avisa que en falten, però no diu on, i només ho mira en 11 punts de la pantalla. Al filtre i a «Winter» passa el mateix: el forat es veu com a terreny que no compleix el filtre o com a relleu sense neu.

«Sun» ja ho resol: pinta de gris el que no s'ha pogut calcular.

## Decisió de l'Alex (2026-12-29)

El mateix gris de «Sun» a «Slope», al filtre, a «Winter» i, on calgui, a «Elevation». Val tant si no hi ha dades com si la lectura ha fallat, i la llegenda distingeix els dos casos. Les zones que encara no es cobreixen es veuen grises senceres.

## Fora d'aquesta entrega

- El terreny llunyà que el filtre no pinta en una vista inclinada: ja ho diu amb text («Distant ground is not filtered»).
- Forats més petits que una tessel·la z13 dins d'un arxiu que sí que la té.
- «Elevation»: la franja de 2500 a 3000 m té exactament el color d'aquest gris, i una lectura fallida s'hi llegiria com una alçada. Cobreix tot el mapa, només hi pot fallar la lectura, i la llegenda ja diu «Colours incomplete». Cal que l'Alex triï un altre color per al que no s'hagi carregat.
- «Avalanche», «Stations» i «Relief», que no pinten el terreny amb aquestes dades.
- La targeta d'un punt i les xifres d'una línia, que ja diuen «No data».

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure on falten dades (Priority: P1)

**Independent Test**: amb un arxiu que cobreix només part de la pantalla, mirar cada vista a z10, z12 i z14 i comprovar el color a banda i banda del límit.

**Acceptance Scenarios**:

1. **Given** «Slope» amb part de la pantalla sense dades, **Then** aquesta part es veu grisa i la resta com fins ara, amb el límit al mateix lloc a qualsevol zoom.
2. **Given** una vista allunyada on una tessel·la gruixuda existeix però li falta una part, **Then** la part que falta també és grisa.
3. **Given** un forat petit entre punts amb dades, **Then** es veu gris i la llegenda ho diu.
4. **Given** el filtre, **Then** el gris surt on no hi ha dades de pendent. **Given** «Winter», **Then** surt on falta el pendent o el bosc.
5. **Given** terreny amb dades de menys de 30°, **Then** no surt mai gris.
6. **Given** el zoom on la vista encara no pinta res, **Then** no hi ha gris i es diu que cal acostar-se, com ara.

### User Story 2 - Distingir un forat d'una lectura fallida (Priority: P1)

**Independent Test**: tallar les lectures d'una vista, llegir el mapa i la llegenda, i tornar la connexió.

**Acceptance Scenarios**:

1. **Given** una tessel·la de color que falla a «Slope», «Winter» o el filtre, **Then** el terreny que queda sense pintar es veu gris, i la llegenda diu que una part no s'ha carregat, no que no hi hagi dades.
2. **Given** que les dades arriben després, **Then** el gris marxa sense recarregar la pàgina.
3. **Given** una tessel·la que falla on el mapa encara té els colors d'una de més gruixuda, **Then** aquests colors es continuen veient: el gris no tapa mai cap color de pendent.
4. **Given** una lectura en curs, o cancel·lada en moure el mapa, **Then** no és un error i no surt gris per això.
5. **Given** que no es pot llegir l'índex d'un arxiu, **Then** aquell terreny és gris i compta com a lectura fallida.

### Edge Cases

- **Canvi de vista**: el gris és el de la vista que es mira. No en queda cap de l'anterior.
- **Glaceres, línies, noms i corbes**: queden per sobre del gris.
- **Mòbil amb el panell d'una línia obert**: tapa la llegenda. Si hi ha gris a la pantalla, el panell també diu què és.
- **Mar i llacs**: els que tinguin dades queden com ara. Els que no, són grisos com la resta.

## Requirements _(mandatory)_

- **FR-001**: El terreny d'una vista que pinta amb dades MUST ser gris on no se sap com és, mai igual que el terreny de menys de 30° o que no compleix el filtre (constitució I).
- **FR-002**: La cobertura MUST decidir-se amb les tessel·les z13 dels arxius a qualsevol zoom, per a tota la pantalla i no per punts de mostra.
- **FR-003**: El gris MUST anar per sota dels colors de la vista i per sobre del relleu. Per això «Winter» i el filtre MUST NOT pintar res on falta la tessel·la z13: de lluny parteixen d'una tessel·la gruixuda que allà és transparent, i s'hi veuria neu o terreny que compleix el filtre.
- **FR-004**: El gris i la seva opacitat MUST sortir d'un sol lloc, compartit amb «Sun». No és cap color càlid (constitució II).
- **FR-005**: La llegenda de cada una d'aquestes vistes MUST tenir sempre una entrada amb el gris. A «Slope», al filtre i a «Winter» diu «No data». «Sun» conserva «Not computed».
  Al filtre, l'entrada va al final de la frase «This filter describes…», perquè el tauler no té cap línia lliure a 1280 x 800 ni als mòbils.
- **FR-006**: Els textos MUST distingir tres casos: cap dada («No slope data here yet»), una part sense dades («No slope data for part of the view») i una lectura fallida (els textos que ja té cada vista). «Winter» conserva el seu text. Si es donen alhora un forat i una lectura fallida, es diuen tots dos.
- **FR-007**: Si alguna cosa no es pot comprovar, MUST quedar grisa. En cap cas es dona per coberta.
- **FR-008**: Calcular el gris MUST NOT baixar cap tessel·la de més, només índexs d'arxius, ni ocupar el fil principal més de 4 ms seguits (constitució V).
- **FR-009**: El JS MUST quedar dins del límit de 500 KB. El límit no s'apuja.
- **FR-010**: Cap text MUST dir ni suggerir que un lloc és segur o practicable (constitució I).

## Success Criteria _(mandatory)_

- **SC-001**: Amb cobertura parcial a z10, z12 i z14, cap punt sense dades té el color del terreny de menys de 30°, a «Slope», al filtre i a «Winter».
- **SC-002**: En una zona amb dades completes, les captures de referència del mapa no canvien. Només canvien les llegendes.
- **SC-003**: Amb totes les lectures de color tallades, tot el terreny és gris i cap text diu que no hi hagi dades.

## Suposicions per confirmar

- El text «No data» de la llegenda.
