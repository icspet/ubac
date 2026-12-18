# Feature Specification: Mapa 3D d'Europa amb capa de pendents

**Feature Branch**: `001-capa-pendents`
**Created**: 2026-12-14
**Status**: Approved, reestructurat el 2026-12-18 (decisió 9: pendent precomputat fora de línia, opció B)
**Input**: Primer lliurable d'Ubac: un mapa 3D de tot Europa, en local, amb una capa que pinta el pendent del terreny per classes rellevants per a allaus.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Veure on el terreny passa de 30° (Priority: P1)

Una esquiadora de muntanya obre Ubac, va a la zona on vol sortir i activa la capa **Pendent**. El terreny en 3D es pinta per classes (30–35°, 35–40°, 40–45°, més de 45°) i una llegenda explica els colors. El terreny de menys de 30° queda sense pintar.

**Why this priority**: el pendent és la primera dada que es mira per planificar en terreny d'allaus i és la base de totes les capes futures (orientació, ATES, condicions per pala).

**Independent Test**: obrir l'app, anar als Pirineus, activar Pendent i comprovar que les canals i cares fortes es pinten i que la llegenda apareix.

**Acceptance Scenarios**:

1. **Given** el mapa carregat, **When** activo Pendent, **Then** apareix la capa sobre el relleu 3D i una llegenda amb les quatre classes, amb les xifres en tipografia mono.
2. **Given** la capa activa, **When** la desactivo, **Then** la capa i la llegenda desapareixen i l'estat es manté en recarregar la pàgina.
3. **Given** la capa activa a qualsevol zoom des de la zoom mínima (Zmin) fins a 16 i dins la cobertura precalculada, **When** moc el mapa, **Then** les tessel·les de pendent apareixen sense errors a la consola, una petició per tessel·la. Per sota de Zmin la capa no es pinta i la interfície diu "Zoom in to see slope". Zmin la fixa T026 amb l'Alex (proposta: 10 provisional, piràmide fins a z8; vegeu la decisió 11). És una restricció nova: avui la capa es pinta des de z0.
4. **Given** la capa activa, **Then** l'atribució o la llegenda diu d'on surt la dada i que el pendent no indica el risc d'allaus.
5. **Given** la capa activa, **When** miro una zona, **Then** la llegenda diu la font i la resolució de la dada que hi ha sota el centre de la vista, és a dir, el punt central del llenç del mapa (per exemple "CNIG MDT02, 2 m"). Si la vista creua diverses fonts, la llegenda diu la del centre, i l'atribució del mapa cita la llicència de cada font en ús.
6. **Given** la capa activa i el mapa a una zoom per sota de la zoom de càlcul, **Then** la llegenda diu "Steepest class in each pixel when zoomed out, so steep ground can look larger." (la segona part l'ha de validar l'Alex).
7. **Given** la capa activa i la vista a una zona sense tessel·les precalculades (fora de Pirineus i Alps, o un arxiu absent), **Then** la llegenda diu "No slope data here yet", el mapa no pinta res de pendent i el text no suggereix que el terreny sigui pla ni segur. El mapa i la resta de la interfície segueixen funcionant.

---

### User Story 2 - Llegir el pendent i l'altitud d'un punt (Priority: P2)

En tocar o passar el ratolí per un punt, una fitxa petita mostra l'altitud (m) i el pendent (°) d'aquell punt.

**Why this priority**: les classes de color són aproximades; la xifra exacta ajuda a decidir en una canal concreta.

**Independent Test**: tocar una cara coneguda i comparar altitud i pendent amb un mapa oficial (ICGC o swisstopo), amb tolerància de ±30 m i ±3°. I, en un píxel de la capa a z13, comprovar que la classe dels graus de la fitxa és la del color pintat.

**Acceptance Scenarios**:

1. **Given** el mapa en 3D, **When** toco un punt, **Then** veig l'altitud i el pendent amb xifres mono, en una fitxa que no tapa el punt.
2. **Given** un punt fora de les dades d'elevació, **Then** la fitxa diu "No data" i no mostra xifres.
3. **Given** un punt dins la cobertura precalculada, **When** miro la fitxa a qualsevol zoom, **Then** els graus venen d'una tessel·la DEM z13 (no de la tessel·la de classe) i la seva classe és la de la tessel·la de classe z13 en aquell píxel. A una zoom per sota de z13 el color pintat és la classe més alta del bloc, de manera que la classe de la fitxa pot ser igual o més baixa, mai més alta.

---

### Edge Cases

- Dada gruixuda: on només hi ha el model global de 30 m (z12), les cares dretes i curtes poden llegir-se més baixes que a la realitat (a z12, error absolut màxim de 22,6° i mitjana de -4,9° en 16 cares trencades). La llegenda ho diu.
- Cobertura o `attribution.json` no disponibles (error de xarxa, bloqueig, URL canviada): la llegenda diu "Source unknown" amb l'atribució genèrica de Mapterhorn, i la capa no es bloqueja mai.
- Arxiu regional de Mapterhorn o tessel·la DEM que falta a la construcció: es torna a la tessel·la del planeta (z12) sobreescalada, com fa `dem-source`. Un error de xarxa o un 5xx a la construcció NO cau al fallback: la construcció s'atura i no escriu cap tessel·la plana de mentida.
- Fora de la cobertura precalculada (res més enllà de les regions construïdes, o l'arxiu regional de pendent respon 404): la capa no pinta res i la llegenda diu "No slope data here yet". Cap text no diu ni suggereix que no hi hagi pendent o que sigui segur.
- Tessel·la de classe absent dins una regió construïda: vol dir que el DEM no hi té dades (mar, buit); es tracta com a fora de cobertura. Una tessel·la sense cap píxel de 30° o més existeix i és gairebé buida (uns centenars de bytes), perquè "pla" i "sense dades" no es confonguin.
- Mapterhorn ha actualitzat les dades després de la construcció: el pendent pintat és el de la data de construcció i la lectura puntual (que llegeix el DEM en viu) pot dir una classe diferent en aquell punt. El manifest de cada arxiu desa les versions (ETags) de les fonts, i tornar a construir ho corregeix. No es detecta automàticament en aquesta feature.
- Canvi de llindars de classe, de fórmula de Horn o de colors: les classes són a la tessel·la, així que cal reconstruir (el manifest desa un resum del codi i dels llindars; un canvi força la reconstrucció). Els colors no: es posen al client amb els tokens.
- Vista allunyada: per sota de Zmin la capa s'amaga i apareix "Zoom in to see slope"; mai es mostra un pendent suavitzat que pugui amagar cares dretes. Entre Zmin i z13, cada píxel de la tessel·la precalculada és la classe més alta dels píxels z13 que conté (màxim 2x2 recursiu), sense fer mitjana del DEM.
- Desenvolupament sense dades: si la carpeta de dades de l'entorn no existeix o és buida, `pnpm dev` funciona i la capa diu "No slope data here yet" a tot arreu; no és un error.
- Zoom mínima del mapa: no es pot allunyar més enllà d'uns z5 (`minZoom` del mapa), de manera que no es veu el globus, però sí tots els Pirineus o els Alps per anar d'una regió a l'altra. Un enllaç directe (`#map=...`) o una vista desada per sota d'aquesta zoom es retalla a la zoom mínima del mapa, sense error. La zoom mínima de la capa de pendent (Zmin) és més alta.
- Vores de tessel·la: el pendent no pot mostrar línies ni costures visibles entre tessel·les. A la construcció cada tessel·la z13 rep la vora d'1 píxel de les veïnes (`padElevation`); si una veïna falta de veritat (vora del món, buit del DEM) es repeteix el píxel de vora, i qualsevol altre cas és un error de construcció.
- Zones planes o mar: sense pintar, sense errors.
- Latitud alta (Escandinàvia): la mida del píxel canvia amb la latitud i el càlcul ho ha de tenir en compte.
- Xarxa lenta o tessel·la que falla: el mapa segueix funcionant i la tessel·la queda buida.
- `prefers-reduced-motion`: cap animació en activar la capa.

## Requirements _(mandatory)_

### Functional Requirements

Definicions. **Zoom de càlcul (Zc)**: la zoom de la tessel·la DEM sobre la qual la construcció calcula el pendent. És z13, decidida a T011 (decisió 8). **Zoom base de la piràmide (Zp)**: el nivell més baix que la construcció escriu (proposta z8). **Zoom mínima de la capa (Zmin)**: la zoom per sota de la qual la capa s'amaga; Zmin >= Zp, i ja no la limita el cost al client (decisió 9). **La vista**: el punt central del llenç del mapa. **Regió**: una tessel·la z6, la unitat dels arxius de Mapterhorn (`6-X-Y.pmtiles`) i dels nostres (`slope-6-X-Y.pmtiles`). Les zooms són zooms de tessel·la de 512 px.

- **FR-001**: El mapa MUST mostrar el relleu 3D de tot Europa a partir d'un model d'elevació obert (Mapterhorn, PMTiles, codificació Terrarium).
- **FR-002** (canviat, decisió 9): El pendent MUST calcular-se fora de línia, una vegada per regió, amb el mateix codi d'Ubac que fa servir la lectura puntual (`slopeDegreesPadded` amb la vora de veïnes de `padElevation`, i `slopeClass` per als llindars). El navegador MUST NOT calcular el pendent de la capa a partir del DEM, i el projecte no té servidor de tessel·les.
- **FR-003**: La capa MUST pintar quatre classes: 30–35°, 35–40°, 40–45° i ≥45°, amb els colors `risc` de `@ubac/design-tokens`. Per sota de 30° no es pinta res. El color el posa el client a partir de la classe, de manera que els tokens segueixen sent l'única font dels colors (FR-018).
- **FR-004**: L'usuari MUST poder activar i desactivar la capa amb un control accessible (teclat, lector de pantalla, 48 px).
- **FR-005**: El sistema MUST recordar l'estat de la capa entre sessions (localStorage).
- **FR-006**: La llegenda MUST indicar la font (Mapterhorn) i el text "Slope is not avalanche danger."
- **FR-007**: En tocar un punt, el sistema MUST mostrar altitud i pendent (US2).
- **FR-008** (canviat): La construcció MUST usar la millor dada oberta que hi hagi a cada lloc: per a cada tessel·la z13, la tessel·la de l'arxiu regional de Mapterhorn (`https://download.mapterhorn.com/6-X-Y.pmtiles`, `X = x >> (z - 6)`, `Y = y >> (z - 6)`), i la tessel·la z12 de `planet.pmtiles` sobreescalada si l'arxiu o la tessel·la no hi són (la lògica de `dem-source`, T012). La lectura puntual MUST llegir la mateixa dada amb la mateixa lògica. Mapterhorn és l'única font de DEM fins al pla B de Catalunya (FR-021).
- **FR-009**: La zoom de càlcul del pendent MUST ser z13, constant per a tot Europa (T011, decisió 8). No es calcula amb dades més fines que z13.
- **FR-010** (canviat): La construcció MUST escriure els nivells z12 fins a Zp amb la classe més alta: cada píxel d'una tessel·la de nivell n és el màxim de classe dels 2x2 píxels corresponents del nivell n+1. El DEM no es redueix abans de calcular. Cap text de la interfície no pot dir "conservative" ni res que suggereixi que és la banda segura.
- **FR-011**: La llegenda MUST mostrar la font i la resolució de la vista actual, calculades al centre de la vista amb les tessel·les de cobertura de Mapterhorn i `attribution.json` (una baixada per sessió). L'atribució del mapa MUST citar la font i la llicència correctes de cada font en ús, i les dades derivades hi MUST mantenir el crèdit de cada font (FR-020). Si la cobertura o `attribution.json` fallen, la llegenda MUST dir "Source unknown" amb l'atribució genèrica de Mapterhorn, i la capa no es bloqueja. Són crides noves a tercers (Mapterhorn, el mateix servei que el DEM); la constitució VI ho permet i aquest requisit en dona el motiu.
- **FR-012**: La llegenda MUST mantenir "Slope is not avalanche danger." i MUST dir que les cares dretes i curtes poden llegir-se més planes on la dada és gruixuda, i que el pendent es calcula sobre trams d'uns 7 m.
- **FR-013** (canviat): Per sota de Zmin la capa MUST estar amagada i la interfície MUST mostrar "Zoom in to see slope". Fora de la cobertura precalculada la capa MUST estar buida i la interfície MUST mostrar "No slope data here yet" (FR-019). El sistema MUST NOT mostrar mai un pendent suavitzat o reduït que pugui amagar cares dretes.
- **FR-014**: El mapa MUST tenir una zoom mínima pròpia (`minZoom`, 5; confirmat per l'Alex el 2026-12-17). L'usuari no pot allunyar-se per sota, i un enllaç directe o una vista desada per sota es retalla a aquesta zoom. La capa de pendent continua amagada per sota de Zmin amb "Zoom in to see slope".
- **FR-015** (nou): Hi MUST haver un script de construcció en TypeScript sobre node (sense Python), que reutilitza `packages/map-engine` perquè les classes siguin les de la lectura puntual. Per a cada regió llegeix els arxius de Mapterhorn sencers (una baixada, a la memòria cau local, mai tessel·la a tessel·la a l'endpoint) i escriu un arxiu PMTiles de classes. MUST ser repetible (mateixes entrades, mateix codi i mateixa versió de node donen el mateix arxiu, byte per byte; la versió de node es fixa a `.nvmrc` i es desa al manifest, perquè la sortida del deflate de zlib depèn de la versió) i incremental per regió: si les versions de les fonts (ETag de l'arxiu regional i del planeta, quan s'hi llegeix), el resum del codi i dels llindars i la caixa de la regió no han canviat, la regió no es torna a baixar ni a construir. Cada arxiu MUST dur un manifest amb les versions de les fonts, la data i el resum del codi. Regions primer: Pirineus i Alps. La construcció MUST fallar en un error de xarxa, de lectura o de format, i MUST NOT escriure mai una tessel·la plana en lloc d'una de fallida.
- **FR-016** (nou): Les tessel·les de classe MUST ser PNG amb paleta de 4 bits de 512 px (índex 0 = menys de 30°, 1 a 4 = les quatre classes), dins un PMTiles per regió, amb nivells de Zp a z13. Mesures de T014: 37 a 63 KB per tessel·la contra 41 a 71 KB del WebP sense pèrdua, i 1 ms més de descodificació del PNG; es tria el PNG per la mida i perquè el node l'escriu sense cap llibreria d'imatges.
- **FR-017** (nou): De moment els arxius MUST viure en una carpeta de dades fora del repositori, al portàtil de l'Alex, indicada per la variable d'entorn `UBAC_SLOPE_DIR`. `pnpm dev` MUST servir-los amb peticions de rang, i el client MUST llegir-los d'una URL base configurable (`VITE_SLOPE_BASE_URL`, per defecte la del servidor local) perquè canviar a R2 sigui només canviar la URL. L'allotjament a Cloudflare R2 queda diferit fins al desplegament (T034).
- **FR-018** (nou): El client MUST llegir les tessel·les de classe amb un protocol propi de MapLibre i posar-hi els colors dels tokens `risc`; la capa continua sent un `raster` normal sobre el relleu.
- **FR-019** (nou): El client MUST saber si la vista és dins la cobertura precalculada, i fora MUST mostrar "No slope data here yet" sense errors de consola. La cobertura es comprova al centre i als quatre cantons de la vista; si algun dels cinc punts és fora, el missatge es mostra (a la vora d'una regió, mitja pantalla sense pintar no es pot llegir com a terreny pla; constitució I). Una tessel·la plana existent no mostra el missatge.
- **FR-020** (nou): Cada arxiu MUST dur a les metadades de PMTiles les fonts i llicències que hi apliquen (de l'`attribution.json` de Mapterhorn a la data de construcció), perquè les dades derivades no perdin el crèdit. La llegenda i l'atribució del mapa segueixen la regla de FR-011. Abans de publicar res fora del portàtil (T034), es revisa la llicència de cada font.
- **FR-021** (nou): El pla B de Catalunya (ICGC 5 m, T020) MUST ser una font més del mateix pipeline de construcció, no un segon pipeline. Com que la lectura puntual ha de llegir el mateix DEM que la construcció (FR-022), el pipeline també hi publica les tessel·les DEM Terrarium z13 de Catalunya.
- **FR-022** (nou): La lectura puntual MUST seguir llegint una tessel·la DEM z13 (amb les vores de veïnes) per mostrar els graus exactes, amb `dem-source`, i la seva classe MUST ser idèntica a la de la tessel·la de classe z13 al mateix píxel (vegeu SC-009).
- **FR-023** (nou): El codi del càlcul de pendent al client que ja no es fa servir (protocol de càlcul, pool de workers, worker, la part de càlcul de `core.ts`) MUST eliminar-se (T033). Es conserven els mòduls purs que fan servir la construcció i la lectura puntual.

### Key Entities

- **Tessel·la d'elevació**: imatge Terrarium de 512 px, z/x/y; elevació = R·256 + G + B/256 − 32768.
- **Tessel·la de classe**: PNG de paleta de 4 bits de 512 px, un índex de classe per píxel (0 a 4), z/x/y dins l'arxiu de la regió. El color es posa al client.
- **Arxiu de regió**: `slope-6-X-Y.pmtiles` amb els nivells de Zp a z13 d'una regió z6, més el seu manifest.
- **Manifest**: JSON amb la regió, la caixa, les versions de les fonts (ETag), el resum del codi i dels llindars, la data i el nombre de tessel·les. Va dins les metadades de l'arxiu i també al costat.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001** (canviat): El client paga una petició i menys de 4 ms al fil principal per tessel·la de pendent (canvi de paleta i traspàs a MapLibre; la descodificació del PNG la fa el navegador fora del fil). T014 va mesurar només la descodificació d'imatge amb `createImageBitmap` (2 a 5 ms, a z12, no la pujada a GPU ni el canvi de paleta); T019 mesura el mateix més el canvi de paleta, i diu apart la pujada a GPU. Mesurat a l'escriptori i al mòbil emulat a T019. Avui el càlcul triga uns 20 ms per tessel·la; això desapareix.
- **SC-002**: El pendent difereix menys de 3° del d'un mapa oficial en 5 punts de control dels Pirineus. Es torna a mesurar amb les tessel·les de classe precalculades (T018), amb almenys 40 punts més triats sense mirar la classe de la referència; la classe de la tessel·la ha de coincidir amb la del pendent calculat al punt de referència amb la mateixa tolerància. Amb les dades de z12 no passa (Pedraforca, +4,0°; vegeu `validation.md`), i T010 (issue #9) es queda obert fins que passi.
- **SC-003**: El JS de l'app es manté per sota del pressupost (420 KB gzip), i després de T033 baixa perquè el càlcul del client desapareix.
- **SC-004**: Zero errors de consola en les proves e2e amb la capa activa, també fora de la cobertura.
- **SC-005**: La tria de zoom de càlcul (T011) es va fer amb una referència de la mateixa resolució i origen que la dada, amb almenys 40 punts triats sense mirar la classe de la referència, i el resultat és a `validation.md`.
- **SC-006** (canviat): Una tessel·la de pendent pesa de 37 a 63 KB (mesura de T014 en un bloc d'Aneto; ordre de magnitud, no límit) i es baixa amb una petició, a qualsevol zoom entre Zmin i 16. Una pantalla de mòbil de 6 tessel·les són uns 0,3 a 0,4 MB. T019 ho mesura amb les dades reals de les dues regions.
- **SC-007** (nou, pipeline de construcció): `pnpm slope:build --region pyrenees` (i `alps`) construeix l'arxiu de la regió. Una segona execució sense canvis no baixa ni construeix res i deixa l'arxiu idèntic byte per byte (amb la versió de node del manifest; una altra versió dóna les mateixes classes però pot donar bytes diferents, i el test compara classes, no bytes, entre versions); si canvia l'ETag d'una font, només es reconstrueix aquella regió; si falla una lectura, acaba amb error i no deixa cap arxiu parcial al lloc de l'arxiu anterior. Els tests unitaris del pipeline corren sense xarxa. Les mides finals es registren a `validation.md` (estimació de T014, ordre de magnitud: Pirineus uns 190 MB, Alps uns 1,7 GB).
- **SC-008** (nou, fixture): Un arxiu PMTiles de prova, comès al repositori, de menys de 500 KB i d'una desena de tessel·les com a màxim (una tessel·la z13 i els seus pares fins a Zp, més una tessel·la buida), permet que CI i l'e2e corrin sense les dades del portàtil. Un test unitari falla si l'arxiu passa del límit. Un script (`pnpm slope:fixture`) el torna a generar des de la construcció, amb la comanda documentada a la carpeta.
- **SC-009** (nou, paritat entre la fitxa i la tessel·la): a) test unitari: per a una graella DEM de prova (pla, canal, vores amb veïna i sense), `readPixel` i `buildClassTile` donen la mateixa classe a tots els píxels de la tessel·la, incloent-hi la vora i els valors exactament als llindars (30, 35, 40, 45); b) test de la construcció: el nivell n és el màxim 2x2 del nivell n+1 a tots els píxels; c) e2e amb l'arxiu de prova: en almenys 5 píxels fixos de la tessel·la z13 (un per classe i un de pla), la fitxa llegeix els graus del DEM en viu i `slopeClass` dóna la classe que la tessel·la de classe té en aquell píxel; d) a zoom menor que 13, la classe de la fitxa és menor o igual que la pintada.

## Decisions (2026-12-17)

Preses per l'Alex amb l'evidència de `research-hires.md` i `validation.md`.

1. **Fidelitat**: el pendent ha de ser molt fidel, amb la millor dada oberta a tot Europa on existeixi, no només a Catalunya.
2. **Font**: llegir els arxius regionals de Mapterhorn (`6-X-Y.pmtiles`) per a zoom 13 o més. `planet.pmtiles` (z12) és la reserva on no hi ha arxiu o tessel·la. Sense allotjament propi de moment.
3. **Catalunya**: hem demanat a Mapterhorn el model ICGC de 5 m (issue 395). Si no es mou en unes poques setmanes, construirem les nostres tessel·les catalanes (T020, diferida i condicionada a aquest issue).
4. **(Superada en part per la decisió 9: el motiu de Zmin, el cost de les tessel·les DEM filles, ja no val; la resta es manté.) Vista allunyada: decidit mostrar el pendent només on pot ser fidel.** Per sota de Zmin la capa s'amaga i la interfície diu "Zoom in to see slope"; mai no es mostra un pendent suavitzat que pugui amagar cares dretes. Es descarta mantenir la capa a totes les zooms. Entre Zmin i Zc es pinta la classe més alta de cada píxel de sortida, sense reduir el DEM. Text de la llegenda: "Steepest class in each pixel when zoomed out". Mai "conservative" ni paraules de banda segura. Motiu: reduir el DEM fa desaparèixer el 69 a 74 % de les cel·les 45+ a z10 en un model sobre l'ICGC; la classe màxima no en perd cap, però pinta 1,7 vegades l'àrea real a z12 i 3,1 a 3,6 a z10, i la llegenda ho diu. Motiu de Zmin: calcular a la resolució fina costa 4^n tessel·les DEM. Ordres de magnitud, no mesures: amb Zc = z14, una tessel·la de pendent a z12 vol 16 tessel·les DEM (uns 2,5 MB), a z10 256 (uns 46 MB i uns 10 s de CPU), a z8 4.096 (uns 740 MB); amb Zc = z13, 4, 64 i 1.024. Zmin (probablement 11 o 12) i el màxim de tessel·les filles es fixen per mesura a T014.
5. **Zoom mínima del mapa (es manté: z5, confirmada per l'Alex el 2026-12-17; Zmin de la capa passa a la decisió 11)**: el mapa no es pot allunyar més enllà d'uns z5, així que no es veu el globus però sí tots els Pirineus o els Alps. Dues zooms diferents: la del mapa (uns z5) i la de la capa de pendent (Zmin, 10 provisional). Zmin la fixa T026; el `minZoom` del mapa ja és 5.
6. **Llegenda i atribució**: font i resolució de la vista actual, amb les tessel·les de cobertura i `attribution.json` de Mapterhorn, atribució correcta per font, "Slope is not avalanche danger.", el missatge "Zoom in to see slope" i l'avís que les cares curtes i dretes poden llegir-se més planes on la dada és gruixuda.
7. **Pregunta oberta, primera tasca (T011), resolta a la decisió 8**: calcular a z13 o a z14, constant o per regió. L'evidència és mixta: z14 guanya a Suïssa i al terreny trencat de Catalunya; a Aragó i als Pirineus francesos l'error puja de z13 a z14; a Catalunya llisa la cua 45+ és pitjor a z14 (error màxim 17,2° contra 12,4° a z12, tot i que l'error mitjà millora: -3,1° contra -4,9°). Es mesura contra una referència adequada abans de publicar, i les tasques d'implementació en depenen.

8. **Zc = z13 a tot arreu (T011, l'Alex, 2026-12-18)**: el color del pendent vol dir el pendent sobre trams d'uns 7 m (la cel·la de z13, finestra de Horn de 21 m), l'escala de 5 m de T010 i SC-002. Motiu: les cares curtes i dretes no s'han d'alisar, i z12 (cel·la de 14 m) en llegeix una classe per sota en 64 de 251 punts pintats contra 33 a z13. Sense taula per regió. Amb vista allunyada, les tessel·les DEM filles per tessel·la de pendent són 4, 16 i 64 a z12, z11 i z10. Mesures i les dues branques d'escala a `validation.md`. La llegenda diu que el pendent es calcula sobre trams d'uns 7 m.

9. **Pendent precomputat fora de línia, opció B (T014, l'Alex, 2026-12-18)**: tot el pendent es calcula una vegada, fora de línia, i el navegador deixa de calcular pendent a partir del DEM per a la capa. Motiu (mesures de T014): el client llegeix una petició de 48 a 63 KB i triga de 2 a 5 ms a descodificar, contra 14 a 98 peticions, 2 a 15 MB i de 0,18 a 6,4 s de CPU per tessel·la amb el càlcul al navegador, i la càrrega sobre l'endpoint gratuït de Mapterhorn baixa d'uns 12 a 184 MB per pantalla a una baixada única en construir. Això substitueix la part de la decisió 4 que fixava Zmin pel cost al client i les tessel·les filles; la regla de la classe més alta i la llegenda es mantenen.
10. **Com es construeix i on viu (2026-12-18)**: a) un script de construcció en TypeScript, que reutilitza `packages/map-engine`, calcula les classes a z13 de Mapterhorn amb el codi exacte d'Ubac, escriu PNG de paleta de 4 bits en un PMTiles per regió i construeix els nivells baixos de la piràmide amb la classe més alta; b) Pirineus i Alps primer; c) repetible, incremental per regió, amb les versions de les fonts (ETag) al manifest; d) de moment les dades són en una carpeta fora del repositori al portàtil de l'Alex (`UBAC_SLOPE_DIR`) i `pnpm dev` les serveix amb peticions de rang; e) CI i e2e fan servir un arxiu de prova petit i comès; f) l'allotjament a Cloudflare R2 (nivell gratuït, sense cost de sortida, peticions de rang), amb CORS i potser Cloudflare Pages, és una tasca diferida per al desplegament (T034); g) fora de la cobertura el mapa diu "No slope data here yet"; h) la lectura puntual segueix llegint una tessel·la DEM per als graus exactes, amb `dem-source`, i la seva classe ha de coincidir amb la de la tessel·la; i) l'atribució de les dades derivades manté el crèdit de cada font; j) el pla B de Catalunya (T020) és una font més del pipeline.
11. **Proposta per a Zmin, la piràmide i el `minZoom` del mapa (pendent de confirmar per l'Alex)**: a) la piràmide es construeix fins a **z8** (Zp = 8): els nivells z8 i z9 afegeixen menys d'un 1 % a la mida; per sota de z8 (z7, z6) la fidelitat del màxim de classe empitjora encara més i no hi ha cap model que la sostingui (cada arxiu de regió z6 podria contenir z7 i z6, però no hi aporten res que valgui la pena); b) la **Zmin provisional de la capa és 10**, el nivell més baix on hi ha un model de fidelitat (el màxim de classe pinta 3,1 a 3,6 vegades l'àrea 45+ real a z10, sobre un model de l'ICGC; no mesurat per sota); com que Zmin és una constant del client, baixar-la fins a Zp no obliga a reconstruir; c) **T026** mesura, sobre les tessel·les reals dels Pirineus i els Alps, la sobrepintada per classe a z8 a z12 i la mida, i l'Alex tria Zmin amb aquestes xifres (si a z8 queda per sota de 4 vegades, Zmin = 8; el llindar és una proposta); d) el **`minZoom` del mapa és 5**, ja confirmat per l'Alex el 2026-12-17 (T021, sense canvis, independent de Zmin i de la piràmide). Zmin 10 i Zp 8 queden provisionals fins a T026. Motiu de no baixar Zmin per defecte: sobre la fidelitat, que és ara l'únic límit, només hi ha mesura a z10 i a z12.

## Assumptions

- L'arxiu `planet.pmtiles` i els arxius regionals `6-X-Y.pmtiles` de Mapterhorn són accessibles amb CORS des del navegador. Mapterhorn permet l'ús comercial, la memòria cau i l'allotjament propi (https://mapterhorn.com/faq).
- Mapterhorn no fa servir el LiDAR 5 m de l'ICGC; a Catalunya serveix MDT02 i MDT05 del CNIG. Hem demanat que l'afegeixin (https://github.com/mapterhorn/mapterhorn/issues/395).
- Andorra es tracta com a no verificada: no hi ha cap DEM obert oficial per comparar.
- Els colors `risc` són provisionals fins a validar-los amb esquiadors.
- Mapterhorn no avisa quan canvia una font; el pipeline es basa en l'ETag del fitxer HTTP de cada arxiu regional, que canvia amb qualsevol tessel·la de la regió. És una granularitat gruixuda i prou: el cost d'una reconstrucció és de minuts a una hora (estimació de T014: uns 2,5 min Pirineus i uns 23 min Alps en un fil, sense baixada).
- La mida dels arxius regionals de Mapterhorn no està mesurada; la construcció els baixa sencers a la memòria cau local. La baixada estimada és d'uns 0,8 GB (Pirineus) i 7,3 GB (Alps) a T014 i es comprova a T025.
- Les dades precalculades només existeixen al portàtil de l'Alex fins a T034: ningú més no pot veure la capa en local sense generar-les amb el pipeline o fer servir l'arxiu de prova.
- La llicència de redistribuir pendent derivat de cada font no s'ha revisat; es revisa abans de publicar (T034). La FAQ de Mapterhorn permet l'ús comercial i l'allotjament propi.
- El nivell gratuït de Cloudflare R2 (10 GB d'emmagatzematge i sense cost de sortida, segons el proveïdor) cobreix els uns 2 GB de Pirineus i Alps; es confirma a T034, no s'ha verificat aquí.
