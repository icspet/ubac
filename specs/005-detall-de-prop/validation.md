# Validació: relleu a z15 (#139)

Mesures del 2026-12-22. Compara dues builds de producció, per torns: `main` (d93055a) i aquesta
branca. Chromium de Playwright amb la GPU de l'ordinador (Intel/Windows 11), no un mòbil. El «mòbil
simulat» és una finestra de 390 x 844, DPR 3 i CPU 4 cops més lenta. Les dades venen del servidor de
Mapterhorn, amb la memòria cau del navegador buida a cada prova de càrrega.

L'ordinador el compartien altres agents i la càrrega anava de 0 a 100 %. Les files marcades com a
sorolloses s'han repetit i no s'han de llegir com a exactes.

## SC-001: detall

Als tres llocs, a zoom 15 i 55 graus, la font de l'ombrejat carrega tessel·les z15 (entre 4 i 19
segons el lloc i la pantalla). La forma 3D carrega z14 i z13 i pinta amb z13: MapLibre llegeix el
terreny dos nivells per sota del zoom del mapa, i la malla té un vèrtex cada 14 m.

Vores entre dada fina i gruixuda, mirades a zoom 14,3: Andorra (z15 al nord, z13 i z14 al sud,
42,56 N 1,45 E) i Eslovènia amb Croàcia (z15 al nord, només el z12 del planeta al sud, 45,525 N
14,55 E). No s'hi veuen parets, escletxes ni esglaons a la forma 3D. A Eslovènia, amb la imatge
aclarida, l'ombrejat marca una línia fina on canvia la font. El salt d'altitud mesurat a la vora és
de 0,3 a 1,2 m de mediana i 2,9 m de màxim, contra 0,06 a 0,25 m entre dues files de la tessel·la
fina.

A la glacera de l'Aneto, a zoom 15, es veuen ratlles fines verticals. Són a la tessel·la z15 de
Mapterhorn (`15/16443/12085`, ombrejada sense cap codi de l'app), i els bytes passen sense tocar.
És el mateix defecte pel qual es va descartar z16, més fluix.

## SC-005: fil principal

Mòbil simulat (CPU 4 cops més lenta), servidor de desenvolupament, vista nova a zoom 15. Temps al fil
principal del codi que llegeix l'elevació, incloent-hi la llibreria `pmtiles`:

| Lloc | Total, abans / després | Tram més llarg, abans / després |
| --- | --- | --- |
| Aneto | 251 / 378 ms | 13,0 / 14,1 ms |
| Midi | 252 / 340 ms | 14,1 / 16,7 ms |
| Rosses | 260 / 346 ms | 14,0 / 13,1 ms |
| Eslovènia | 220 / 296 ms | 18,9 / 13,4 ms |

Els trams de més de 4 ms són de `pmtiles`, que descodifica l'índex de cada arxiu, i ja hi eren a
`main`. Aquesta branca no n'allarga cap de manera clara, però en fa més, perquè llegeix més
tessel·les. Passar aquesta lectura a un worker queda per a la targeta de rendiment (#179).

Sobremostrejar una tessel·la z15 des del z12 del planeta, el cas més lent, es fa al worker: 38 ms de
mediana i 51 ms de màxim en aquest ordinador, 184 i 233 ms amb la CPU 4 cops més lenta.

## SC-006: fluïdesa a zoom 15, mòbil simulat

Òrbita de 8 s de 90 graus. `capped` és amb la sincronia de pantalla, com es veu en un aparell.
`uncapped` és sense límit de fotogrames, com `pnpm perf`: mesura el cost encara que hi càpiga.

Cinc voltes per build i lloc, alternades, amb l'ordinador en repòs (6 a 8 % de càrrega). Mediana de
fotogrames per segon, `capped`:

| Lloc | Abans | Després | Canvi |
| --- | --- | --- | --- |
| Aneto | 36,8 | 35,1 | -5 % |
| Midi | 38,4 | 35,8 | -7 % |
| Rosses | 34,5 | 33,5 | -3 % |

Compleix (10 %). El 95 % dels fotogrames triga 36,4 ms o menys, igual abans i després. Dues tandes
anteriors, amb l'ordinador carregat i fins a un 39 % de pèrdua a Midi, es descarten: els valors d'una
mateixa build anaven de 9 a 56 fps. No hi ha tanda `uncapped` en repòs.

## SC-007: MB de relleu en una vista nova a zoom 15

Suma del `content-length` de les respostes `.pmtiles` de Mapterhorn. Compleix: 9 MB o menys.

| Lloc  | Escriptori, abans / després | Mòbil, abans / després |
| ----- | --------------------------- | ---------------------- |
| Aneto | 2,1 / 4,2 a 5,2             | 2,1 / 4,7 a 5,2        |
| Midi  | 2,3 / 6,7 a 6,8             | 1,7 a 1,8 / 4,3 a 4,5  |
| Rosses | 2,3 a 2,4 / 6,0 a 7,8      | 1,7 / 4,6 a 4,8        |

El marge és entre dues tandes: el nombre de tessel·les que MapLibre demana canvia amb el moment en
què arriben.

## SC-008: temps fins a veure el relleu en obrir l'app

Vista d'Europa, 15 càrregues per build, alternant l'ordre. Mediana:

| Pantalla       | Abans   | Després | Canvi  |
| -------------- | ------- | ------- | ------ |
| Escriptori     | 880 ms  | 802 ms  | -9 %   |
| Mòbil simulat  | 2751 ms | 2766 ms | +0,5 % |

Compleix (5 %). Una primera tanda de 5 havia donat +16 % a l'escriptori; era soroll.

Obrir un enllaç directament a zoom 15 sí que tarda més, perquè ara baixa més dades: 1,1 a 4,2 s
abans i 1,4 a 4,6 s després a l'escriptori, 2,6 a 3,2 s abans i 3,1 a 3,6 s després al mòbil
simulat (medianes de 5, per lloc). En aquest cas no hi ha un relleu gruixut previ: fins que arriben
les tessel·les fines es veu el fons.

## Memòria desada

32 MB de tessel·les tal com surten dels arxius (abans 16 MB, pensats per a z12) i 8 MB de tessel·les
sobremostrejades. Una vista nova a zoom 15 en baixa de 4 a 8 MB, així que hi caben unes quatre
vistes.

## Al mòbil de l'Alex (iPhone 13 i Xiaomi)

No s'ha mesurat en cap mòbil real.

1. En aquesta branca: `pnpm perf --phone --only=all --zoom=15 --rounds=3`.
2. Obre l'adreça que surt al mòbil, a la mateixa wifi, i no toquis la pantalla fins a «DONE».
3. Per comparar amb `main`: en una còpia de `main` (`git worktree add ../ubac-main main`), copia-hi
   `apps/web/perf/run.js` i `apps/web/perf/measure.mjs` d'aquesta branca i repeteix els passos 1 i 2.
4. Els resultats queden a `~/ubac-data/perf`. SC-006 demana que `fps` no baixi més d'un 10 %.

## Pendent de prop (#170), 2026-12-26

Mesurat al navegador amb el DEM de Mapterhorn, a la tessel·la z13 sencera de cada lloc. La referència són les classes de z13.

| Lloc | Superfície de 45° o més, abans i després (z15) | Del que era de 45° o més, baixa (z14 / z15) | Baixa de 40° (z15) | Puja a 45° o més (z15) | De 30° o més, queda sense pintar (z15) |
|---|---|---|---|---|---|
| Aneto | 12,5 a 12,3 % | 6,2 / 6,5 % | 0,5 % | 5,3 % | 3,5 % |
| Aiguille du Midi | 30,4 a 30,1 % | 4,9 / 5,0 % | 0,7 % | 3,8 % | 2,5 % |
| Bec des Rosses | 16,0 a 16,0 % | 6,8 / 7,1 % | 0,4 % | 6,6 % | 2,3 % |

- **SC-003**: es compleix. No baixa més del 8 %, i la superfície canvia 0,3 punts com a molt. Per construcció, cap punt no canvia a més d'un píxel de z13 d'una vora.
- **SC-002**: ho comproven un test unitari a z13, z14 i z15, amb les cantonades de la tessel·la, i un e2e amb punts a tocar de cada llindar.
- **SC-004**: a z13 el valor és exactament el d'avui (test unitari).
- **SC-005**: pintar una tessel·la costa entre 21 i 34 ms en un ordinador, i es fa en un worker. Passar-li la feina costa al fil principal fins a 0,1 ms de mediana i 3,1 ms com a molt en dues execucions, a l'ordinador i amb la CPU 4x més lenta (`ubac:slope-hand-over`, `perf.spec.ts`).
- **Pendent**: mesurar-ho en un mòbil de veritat. L'Alex va aprovar els colors el 2026-12-26 (T010).
