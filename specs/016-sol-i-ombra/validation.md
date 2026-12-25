# Validació: sol i ombra

Mesures del 2026-12-25, en un ordinador amb GPU i relleu real de Mapterhorn a l'Aneto, 21 de desembre, zoom 12. El mòbil és simulat (390 x 844, densitat 3). Dotze canvis d'hora per fila.

| Pantalla | Processador | De moure l'hora a veure l'ombra, mediana | Pitjor | Tasca més llarga del fil principal |
| --- | --- | ---: | ---: | ---: |
| 1.440 x 900 | normal | 101 ms | 136 ms | 15,3 ms |
| 390 x 844 | normal | 56 ms | 85 ms | 3,3 ms |

Amb la pàgina 4 vegades més lenta, en una versió anterior que pujava les dues imatges al mateix fotograma: 191 ms de mediana a l'escriptori i 115 al mòbil, i tasques de fins a 32 i 24 ms. El fre no arriba al worker, o sigui que el càlcul hi va a velocitat d'ordinador.

- **SC-001, no comprovat del tot**: la vora d'una ombra feta a mà es comprova fins a 1,5 cel·les, no fins a un píxel.
- **SC-002, complert**: menys de 0,1° de diferència amb JPL Horizons en dotze casos.
- **SC-003, pendent**: els 300 ms es compleixen a l'ordinador i al mòbil simulat. Els 4 ms, només al mòbil simulat sense fre. Gairebé tot el temps és copiar la imatge a la targeta gràfica, i creix amb la mida de la pantalla. Falten l'iPhone 13 i l'OPPO.
- **SC-004, pendent**: no s'ha comparat amb cap foto amb hora coneguda.

## Mirat a l'aplicació

- Aneto a les 9.30 i Chamonix inclinat a les 10.00, el 21 de desembre: el sol és a les cares sud-est i les ombres cauen cap al nord-oest.
- Amb la llum de sempre del relleu, que ve del nord-oest, les pales assolellades del matí sortien més fosques que l'ombra. Ara la llum segueix el sol.
- Sense dades de relleu, el terreny surt gris i el punt tocat no diu mai «Sun».
