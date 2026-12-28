# Pla: mapa d'hivern dibuixat

Spec: [spec.md](spec.md). Cap dependència nova al navegador. El programa de dades fa servir Python amb `rasterio`, `numpy` i `pmtiles` (aquest últim, nou), amb `uv run --with`.

## Recomanació

Dibuixar al navegador, tessel·la a tessel·la, a partir del relleu que el mapa ja llegeix, en un worker amb el mateix codi que avui pinta el pendent. Els boscos i l'aigua arriben en un arxiu PMTiles petit fet abans. Primer PR: neu i roca, sense boscos.

## Peces que ja hi ha

| Peça | Què fa avui | Aquí |
|---|---|---|
| `reliefImage` de `protocols.ts` | Dona el relleu d'una tessel·la qualsevol, amb les lectures i la memòria del mapa. Les corbes de nivell el fan servir | Entrada del dibuix, la tessel·la i les quatre veïnes |
| `slope/paint-worker.ts` | Descodifica relleu, guarda 12 tessel·les i torna un PNG | Hi entra un segon tipus de feina. És la manera que gasta menys JS |
| `slope/pad.ts`, `slopeDegreesPadded` | Vora de les veïnes, pendent i direcció | Pendent per a la roca i normal per a la llum |
| `layers/aerial-layer.ts` | Capa ràster afegida en triar la vista, amb l'aigua del mapa base a sota | Mateix patró, però per sota de la trama de glacera |
| `worker-jobs.ts` | Missatges amb cancel·lació | Tal com és |
| Pintor del filtre (`filter-painter.ts`, WebGL2) | Pinta una tessel·la a la GPU | No es reaprofita: els shaders són del filtre, el seu worker fa 7,07 KB i no es pot provar amb proves unitàries |
| Vista «Sun» (`sun-layer.ts`) | Imatges grans sobre el relleu | No: són per a una ombra que creua tessel·les |

## Al navegador o imatges fetes abans

Mides mesurades el 2026-12-27 pintant nou tessel·les de 512 px amb l'algorisme de la prova a l'Aneto i a Chamonix, z13 i z14, en WebP de qualitat 80: 47,1, 45,3, 51,9 i 31,5 KB de mitjana. Es pren 44 KB. Les tessel·les de relleu d'aquests llocs fan de 150 a 161 KB.

Els requadres del pendent (`packages/slope-build`) tenen 10.240 tessel·les z13 als Pirineus i 55.296 als Alps: 65.536.

| Piràmide des de z9 | Tessel·les | Mida (estimada) | Pirineus | Alps |
|---|---:|---:|---:|---:|
| fins a z13 | 87.296 | 3,9 GB | 0,6 GB | 3,3 GB |
| fins a z14 | 349.440 (262.144 a z14) | 15,7 GB | 2,5 GB | 13,2 GB |
| fins a z15 | 1.398.016 | 63 GB | 9,8 GB | 53 GB |

Per fer-les fins a z14 caldria baixar 262.144 tessel·les de relleu de 156 KB: uns 42 GB. A [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) (0,0185 $ per GB i mes des del 2027, 10 GB de franc) guardar-les costaria uns 0,10 $ al mes fins a z14 i 1 $ fins a z15: el cost no és el problema.

| | Al navegador | Imatges fetes abans |
|---|---|---|
| Baixada de més per pantalla (unes 20 tessel·les, estimat) | Boscos: 0,15 MB. Relleu: el que el mapa ja té, més veïnes a les vores | Uns 0,9 MB |
| JS | Uns 3,8 KB (estimat) | Menys d'1 KB (estimat) |
| Canviar l'aspecte | Un PR | Refer i tornar a pujar 16 GB des de l'ordinador de l'Alex |
| Qualitat | La que dona una tessel·la i les veïnes | Qualsevol efecte |
| Allotjament | El dels boscos | Depèn de #66 |

Es recomana el navegador. Les imatges fetes abans queden com a sortida si el JS no hi cap o si el mòbil és massa lent.

També s'ha descartat fer-ho només amb capes de MapLibre (ombrejat blanc, bosc ràster i roca treta de l'arxiu de pendent, classe de 45°): gasta uns 1,5 KB (estimat), però la roca surt a blocs i sense textura.

## JS

`main` mesurat: 494,2 KB dels 500 (un `dist` d'una altra branca del mateix dia en dona 494,4). Queden 5,6 a 5,8 KB. El límit compta tots els `.js`, també els que es carreguen després i els workers, i no s'apuja.

Estimació, a partir de peces semblants ja construïdes (`sun-layer` 3,46 KB, `clip-worker-entry` 0,67 KB, `paint-worker-entry` 4,21 KB):

| Part | KB |
|---|---:|
| Capa i lectura, en un tros carregat en triar la vista | 1,2 |
| Pintat, dins del worker del pendent | 1,3 |
| Vista, icona, llegenda i textos | 1,0 |
| Lectura de l'arxiu de boscos (PMTiles ja hi és) | 0,3 |
| Total | 3,8 |

Mesurat amb l'esquelet (T001, 2026-12-27): 494,3 KB abans i 495,7 amb la vista, la capa, la feina al worker i una llegenda curta, sense el pintat. La funció acabada hi cap. Amb el pintat i la feina al worker (T003): 497,5 KB. Amb la llegenda i els seus estats (T004): 497,8 KB. Amb les correccions de la revisió (mínim de roca, targeta del punt i cua del worker): 498,2 KB, i queden 1,8 KB. Amb els boscos (T009 i T010): 499,2 KB. Amb la mesura del fil principal (T006): 499,3 KB, i queden 0,7 KB. Després d'ajuntar els workers en un fitxer (#339) i amb la cua a la pàgina: 489,3 KB sense boscos i 490,3 KB amb boscos. Amb les correccions de la revisió dels boscos: 490,9 KB (2026-12-28).

El marge és just i la primera tasca el mesura. Un worker nou que tornés a portar la descodificació o PMTiles se'l menjaria. Si no hi cap, es para i decideix l'Alex: retallar JS en un altre lloc o passar a imatges fetes abans.

## Com es pinta

Funció pura a `packages/map-engine/src/winter/paint.ts`: altures amb vora, mida de píxel, posició de la tessel·la i bosc, i en surt RGBA.

- **Llum**: normal del terreny contra un sol fix (135°, 38°). Neu entre un blau d'ombra i un blanc fred.
- **Roca**: a partir d'uns 47° amb soroll a la vora, com a `winter.py`, i un mínim des dels 45° (vegeu «Roca: el mínim a 45°»).
- **Bosc** (segon PR): de l'arxiu, amb la vora trencada pel mateix soroll. L'aigua és la del mapa base.
- **Colors**: entrada `hivern` a `design-tokens`.

### Costures i soroll

La prova fa servir desenfocaments de fins a 60 píxels i soroll aleatori sobre tota la imatge, i cap dels dos serveix per tessel·les.

- El pendent llegeix un píxel de les quatre veïnes, com el pendent d'ara. Una veïna que falla fa fallar la tessel·la.
- El soroll és una funció de la posició al món: un enreixat fix de coordenades Mercator (cel·les d'uns 5 i 20 m) i una funció hash amb enters. Cada octava s'apaga quan la seva cel·la fa menys de dos píxels, de manera que de lluny queda la mitjana.
- Les clotes més fosques (radis de 30, 100 i 300 m) i la rugositat de la roca (15 m) són al primer PR: cada mostra surt del píxel només en horitzontal o en vertical, i per això en té prou amb les quatre veïnes dels costats. Sense elles el dibuix quedava lluny de la prova.
- L'arxiu de boscos porta un píxel de més a cada costat (514 px), i no cal llegir les veïnes.

### Zooms

Tessel·les de 512 px, del 9 al 15. Cada zoom llegeix el relleu del mateix zoom: de 7 m per píxel a z13 i 1,7 m a z15 (latitud 43°). Sota el 9 no es pinta.

#### Roca: el mínim a 45°

El terreny de 45° o més ensenya roca a tots els zooms, digui el que digui el soroll, amb una cobertura mínima de 0,46. A sobre hi sumen el pendent, el gra i les costelles del relleu, perquè no sigui un sol to, i als 5 graus d'abans el soroll la va fent entrar. El pendent és el de l'aplicació (vista «Slope» i targeta del punt), que surt del relleu z13: per damunt de z13 el relleu fi pot ser més llis que aquest, i cada tessel·la llegeix també la z13 de sobre i les veïnes que calen. Per sota de z13 diu on hi ha roca la classe de 45° dels arxius de pendent, que guarda la més alta de cada píxel.

Mesurat el 2026-12-28 amb relleu real a l'Aneto i a Chamonix, contra el pendent de l'aplicació (no contra la nostra roca de z13, que era la referència d'abans i no ensenyava el que faltava a z13 mateix). Part del terreny de 45° o més sense gens de roca (Aneto, Chamonix):

| Zoom | Abans del mínim | Ara |
|---|---|---|
| 9 a 12 | 0 %, 0 % | 0 %, 0 % |
| 13 | 26 %, 20 % | 0 %, 0 % |
| 14 | 23 %, 19 % | 0 %, 0 % |
| 15 | 27 %, 22 % | 0 %, 0 % |

A z15, on el relleu fi diu menys de 45° i el pendent de l'aplicació en diu més, queda una franja grisa al voltant de les parets.

La roca de lluny ocupa més que de prop. Cobertura mitjana sobre el mateix terreny, respecte de z13 (Aneto, Chamonix): 1,07 i 1,06 a z12, 1,37 i 1,22 a z11, 1,87 i 1,45 a z10, 2,68 i 1,73 a z9.

Del terreny de 45° o més, a z12 i a z11 no se'n perd res: 0 % sense roca a l'Aneto i a Chamonix (taula de dalt). No s'ha mesurat la roca que el soroll fa sortir a z13 per sota dels 45°.

## Fil principal i lectures

Mesurat el 2026-12-28 amb `perf.spec.ts` (`winter screen`) a l'ordinador, a Aneto, contra Mapterhorn real i els arxius de prova. Passar una tessel·la al worker (`ubac:winter-hand-over`): 0,1 ms de mediana, 0,4 ms de pitjor a l'escriptori i 0,9 ms amb la CPU frenada 4x. No compta la lectura del relleu ni la pujada de la textura.

Peticions a Mapterhorn per pantalla en repòs, en «Relief» i en «Winter»:

| Zoom | Escriptori | Mòbil (emulat) |
|---|---|---|
| 12 | 31 i 28 | 19 i 19 |
| 13 | 28 i 29 | 17 i 19 |
| 15 | 59 i 83 | 36 i 40 |

Són una sola passada i inclouen l'índex dels arxius. A z12 i z13 el que es dibuixa és poc (els arxius de prova cobreixen 2 o 3 tessel·les), de manera que les lectures de més amb els arxius sencers encara no estan mesurades a aquests zooms. A z15 són 24 de més a l'escriptori: les veïnes i el relleu z13.

## Memòria del worker

Les tessel·les d'hivern es llegeixen de sis en sis (`WINTER_TILES_AT_ONCE`) i el worker les pinta d'una en una. El torn s'espera a la pàgina, abans de llegir res, i cada una guarda la plaça fins que té la imatge. La que es pinta en descodifica sis (cinc de relleu i una de bosc), o fins a onze per damunt de z13, on també llegeix el relleu z13, i el worker en guarda com a molt 12 d'1 MB.

Bytes que esperen, amb 16 tessel·les demanades alhora. Abans de la cua a la pàgina (abf89b6) es llegien de cop 80 imatges de relleu a z12 i z13 i 116 a z15; ara 30, 30 i 45. Les que fan cua a la pàgina no en tenen cap. Les cinc que esperen dins del worker en tenen 25 a z13 (uns 3,9 MB a 156 KB cada una, 25 MB on no hi ha relleu fi) i uns 37 a z15 (5,8 i 37 MB). Abans eren 75 a z13 (11,7 i 75 MB) i 109 a z15 (17 i 109 MB). Els MB són calculats amb aquestes mides, no mesurats al navegador.

Temps des del clic a «Winter» fins que el mapa queda quiet amb totes les tessel·les (2026-12-28, aquest ordinador amb GPU, 1400 x 800, dades reals, mediana de tres):

| Tessel·les llegides alhora | Aneto en 3D (z13,2, 28 tessel·les) | Chamonix (z14,2, 12 tessel·les) |
|---|---|---|
| Sense cua a la pàgina (abf89b6) | 3,0 s | 2,0 s |
| 3 | 4,0 s | 2,2 s |
| 4 | 4,0 s | 2,0 s |
| 6 | 3,5 s | 1,9 s |

Sis és el més petit dels tres que queda a menys d'un 20 % del temps d'abans. D'una en una trigava de 8,8 a 10,8 s a l'Aneto, amb els boscos.

La taula és sense boscos. Amb boscos, el que pesa és pintar al worker d'una en una: a l'Aneto, les 28 tessel·les hi sumen de 4,0 a 5,0 s (3,3 a 4,2 s sense boscos), d'un total de 5,0 a 6,0 s (4,5 a 5,1 s sense). Són tres passades alternes amb les tessel·les desades al disc, 100 ms d'espera cada una i una altra prova Playwright corrent alhora. Llegir més tessel·les alhora no ho canvia, i llegir el bosc abans o alhora que el relleu no s'ha pogut distingir del soroll. Cal tornar-ho a mesurar amb l'ordinador lliure i al mòbil (T013).

MapLibre llegeix 16 imatges alhora, i el relleu 3D és una d'elles. Cada tessel·la d'hivern demanada n'ocuparia una fins que es pinta, així que la capa suma una plaça per cada una que té pendent. Mentre el mapa es mou MapLibre baixa el límit a 8, i aquest no es pot canviar: llavors el relleu 3D pot haver d'esperar que s'acabin tessel·les d'hivern. No s'ha mesurat al mòbil (T013).

Amb una xarxa lenta no s'ha mesurat. La vista obre un worker propi (`winter`), amb el mateix codi que el del pendent.

## Boscos

`scripts/forest_tiles.py` llegeix per trossos les tessel·les de 3° de WorldCover (sense baixar-les senceres) i escriu `forest-pyrenees.pmtiles` i `forest-alps.pmtiles` a `ubac-data/forest`, amb quatre valors: sense dada, obert, arbres i aigua. Zooms 9 a 12; per sobre s'amplia. A z12 un píxel fa 14 m i l'origen 10 m.

Totes les tessel·les de la zona hi són, també les d'un sol valor: una tessel·la absent vol dir sense dada i no es pinta.

Mesurat el 2026-12-27 sobre una tessel·la z9 a cada lloc (64 tessel·les):

| Zoom | PNG de 2 bits, per tessel·la | WebP sense pèrdua | Bosc |
|---|---:|---:|---:|
| 12, Aneto | 9.250 B | 6.603 B | 47 % |
| 12, Chamonix | 10.122 B | 7.430 B | 41 % |
| 13, Aneto (1 de cada 4) | 5.047 B | 3.356 B | 48 % |
| 13, Chamonix (1 de cada 4) | 5.714 B | 3.911 B | 43 % |

Arxius generats el 2026-12-27 (`forest_tiles.py`, una tessel·la z9 de terreny cada cop, 3 a 10 s cadascuna, uns 20 minuts en total). WebP sense pèrdua:

| Zoom | Pirineus | Alps |
|---|---:|---:|
| 9 | 24 tessel·les, 0,4 MB | 160 tessel·les, 2,7 MB |
| 10 | 80, 1,2 MB | 570, 8,0 MB |
| 11 | 256, 3,0 MB | 2.088, 22,8 MB |
| 12 | 930, 7,3 MB (7.886 B per tessel·la) | 8.050, 59,0 MB (7.324 B per tessel·la) |
| Arxiu | 12,0 MB | 92,4 MB |

En total 104 MB. A z12 els Pirineus surten amb un 50 % d'arbres i un 6 % d'aigua, els Alps amb un 45 % i un 9 %; el 4 % dels Alps sense dada és mar oberta. Les vores de dues tessel·les z12 veïnes coincideixen a totes. Z13 afegiria uns 240 MB i no dona més detall que l'origen.

El programa de dades lliga l'arxiu al pintat així (T009 i T010):

- **Bosc**: el worker llegeix la tessel·la del bosc (z9 a z12; per damunt, el tros de la z12) i la mostreja amb un 3×3 suavitzat, que treu els esglaons a z14 i z15. S'ha provat de torçar-hi les coordenades amb soroll i la vora sortia estripada. Un píxel marcat com a roca per les classes de pendent no rep arbres, i de z13 en amunt la roca del relleu es veu per damunt del bosc. En un píxel marcat o de 45° o més amb arbres, la roca ocupa també el lloc de la neu que quedava: si no, una paret dins del bosc surt més clara que el bosc i sembla una clariana. A l'Aneto i a Chamonix (z11, z13 i z15, pla i 3D, 2026-12-28), la part de neu d'aquests píxels passa d'un 22 a un 43 % a menys de l'1 %, cap no hi perd roca i els que no tenen arbres no canvien.
- **Llacs**: només els del mapa base. Posats costat per costat a l'Aneto, l'aigua de WorldCover semblava neu pàl·lida i se'n deixava de petits; el vel del mapa base els ensenya tots amb la forma clara. El valor d'aigua de l'arxiu no es pinta.
- **Zona**: cal l'arxiu de pendent i el de boscos de la regió. Sense un dels dos la tessel·la no es pinta, i la llegenda diu «Not drawn where slope or forest data is missing.». Si l'arxiu d'una regió falla, les altres es continuen pintant: només falla la tessel·la que cap altra no té.
- **Prova**: `apps/web/e2e/fixtures/forest/` té unes quantes tessel·les reals (46 i 68 KB). Les dels Alps encara no serveixen a l'e2e, perquè no hi ha arxiu de pendent de prova dels Alps.
- **JS**: els boscos hi posen 1,0 KB.

Llicència i crèdit: vegeu la spec. L'arxiu se serveix en local amb el `plugin` que ja serveix els de pendent, i a R2 quan hi hagi #66.

## Cost per tessel·la

- **Fil principal**: demanar el relleu, llegir el bosc, passar els `ArrayBuffer` al worker i rebre el PNG. Estimat per sota d'1 ms. La pujada de la textura és la de qualsevol capa ràster. Es mesura amb `performance.measure`, com `ubac:slope-hand-over`, contra els 4 ms.
- **Worker**: 38 a 43 ms de mediana (pitjor, 80 ms) per a 512 x 512, pintat de 64 tessel·les z13 i z15 reals a Node a l'ordinador, sense descodificar. Codificar el PNG hi suma 3 ms. Aquestes xifres són d'abans del pendent de z13: per damunt de z13 calcular-lo hi suma de 10 a 16 ms (mediana a Node, 2026-12-28). Al mòbil, de tres a cinc vegades més (estimat), per damunt del que es preveia.
- **Xarxa**: les veïnes de les vores de la pantalla són lectures de més. El filtre les evita repintant; aquí es comença sense, i es compten a la primera tasca.

## Pantalla

- `mapViews` guanya `winter`. La capa i la llegenda es carreguen en triar la vista.
- El ràster va per sota de la primera capa de glacera i `glacierHatched` inclou `winter`. L'aigua del mapa base es queda per damunt del dibuix (a «Aerial» passa a sota): així els llacs i la costa no es llegeixen com a neu.

Els arxius de pendent arriben al mar (el requadre dels Alps té les costes de la Ligúria i de l'Adriàtic) i als llacs grans. Mapterhorn dona el mar a 0 m, i el pintat deixa sense pintar el terreny a 0,5 m o menys. Hi cau també terreny per sota del nivell del mar, com el delta del Po.
- La llegenda reaprofita les classes d'ara, `GlacierNote`, `BULLETINS_URL`, `setCredit` i el botó de tornar-ho a provar.
- Zona, al primer PR: la cobertura dels arxius de pendent (`hasClassTile`), sense constants noves. Al segon, l'arxiu de boscos.

## PR

1. **Neu i roca** (revisable en mitja hora): el pintat i les seves proves, la feina al worker, la capa, la vista, la llegenda amb les dues frases i els estats, i les mides de JS i de temps. La llegenda hi diu també «Forests and lakes are not drawn yet.»
2. **Boscos i aigua**: el programa de dades, l'arxiu, la lectura i el crèdit. Treu la frase de dalt.
3. **Detall**: afinar clotes i roca mirant el mapa en 3D, i comparació amb les captures de la prova.

El primer PR porta l'ADR-0007 amb la decisió de dibuixar al navegador.

**Proves**: unitàries per al pintat (dues tessel·les veïnes donen la mateixa vora, el mateix soroll a dos zooms, sense dada no surt blanc, cap color càlid). Al navegador (`winter.spec.ts`), amb un relleu inventat de carenes amb un pendent conegut: vista, estats, frases, 390 px i una prova de captura. Les captures base encara no són fetes: les genera CI.

**Riscos**: el JS, el temps al mòbil i la roca que desapareix de lluny.

**Revisió**: Opus, perquè el dibuix sembla una foto i la llegenda parla de neu.

## No comprovat

Cap mòbil de veritat: ni temps, ni memòria, ni fluïdesa (T013). No s'han fet les captures base a CI. El navegador s'ha provat amb un relleu inventat i els arxius de prova, de manera que no s'ha mirat l'horitzó amb els arxius sencers, ni com es llegeixen els noms sobre relleu real nevat.
