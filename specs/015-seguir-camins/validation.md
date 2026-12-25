# Validació: la línia segueix els camins

Feta el 2026-12-24, abans de les correccions de la revisió (trossos fins al camí discontinus i
comptats en la volta), amb l'app construïda i l'arxiu del mapa base real, en local.

## Deu parells (SC-001)

A cada parell, els dos tocs es posen al vèrtex de camí d'OpenStreetMap més proper al lloc anomenat.
La línia es compara amb els mateixos camins pintats a sobre, o sigui que la comprovació és en part
circular: diu que la cerca segueix les dades, no que les dades coincideixin amb el terreny.

| Parell | Recte | Línia | Resultat |
| --- | --- | --- | --- |
| La Besurta a la Renclusa (Aneto) | 1,3 km | 2,4 km | Segueix el camí. Tocs moguts 71 i 41 m |
| Queralbs a Núria | 5,4 km | 7,4 km | Segueix el camí |
| Cavallers al refugi Ventosa i Calvell | 1,8 km | 3,6 km | Segueix el camí. Sortida moguda 197 m |
| Gavarnie al Circ | 3,7 km | 4,3 km | Segueix el camí |
| Baños de Panticosa a Bachimaña | 2,2 km | 3,8 km | Segueix el camí. Arribada moguda 105 m |
| Chamonix a Montenvers | 3,5 km | 5,8 km | Segueix el camí |
| Zermatt a Sunnegga | 2,0 km | 2,5 km | Segueix, amb 179 m dins d'un túnel de vianants |
| Oberiss al Franz-Senn-Hütte | 3,1 km | 4,3 km | Segueix el camí. Sortida moguda 42 m |
| Notre-Dame de la Gorge a Nant Borrant | 1,6 km | 2,4 km | Segueix el camí. Arribada moguda 216 m |
| Zinal a Petit Mountet | 3,1 km | 3,6 km | Segueix el camí |

A la vista aèria dels tres parells mirats de prop (Queralbs, Gavarnie, Panticosa) la línia passa per
rastres visibles, però els tapa i no és una comprovació neta. A Chamonix no hi havia foto.

## Casos que no van bé

- **Sense els tocs al damunt del camí.** Amb coordenades posades a ull a 71 m del camí, amb un abast
  de 53 m, surt «No path to follow in the map data. Straight line.». És el que demana la decisió 4.
- **Trosset de camí aïllat (arreglat el 2026-12-25).** En un primer intent cap a Franz-Senn, el toc
  queia sobre un tros de 14 punts que no connecta amb res, amb la xarxa gran a 24 m, i la cerca deia
  que no hi havia camí. Ara tria el camí més proper que va fins a l'altre punt. Provat des de trossos
  aïllats amb un abast de 60 m: a Franz-Senn se'n segueix 1 de 7, a la Renclusa 0 d'1 i a Queralbs 8
  de 12. Els altres no tenen cap altre camí a l'abast i continuen rectes.
- **Alta muntanya.** Amb una arribada mal posada, la línia va passar per un coll d'uns 3.026 m
  (Comaloforno) per un camí d'OpenStreetMap. Les dades no porten dificultat: es pot seguir un camí
  que demana grimpar.
- **Túnels.** Els passos subterranis són camins com els altres. Els números i el pendent llegeixen la
  superfície de sobre.
- **El mapa no pinta els senders.** A la vista Relief només es veuen pistes i carreteres, així que
  qui dibuixa no veu què està seguint.

## Temps (SC-002)

Chamonix a Montenvers (5,8 km), Pixel 7 simulat, amb les tessel·les ja llegides, del toc a la línia.

| | Cinc cerques | La primera, llegint tessel·les |
| --- | --- | --- |
| Sense frenar | 287 a 473 ms | 1,4 s |
| CPU 4 vegades més lenta | 366 a 683 ms | 2,6 s |

El límit d'1 s es compleix. L'arxiu es va servir des del mateix ordinador.

## Fil principal i JS (SC-003)

Tasques del fil principal en marcar el segon punt, amb les tessel·les ja llegides i dibuix per
programari (SwiftShader).

| | Sense seguir camins | Seguint camins |
| --- | --- | --- |
| Sense frenar, la pitjor | 7 ms | 8 ms |
| Sense frenar, més de 4 ms | 5 | 4 |
| CPU 4 vegades més lenta, la pitjor | 140 ms | 154 ms |
| CPU 4 vegades més lenta, més de 4 ms | 13 | 19 |

El primer criteri, «cap tasca passa de 4 ms», no es compleix, ni tampoc amb l'opció apagada: són el pintat del mapa,
el panell i els gràfics. La comparació no és exacta, perquè la línia que segueix el camí és més
llarga que la recta (5,8 contra 3,5 km). La primera cerca, que llegeix tessel·les, no s'ha mesurat al
fil principal.
