# Les classes de pendent contra un model independent

L'escriu `pnpm validate:slope-report`. No s'edita a mà.

Hi ha dues referències, una a Catalunya i una als Alps francesos. No n'hi ha cap a la resta dels Pirineus ni a Suïssa, Itàlia o Àustria. El pendent es compara a la nostra quadrícula, amb una finestra d'uns 21 m.

Els punts són fixos: un de cada 6 píxels de z13 en horitzontal i en vertical, en un quadrat al voltant de cada massís. On dos quadrats se sobreposen, el punt compta un sol cop, al primer massís.

«Més pla» i «més dret» compten els punts que són a 3° o més de la classe que es pinta. Pintar més pla del que és és el pitjor dels dos errors.

## Catalunya

La referència és el model d'elevacions de 5 m de l'[ICGC](https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif), canviat per última vegada el Mon, 04 May 2026 12:11:06 GMT. És d'un altre productor que les nostres dades: prova la font i el procés.

| Classe de la referència | Punts | Mateixa classe | A menys de 3° | Pintat més pla | Pintat més dret |
| --- | ---: | ---: | ---: | ---: | ---: |
| <30 | 52002 | 97.4 % | 99.6 % | 0.0 % | 0.4 % |
| 30-35 | 19081 | 83.4 % | 98.3 % | 0.6 % | 1.1 % |
| 35-40 | 14297 | 80.5 % | 97.3 % | 1.5 % | 1.2 % |
| 40-45 | 8062 | 78.6 % | 97.7 % | 1.6 % | 0.7 % |
| >=45 | 11114 | 92.2 % | 98.8 % | 1.2 % | 0.0 % |
| Totes | 104556 | 90.5 % | 98.8 % | 0.6 % | 0.6 % |

| Massís | Punts | Mateixa classe | A menys de 3° | Pintat més pla | Pintat més dret |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pica d’Estats | 10928 | 92.1 % | 99.0 % | 0.8 % | 0.2 % |
| Besiberri Sud | 13372 | 90.3 % | 99.5 % | 0.3 % | 0.2 % |
| Puigmal | 12316 | 96.0 % | 99.2 % | 0.3 % | 0.4 % |
| Pedraforca | 13924 | 88.0 % | 98.2 % | 0.9 % | 0.9 % |
| Pla de Beret | 14161 | 92.6 % | 99.2 % | 0.4 % | 0.4 % |
| Tuc de Colomers | 13991 | 93.2 % | 99.7 % | 0.1 % | 0.2 % |
| Montsent de Pallars | 14042 | 85.5 % | 97.9 % | 0.9 % | 1.1 % |
| Comaloforno | 11822 | 87.1 % | 97.6 % | 1.0 % | 1.5 % |

## Alps francesos

La referència és el model [LiDAR HD](https://geoservices.ign.fr/lidarhd) de l'IGN, portat a cel·les de 5 m i consultat el 2027-01-02. En molts llocs les nostres dades ja surten d'aquest mateix model: allà prova que el procés no canvia el pendent, però no diu si la font té errors.

| Classe de la referència | Punts | Mateixa classe | A menys de 3° | Pintat més pla | Pintat més dret |
| --- | ---: | ---: | ---: | ---: | ---: |
| <30 | 50807 | 98.7 % | 100.0 % | 0.0 % | 0.0 % |
| 30-35 | 17279 | 92.8 % | 99.8 % | 0.1 % | 0.1 % |
| 35-40 | 13527 | 91.7 % | 99.8 % | 0.1 % | 0.1 % |
| 40-45 | 8883 | 89.0 % | 99.7 % | 0.1 % | 0.1 % |
| >=45 | 27021 | 98.5 % | 99.9 % | 0.1 % | 0.0 % |
| Totes | 117517 | 96.2 % | 99.9 % | 0.1 % | 0.1 % |

| Massís | Punts | Mateixa classe | A menys de 3° | Pintat més pla | Pintat més dret |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aiguilles Rouges | 15625 | 95.6 % | 100.0 % | 0.0 % | 0.0 % |
| Aiguille du Midi | 15876 | 95.5 % | 99.8 % | 0.1 % | 0.2 % |
| Grande Casse | 15500 | 96.5 % | 99.9 % | 0.0 % | 0.1 % |
| Belledonne | 15376 | 95.8 % | 100.0 % | 0.0 % | 0.0 % |
| Mont Thabor | 15376 | 97.6 % | 100.0 % | 0.0 % | 0.0 % |
| La Meije | 15129 | 96.1 % | 99.9 % | 0.1 % | 0.1 % |
| Barre des Écrins | 15129 | 97.3 % | 100.0 % | 0.0 % | 0.0 % |
| Mont Gélas | 9506 | 95.1 % | 99.5 % | 0.4 % | 0.1 % |

## Arxius

| Arxiu | Tessel·les a z13 | Ampliades d'un model més gruixut | Dades d'elevació del | Construït el |
| --- | ---: | ---: | --- | --- |
| 6-31-23 | 4096 de 4096 | 12.9 % | 2026-09-12 | 2026-12-30 |
| 6-32-23 | 8192 de 8192 | 12.5 % | 2026-09-13 | 2026-12-30 |
| 6-32-22 | 4096 de 4096 | 0.0 % | 2026-09-13 | 2026-12-30 |
| 6-33-22 | 16384 de 16384 | 0.0 % | 2026-09-13 | 2026-12-30 |
| 6-33-23 | 8192 de 8192 | 18.8 % | 2026-09-13 | 2026-12-30 |
| 6-34-22 | 16384 de 16384 | 10.4 % | 2026-09-13 | 2026-12-30 |
| 6-34-23 | 8192 de 8192 | 62.7 % | 2026-09-13 | 2026-12-30 |
