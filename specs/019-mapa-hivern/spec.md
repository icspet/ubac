# Feature Specification: Mapa d'hivern dibuixat

**Feature Branch**: `172-winter-map`
**Created**: 2026-12-27
**Status**: Esborrany. L'Alex ha decidit el 2026-12-27 la neu dibuixada i que baixa fins al fons de la vall. La resta són suposicions: vegeu «Suposicions per confirmar».
**Input**: Targeta #172

## Context

El relleu gris diu la forma del terreny, però costa de reconèixer com és la muntanya a l'hivern: on hi ha bosc, on surt la roca, com es veu una canal. Una vista nova, «Winter», dibuixa la neu sobre el nostre relleu: neu il·luminada per la forma del terreny, roca on fa fort pendent, arbres i aigua.

És un dibuix fet per l'ordinador, no una foto de satèl·lit. Ensenya com es veu la muntanya nevada i no diu res del dia d'avui. La neu actual i la previsió són una altra targeta.

Prova del 2026-12-27 a l'Aneto i a Chamonix: `ubac-data/proves-neu-2026-12-27` (`hivern-dibuixat-*.png` i `winter.py`).

## Decisions de l'Alex (2026-12-27)

1. La neu es **dibuixa** sobre el nostre relleu. No es fa servir cap foto de satèl·lit.
2. Tan detallada, realista i nítida com es pugui.
3. La neu dibuixada baixa **fins al fons de la vall**. No hi ha cota de neu.

## Fora d'aquesta feature

La neu d'avui, la previsió, el gruix, la imatge de satèl·lit, els colors de pendent o d'allaus sobre el dibuix, i triar l'hora de la llum (ja hi ha la vista «Sun»).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure la muntanya amb neu (Priority: P1)

Tria «Winter» i reconeix les canals, les bandes de roca i on comença el bosc.

**Independent Test**: triar la vista a l'Aneto i a Chamonix, inclinar el mapa i comparar amb les captures de la prova.

**Acceptance Scenarios**:

1. **Given** el mapa als Pirineus o als Alps, **When** trio «Winter», **Then** el relleu surt nevat en 3D, amb els noms, els cims, les pistes i la línia oberta a sobre.
2. **Given** dues tessel·les veïnes, **Then** no es veu cap costura de llum, de roca ni de gra.
3. **Given** un punt concret, **When** m'hi acosto, m'allunyo o torno un altre dia, **Then** el gra i les taques són al mateix lloc.
4. **Given** la vista activa, **When** toco un punt, **Then** la targeta diu el mateix que a les altres vistes.
5. **Given** una altra vista activa, **Then** no es demana ni es pinta res d'aquesta.

### User Story 2 - Saber que és un dibuix (Priority: P1)

**Independent Test**: llegir la llegenda a 390 px, fora de les dues serralades i amb la xarxa tallada.

**Acceptance Scenarios**:

1. **Given** la vista activa, **Then** es llegeix sempre, sense obrir res, que la neu és simulada, que no és la d'avui i que no diu ni el gruix ni l'estabilitat.
2. **Given** la vista activa, **Then** es llegeix sempre que el blanc no vol dir esquiable i que la roca dibuixada és una estimació, no un límit de perill.
3. **Given** un lloc fora de la zona, **Then** es veu el relleu d'ara, sense blanc, i la llegenda ho diu.
4. **Given** una tessel·la que no es pot llegir, **Then** aquell tros queda sense neu, la llegenda ho diu i deixa tornar-ho a provar.
5. **Given** una glacera a la vista, **Then** hi ha la trama i l'avís d'esquerdes.

### Edge Cases

- **Per sota del zoom 9**: es veu el relleu i la llegenda diu «Zoom in to see the winter drawing».
- **Per sobre del zoom 15**: s'amplia l'últim dibuix.
- **Terreny de 45° o més**: ensenya roca a tots els zooms, amb una cobertura mínima visible. El pendent és el de la vista «Slope» i la targeta del punt. Dins del bosc tampoc no hi queda neu: la roca n'ocupa el lloc, o semblaria una clariana. Les costelles d'una paret es dibuixen més fosques, mai més clares; dins del bosc no, o semblarien arbres.
- **Vist de lluny**: el relleu és més gruixut i hi desapareix roca. Per sota del zoom 13 la roca surt de la classe de 45° dels arxius de pendent, i ocupa més que de prop (fins a 2,7 vegades a z9). Les mides són al pla.
- **Vora de la zona**: la neu s'acaba en una línia recta i fora hi ha el relleu fosc. Les planes que cauen dins dels requadres dels Alps i dels Pirineus també surten blanques.
- **Pendent sense LiDAR**: per damunt del zoom 12 el relleu s'interpola i la roca surt més llisa.
- **Llacs**: porten a sobre l'aigua del mapa base, un vel gris blavós. No diu si estan glaçats.
- **Mar**: no es pinta. El terreny a 0,5 m o menys es pren per mar.
- **Sense dada de bosc** (a partir del segon PR): la tessel·la no es pinta. No es dibuixa neu on no se sap si hi ha arbres o aigua.
- **Sense WebWorker o amb el worker caigut**: estat d'error, amb el relleu a sota.

## Requirements _(mandatory)_

- **FR-001**: «Winter» MUST ser una entrada més del selector de vistes (spec 006), també a l'adreça de la pàgina.
- **FR-002**: La llegenda MUST mostrar sempre: «Simulated snow, not today's. It says nothing of depth or stability.» i «White does not mean skiable. Rock is an estimate from steepness, not a danger limit.» On la targeta d'un punt amaga la llegenda (mòbil), la targeta les porta. On el panell d'una línia la tapa (els mòbils i les línies de la spec 002, FR-023, com a Slope), les porta el panell, fora de la part que es desplaça, i la llegenda no les repeteix (#341). El panell hi creix, i en un mòbil dret de menys de 380 px d'ample i fins a 640 d'alçada el selector de zona li cedeix el lloc. De 501 a 540 px d'alçada també l'hi cedeix la fila de la brúixola i els botons del mapa.
- **FR-003**: La llegenda MUST enllaçar el butlletí oficial (constitució I), dir la font i l'any dels boscos («Forest: ESA WorldCover 2021, CC BY 4.0.») quan es dibuixen, i portar l'avís de glacera quan n'hi ha una a la vista. Darrere de la «i» MUST dir, com «Slope», «Short steep faces can read flatter than they are.»
- **FR-004**: El dibuix MUST fer servir només colors freds i neutres, definits a `design-tokens` (constitució II).
- **FR-005**: Lloc fora de la zona, càrrega en curs i error MUST veure's diferents, i cap dels tres MUST pintar blanc.
- **FR-006**: Cap text MUST dir ni suggerir que un lloc és segur o practicable (constitució I).
- **FR-007**: El mateix punt i zoom MUST donar els mateixos píxels a cada visita, i les tessel·les veïnes MUST encaixar.
- **FR-008**: El pintat MUST fer-se fora del fil principal. La feina pròpia al fil principal MUST quedar per sota de 4 ms per tessel·la (constitució V).
- **FR-009**: El JS MUST quedar dins del límit de 500 KB. El límit no s'apuja.
- **FR-010**: Els noms i les línies MUST llegir-se sobre la neu.
- **FR-011**: La trama de glacera MUST dibuixar-se per damunt de la neu.
- **FR-012**: El crèdit del mapa MUST citar ESA WorldCover quan se'n faci servir: «Adapted from © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium», seguit de «CC BY 4.0» enllaçat a la llicència. La llegenda MUST dir-la i enllaçar-la igual: «Forest: ESA WorldCover 2021, CC BY 4.0.»

## Fonts i permisos

| Font | Ús | Llicència |
|---|---|---|
| Mapterhorn | Relleu, el mateix que el mapa ja llegeix | El crèdit d'ara |
| [ESA WorldCover 10 m 2021 v200](https://esa-worldcover.org/en/data-access) | Bosc (els llacs són els del mapa base) | CC BY 4.0, mirat al seu web el 2026-12-27. Demana el text de crèdit de FR-012 i citar el [conjunt de dades](https://doi.org/10.5281/zenodo.7254221) |

**Privacitat**: cap servei nou des del navegador. L'arxiu de boscos se serveix com els de pendent.

## Success Criteria _(mandatory)_

- **SC-001**: A l'Aneto i a Chamonix, captures a 390 i 1440 px al costat de les de la prova.
- **SC-002**: En quatre vores de tessel·la mirades de prop, a dos zooms, no es veu costura.
- **SC-003**: Des que es tria la vista fins que la pantalla és nevada passen menys de 3 s a l'iPhone 13 amb el relleu ja carregat.
- **SC-004**: `pnpm perf:budget` passa i la prova de fluïdesa dona menys de 4 ms per tessel·la al fil principal.

## Suposicions per confirmar

1. La vista es diu «Winter».
2. Cobreix els Pirineus i els Alps, els mateixos requadres que el pendent.
3. La llum és fixa, del sud-est i a 38° d'altura, com a la prova. No és el sol d'avui.
4. «Fins al fons de la vall» vol dir a tot arreu dins la zona, també pobles i planes.
5. El bosc i l'aigua són els del 2021.
6. Els colors de la prova es refreden: la roca i el blanc tiraven a càlid, i els arbres a verd.
