# Pla: estacions de neu

Spec: [spec.md](spec.md). Decisió d'arquitectura: [ADR-0008](../../docs/adr/0008-estacions-de-neu-llegides-pel-navegador.md). Cap dependència nova.

## Peces que ja hi ha

| Peça | Aquí |
|---|---|
| `mapViews` (`views/index.ts`) i `icons.ts` | Una vista i una icona més; l'adreça i el selector en surten sols |
| `AvalancheView` i `RegionCard` | Patró de llegenda amb targeta, i de toc, Enter i Escape |
| `privateFetch`, `whileVisible`, `sharedFor` | Peticions, revisió cada minut i memòria de 30 minuts |
| `mapWorker` i `worker-jobs.ts` | Un nom més per llegir el fitxer francès |
| `setCredit` | Crèdit mentre la vista és activa |
| `formatForecastTime` | Dia i hora |
| `WinterNotes`, al panell d'una línia | Mateix lloc per a les frases d'aquesta vista |

## Dades

Mesurat el 2026-12-28:

| | Météo-France | Meteocat |
|---|---|---|
| Adreça | `https://meteofrance.s3.sbg.io.cloud.ovh.net/data/OBS/NIVOSE/nivo_AAAA.csv.gz` | `https://analisi.transparenciacatalunya.cat/resource/nzvn-apee.json` i `yqwd-vj5e.json` |
| Pes | 375 KB; 2,1 MB obert, 9.895 files | 7 KB i 6 KB comprimits |
| Es pot llegir des del navegador | Sí, `Access-Control-Allow-Origin: *` | Sí, igual |
| Temps | 15 a 45 ms de lectura amb Node | De 0,9 a 1,9 s la resposta de les mesures |

- **Météo-France**: el servidor envia el `.gz` com a fitxer binari, sense `Content-Encoding`; s'obre amb `DecompressionStream('gzip')`. Separador `;`. Les columnes es busquen pel nom a la capçalera: `lat`, `lon`, `geo_id_wmo`, `Altitude`, `name`, `validity_time`, `ht_neige`. Les files **no** van per ordre d'hora: es compara `validity_time`. Una estació pot canviar de nom (7595): la clau és `geo_id_wmo` i el nom, el de l'última mesura.
- **Meteocat**: una petició amb `$select=codi_estacio,data_lectura,valor_lectura`, `$where=codi_variable='38' AND data_lectura > '<fa 48 h>'`, `$order=data_lectura DESC` i `$limit=5000` (avui en són 1.691). `data_lectura` no porta zona: s'hi afegeix la `Z`. Agrupar al servidor va trigar 3,7 s i no estalvia res.
- Els números arriben com a text en totes dues.

## Codi

- `packages/map-engine/src/stations/`: funcions pures amb proves escrites abans. Lectura de cada font cap a un tipus `Station` comú, tria de l'última mesura vàlida, antiguitat (`fresh`, `old`, fora), nom net, estació més propera a un punt de la pantalla i GeoJSON. Les hores (24, 48) i el gruix màxim tenen un sol lloc. La llista de fonts també (FR-014).
- `packages/map-engine/src/layers/stations-layer.ts`: font GeoJSON, una capa `circle` amb tots els punts i una `symbol` amb el número (`ELEVATION_FONT`), per damunt de tot. El número s'amaga si xoca; el punt no. Quan dos números xoquen guanya l'estació més alta.
- `apps/web/src/ui/StationsView.tsx`, `StationCard.tsx`, `StationNotes.tsx` i `useStations.ts`, prims. Es carreguen en triar la vista (`lazyPart`) si això estalvia JS inicial sense canviar el total.
- El toc agafa l'estació més propera a menys de 24 px, per arribar als 48 px de zona tàctil.

## JS

Queden uns 9 KB (490,9 de 500). Estimació: 3 a 4 KB. La primera tasca el mesura; si passa de 500, es para i decideix l'Alex.

## Proves

- Unitàries: trossos petits copiats de les respostes reals com a `fixtures`, amb casella buida, zero, files desordenades, valor impossible, dues hores de la mateixa estació, canvi d'any i els talls de 24 i 48 hores just a banda i banda.
- Playwright: les dues fonts sempre simulades, a `e2e/test.ts` per a tots els specs, com la previsió. Mapa `light` per a llegenda, targeta, teclat i textos; `real` per a la captura de referència i el lloc del punt sobre el relleu inclinat. Paraules prohibides (`forbidden.ts`). Rellotge fix, o les mesures caduquen.
- Una comprovació a mà amb les fonts reals (SC-001), escrita al PR.
