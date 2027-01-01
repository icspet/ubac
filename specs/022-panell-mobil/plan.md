# Pla: panell del mòbil

Spec: [spec.md](spec.md). Cap dependència nova ni cap font de dades nova.

## Ordre

Sis targetes, una PR cada una. Cada PR deixa l'app sencera i es pot provar al mòbil.

1. Icones C i sense logo. També es veu a l'ordinador.
2. El panell amb les vistes, l'escala fixa i la barra d'estat. Al mòbil marxa el selector de zones, perquè ocupa el lloc del panell. «Search» es queda a dalt.
3. El filtre. El seu tauler deixa de tancar-se en arrossegar-lo.
4. La línia, amb les pestanyes de vista i línia.
5. Buscar a baix i els llocs desats, amb la tercera pestanya.
6. L'ordinador, amb la disposició A: la barra, el panell a l'esquerra i els mateixos continguts que al mòbil. Hi marxa el selector de zones.

## Peces

| Peça | Què se'n fa |
|---|---|
| `ui/icons.ts`, `ui/Icon.tsx` | Un dibuix ple pot tenir un tall i un gruix propi. Les vistes només tenen dibuix ple |
| `ui/Brand.*`, `SYMBOL_ONLY` | S'esborren |
| `ui/SheetHandle.*` | L'arrossegament passa al panell nou. Les targetes de punt i de regió el conserven |
| `ui/spring.ts` | La molla del panell |
| `ui/MapScale.*`, `map/MapView.css` | Una sola posició al mòbil, sobre l'alçada baixa. Marxa `--over-legend` |
| `ui/Legend.css`, llegendes de cada vista | El contingut es queda; al mòbil, el contenidor és el panell |
| `ui/TerrainFilter.*`, `track/TrackPanel.*` | El mateix, a les targetes 3 i 4 |

## Mides del prototip

Alçada baixa: 204 px més la zona segura. Mitjana: el màxim de 460 px i el 52 % de la pantalla. Marge de 8 px i radi de 28 px a la baixa i la mitjana, i sense marge a la completa. La molla és la de `spring.ts` (300/28) i la velocitat del dit compta 0,18 s endavant. Tenen un sol lloc al codi.

Les funcions que trien l'alçada i calculen la resistència als extrems són pures i es proven sense navegador.

Targeta 2, canvis sobre el prototip:

- L'alçada baixa creix quan el que s'hi ha de llegir no hi cap (avisos, data, colors). Amb el butlletí caducat i una glacera a la vista, Allaus fa 254 px a 390 x 844.
- Al mòbil girat (500 px d'alt o menys) es manté la llegenda d'abans, sense panell. El panell és per al mòbil dret.
- El panell d'una línia acaba sobre el panell baix, així que ja no repeteix els avisos de la vista.
- En una pantalla baixa, l'alçada baixa no passa d'un quart de la pantalla, si el que s'hi ha de llegir hi cap.
- En un mòbil dret curt (640 px d'alt o menys), el panell d'una línia ocupa la fila de la brúixola, el 3D i la posició, com quan es dibuixa.
- Els comandaments que seuen sobre el panell (escala i crèdit) pugen quan l'alçada baixa creix, per exemple quan arriba l'avís de glacera.
- Amb el panell i el tauler d'una línia sense lloc entre ells, la línia s'enquadra en 100 px sota el tauler, encara que passi per sota del panell.

## Riscos

- **JS en obrir**: queden uns 4 KB. El panell substitueix codi, i els llocs desats es carreguen a part. Si no hi cap, es para i decideix l'Alex.
- **Arrossegar i desplaçar alhora**: a Safari, el desplaçament del contingut pot robar el gest. El prototip ho resol amb un `touchmove` no passiu, i es prova a WebKit i a l'iPhone.
- **Barra d'estat**: només es pot garantir quan el mapa s'obre des de la pantalla d'inici. Dins de Safari ho decideix el navegador.
- **Moltes captures de referència canvien**: es regeneren una vegada per PR, després de la revisió.

## Proves

- Unitàries: alçada triada segons posició i velocitat, resistència, llocs desats amb dades malmeses.
- Playwright, mapa `light`: alçades, gest, teclat, moviment reduït, escala que no es mou, avisos visibles a l'alçada baixa a 320, 390 i de costat.
- L'Alex prova les targetes 2 a 5 a l'iPhone.
