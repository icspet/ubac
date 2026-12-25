# Validació: sol i ombra

Mesures del 2026-12-25, en un ordinador amb GPU i relleu real de Mapterhorn a l'Aneto, 21 de desembre, zoom 12. El mòbil és simulat (390 x 844, densitat 3). Dotze canvis d'hora per fila.

| Pantalla | De moure l'hora a veure l'ombra, mediana | Pitjor | Codi de la vista al fil principal, pitjor | Pujar una imatge a la targeta gràfica, mediana | Pitjor |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.440 x 900 | 85 ms | 159 ms | 2,1 ms | 2,6 ms | 5,9 ms |
| 390 x 844 | 54 ms | 87 ms | 1,5 ms | 1,6 ms | 3,6 ms |

Amb la pàgina 4 vegades més lenta, pujar una imatge triga fins a 16,8 ms a l'escriptori i 10,8 al mòbil simulat. La versió anterior pujava cada imatge dues vegades (15,3 ms seguits a l'escriptori).

- **SC-001, no comprovat del tot**: la vora d'una ombra feta a mà es comprova fins a 1,5 cel·les, no fins a un píxel.
- **SC-002, complert**: menys de 0,1° de diferència amb JPL Horizons en dotze casos.
- **SC-003, pendent**: els 300 ms es compleixen a l'ordinador i al mòbil simulat. Els 4 ms es compleixen al mòbil simulat sense fre. A l'escriptori la mediana hi cap, però la pitjor pujada els passa (5,9 ms). Falten l'iPhone 13 i l'OPPO.
- **SC-004, pendent**: no s'ha comparat amb cap foto amb hora coneguda.

## Mirat a l'aplicació

- Aneto a les 9.30 i Chamonix inclinat a les 10.00, el 21 de desembre: el sol és a les cares sud-est i les ombres cauen cap al nord-oest.
- Amb la llum de sempre del relleu, que ve del nord-oest, les pales assolellades del matí sortien més fosques que l'ombra. Ara la llum segueix el sol.
- Sense dades de relleu, el terreny surt gris i el punt tocat no diu mai «Sun».
- Inclinat a 60°, el terreny de lluny també canvia amb l'hora. Un test ho comprova amb el relleu 3D.
- Si el càlcul falla, les ombres marxen, tot el terreny queda gris i el punt tocat diu «Unknown».

## Límits coneguts

- La posició del sol és la del centre de la vista per a tot el terreny. Amb el sol a tocar de l'horitzó, lluny del centre l'ombra pot ser d'uns minuts abans o després.
- Mentre es calcula una hora nova, el mapa i el punt tocat diuen encara l'hora anterior, tots dos la mateixa, i la llegenda diu «Computing».
- En moure el mapa, el gris del voltant pot arribar un instant després que les ombres.
