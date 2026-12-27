# Pla: sol i ombra per dia i hora

Spec: [spec.md](spec.md). Cap dependència nova ni cap font de dades nova.

## Prova del 2026-12-24

Relleu de Mapterhorn a z11 (uns 28 m per píxel), 12 x 12 km al voltant de l'Aneto i de Chamonix. La referència és un càlcul punt per punt fins a 40 km.

Part del terreny que surt malament segons fins on es mira:

| Lloc i moment | Sol sobre l'horitzó | 2 km | 5 km | 10 km | 20 km |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aneto, 21 de desembre, 4 h abans del migdia solar | 4,2° | 3,7 % | 0,4 % | 0,0 % | 0,0 % |
| Aneto, 21 de desembre, migdia solar | 23,9° | 0,0 % | 0,0 % | 0,0 % | 0,0 % |
| Chamonix, 21 de desembre, 4 h abans | 2,2° | 20,2 % | 5,5 % | 0,6 % | 0,0 % |
| Chamonix, 21 de desembre, 3 h abans | 9,8° | 18,0 % | 8,0 % | 0,5 % | 0,0 % |
| Chamonix, 21 de desembre, migdia solar | 20,6° | 8,5 % | 2,3 % | 0,0 % | 0,0 % |

- **Una sola passada** des del costat del sol, on cada fila rep l'altura de l'ombra de l'anterior, difereix de la referència entre el 0,0 i l'1,2 % del terreny. Costa el mateix amb el sol alt o baix.
- **La resolució pesa més que la distància**: amb 56 m per píxel en lloc de 28, canvia fins al 6 % del terreny, i amb 112 m fins al 12 %.
- **Temps** de la passada en JavaScript, a l'ordinador i amb altres feines en marxa: 40 ms per a 1.024 x 1.024 punts i 108 ms per a 2.048 x 2.048 (medianes; la pitjor, 672 ms).

**No provat**: Chamonix al febrer i al març (la prova es va aturar pel seu límit de temps), el relleu de z12 o més, cap mòbil i cap navegador. Els 300 ms de SC-003 són, per tant, la primera cosa que cal mesurar.

## Mesura de la passada feta (nit del 24 al 25 de desembre)

`shadeGrid`, a Node i a l'ordinador, amb relleu inventat i sense llegir tessel·les. Mediana de 9, segons la direcció del sol:

| Graella | Mediana |
| --- | ---: |
| 1.024 x 1.024 | 13 a 19 ms |
| 2.048 x 2.048 | 44 a 138 ms |
| 3.072 x 3.072 | 91 a 164 ms |

Els raigs no perden precisió fila a fila, com feia la prova anterior: cada un guarda la seva ombra i cada punt llegeix els dos del costat. La posició del sol difereix menys de 0,1° de JPL Horizons en dotze casos (SC-002). La vora d'una ombra calculada a mà es comprova fins a 1,5 cel·les, no fins a la que demana SC-001, perquè el mur de prova també està fet de cel·les.

**No mesurat**: cap mòbil ni cap navegador.

### Marge de menys resolució

Relleu real de la prova anterior (3.584 x 3.584 a z11). Un quadre central de 1.536 x 1.536 es calcula amb el marge a z11 i amb el marge fet de mitjanes, com si vingués de tessel·les de menys zoom. Part del quadre que canvia, en set moments de desembre, febrer i març per lloc, amb el sol entre 4,8° i 24°:

| Marge | Aneto | Chamonix |
| --- | ---: | ---: |
| z10 | 0,01 a 0,03 % | 0,02 a 0,04 % |
| z9 | 0,04 a 0,07 % | 0,04 a 0,10 % |
| z8 | 0,09 a 0,15 % | 0,09 a 0,22 % |

- **Proposta: marge a z9.** Són poques tessel·les, es llegeixen un sol cop per a totes les direccions del sol, i moure l'hora no baixa res.
- L'error és a la vora del quadre. En una vista més petita la part que canvia és més gran.
- La passada sobre tota la graella (12,8 milions de punts) va trigar de 141 a 275 ms a l'ordinador, massa per a un mòbil.

### Dues graelles: el marge a z9 i la vista

`shadeWithin` passa primer pel marge a z9 i després per la vista, que comença amb l'ombra que li arriba. Vista de 1.024 x 1.024 a z11, relleu real, sis moments per lloc, contra una sola graella fina:

| Lloc | Part que canvia | Temps (mediana de 7) |
| --- | ---: | ---: |
| Aneto | 0,15 a 0,74 % | 27 a 62 ms |
| Chamonix | 0,24 a 0,57 % | 25 a 31 ms |

A Node i a l'ordinador, sense llegir ni descodificar tessel·les. Falta el worker (T003) i la mesura al mòbil.

### Tres graelles: el detall fins a z15 (2026-12-26, #315)

La vista es calcula al zoom del mapa, fins a z15 (abans, fins a z13). Entre la vista i els 20 km n'hi ha una de mitjana, dos zooms per sota de la vista: sense ella, tot el que quedava fora de la vista es pintava a z9, amb punts de més de 200 m. La mitjana surt a partir de z12. `shadeNested` passa de la més grollera a la més fina, i cada una comença amb l'ombra que li arriba de l'altra.

Temps des que es mou l'hora fins que surt la nova ombra, a l'Aneto, al navegador de l'ordinador (mediana de nou canvis; entre parèntesis, el pitjor):

| Pantalla | Zoom | Abans | Ara |
|---|---|---|---|
| 1280 x 800 | 12,6 | 116 ms (182) | 135 ms (202) |
| 1280 x 800 | 14 | 52 ms (79) | 102 ms (152) |
| 1280 x 800 | 15 | 57 ms (94) | 128 ms (144) |
| 390 x 844 | 12,6 | 93 ms (127) | 82 ms (139) |
| 390 x 844 | 14 | 57 ms (72) | 64 ms (108) |
| 390 x 844 | 15 | 48 ms (62) | 84 ms (137) |

Falta mesurar-ho a l'iPhone 13 i a l'OPPO.

## Peces

1. **Sol**, `packages/map-engine/src/sun/position.ts`: funció pura, de dia, hora i lloc a altura i direcció del sol.
2. **Ombra**, `sun/shade.ts`: funció pura, la passada única sobre una graella d'altures. Torna sol, ombra o desconegut.
3. **Worker**: munta la graella amb les tessel·les de relleu que el mapa ja llegeix, amb un marge de 20 km cap al sol, i la torna com a imatge. Reaprofita `worker-jobs.ts`. El marge pot ser de menys resolució que la zona visible; cal comprovar-ne l'error.
4. **Capa**: s'afegeix en triar la vista i es treu en sortir, com la foto aèria.
5. **Pantalla**: dia, control d'hora i llegenda, amb les peces que ja hi ha.

**Ordre**: primer les peces 1 a 3 i la mesura al mòbil. Si no arriba als 300 ms, es redueix la graella mentre es mou l'hora i s'afina en deixar-la anar.

**Revisió**: Opus per als textos i per a les zones sense dades.
