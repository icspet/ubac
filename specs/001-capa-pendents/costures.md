# Salts a les vores de les tessel·les

L'escriu `pnpm slope:seams`. No s'edita a mà.

A cada vora entre dues tessel·les de z13 es mira quant canvia l'altitud de més respecte del que fa el terreny a cada banda, en vuit trams per vora. Una cresta al llarg de la vora no compta. Es compta com a salt el que canviaria en 3° o més el pendent d'un terreny pla; en una cara de 35° el mateix salt el canvia uns 2°. Només es veuen els salts d'un píxel a l'altre: un desnivell repartit en quatre píxels o més no surt aquí. La primera fila és el mateix càlcul al mig de les tessel·les, on no hi ha cap vora: és el que dona el terreny sol.

| Vora entre | Trams | Salts | Part | El més gran |
| --- | ---: | ---: | ---: | ---: |
| cap: mig de la tessel·la | 1048576 | 11 | 0.00 % | 1.5 m |
| planet-overscaled i planet-overscaled | 155152 | 11372 | 7.33 % | 9.3 m |
| planet-overscaled i regional | 4624 | 196 | 4.24 % | 2.2 m |
| regional i regional | 883424 | 24 | 0.00 % | 1.4 m |

## On s'ajunten dos models d'elevació

Mapterhorn ajunta un model per país o regió, i la vora cau dins de les tessel·les. El mateix salt es mira al llarg del contorn de cada model, en trams de 64 píxels, i també 40 píxels al costat, on no hi ha contorn. Si les dues parts s'assemblen, el contorn no fa cap salt.

| Model | Trams | Salts al contorn | Salts al costat | El més gran |
| --- | ---: | ---: | ---: | ---: |
| tinitaly | 17621 | 0.00 % | 0.00 % | 0.3 m |
| frrgealti1metro | 6352 | 0.19 % | 0.12 % | 7.8 m |
| frrgealti5metro | 5955 | 0.08 % | 0.11 % | 1.6 m |
| at10 | 5812 | 0.00 % | 0.02 % | 0.2 m |
| frhd2154d | 5176 | 0.23 % | 0.00 % | 2.7 m |
| swissalti3d | 4978 | 0.86 % | 0.02 % | 1.5 m |
| at1 | 4826 | 0.17 % | 0.62 % | 1.0 m |
| frhd2154b | 3879 | 0.03 % | 0.03 % | 0.7 m |
| itlombardia | 3404 | 0.32 % | 0.12 % | 1.7 m |
| si | 2836 | 0.46 % | 0.00 % | 1.1 m |
| itpiemonte | 2672 | 0.00 % | 0.04 % | 0.5 m |
| debayern | 2469 | 0.12 % | 0.04 % | 1.0 m |
| frhd2154c | 2304 | 0.26 % | 0.09 % | 3.3 m |
| debw025 | 2089 | 0.10 % | 0.32 % | 1.0 m |
| debw | 2062 | 0.10 % | 0.27 % | 1.0 m |
| es2a | 2006 | 0.05 % | 0.21 % | 0.9 m |
| atsalzburg | 1987 | 0.00 % | 1.97 % | 0.2 m |
| es5a | 1930 | 0.00 % | 0.00 % | 0.4 m |
| atoberoesterreich | 1870 | 1.76 % | 2.92 % | 1.3 m |
| ittrentino | 1861 | 0.11 % | 0.00 % | 1.2 m |
| esmdt50a | 1523 | 0.07 % | 0.07 % | 1.2 m |
| itbozen | 1420 | 0.00 % | 0.00 % | 0.3 m |
| es5c | 1303 | 0.00 % | 0.00 % | 0.2 m |
| atburgenland | 1165 | 0.00 % | 0.00 % | 0.7 m |
| cz | 948 | 0.32 % | 0.00 % | 0.7 m |
| es2b | 913 | 0.00 % | 0.46 % | 0.5 m |
| itaosta | 715 | 0.70 % | 0.00 % | 2.3 m |
| atkaernten | 701 | 0.00 % | 0.00 % | 0.3 m |
| chzh | 571 | 0.18 % | 0.00 % | 1.0 m |
| glo30 | 64 | 0.00 % | 0.00 % | 0.0 m |
| sk | 50 | 2.00 % | 0.00 % | 0.9 m |

## Els 20 salts més grans

| Lat, lon | Salt | Entre |
| --- | ---: | --- |
| 43.70759, 16.82831 | -9.3 m | planet-overscaled i planet-overscaled |
| 44.90258, 16.02081 | 9.3 m | planet-overscaled i planet-overscaled |
| 44.36510, 15.55664 | -9.2 m | planet-overscaled i planet-overscaled |
| 44.27667, 16.22955 | -8.8 m | planet-overscaled i planet-overscaled |
| 44.90258, 16.02631 | 8.7 m | planet-overscaled i planet-overscaled |
| 44.90258, 15.94940 | 8.5 m | planet-overscaled i planet-overscaled |
| 44.70185, 14.94141 | 8.4 m | planet-overscaled i planet-overscaled |
| 44.40239, 15.49896 | 8.2 m | planet-overscaled i planet-overscaled |
| 44.90258, 16.00433 | -8.2 m | planet-overscaled i planet-overscaled |
| 44.90258, 14.79584 | -8.0 m | planet-overscaled i planet-overscaled |
| 43.07003, 6.12202 | -7.8 m | contorn de frrgealti1metro |
| 44.29043, 16.43555 | -7.8 m | planet-overscaled i planet-overscaled |
| 43.13306, 16.69647 | -7.7 m | planet-overscaled i planet-overscaled |
| 44.40239, 15.39459 | -7.5 m | planet-overscaled i planet-overscaled |
| 44.36117, 15.55664 | -7.5 m | planet-overscaled i planet-overscaled |
| 44.11322, 16.25977 | 7.3 m | planet-overscaled i planet-overscaled |
| 44.69013, 14.94141 | 7.2 m | planet-overscaled i planet-overscaled |
| 44.38865, 15.46875 | -7.2 m | planet-overscaled i planet-overscaled |
| 44.40828, 16.17188 | -7.1 m | planet-overscaled i planet-overscaled |
| 44.66279, 15.99609 | 7.1 m | planet-overscaled i planet-overscaled |

Arxius: 6-31-23 (2026-12-18), 6-32-23 (2026-12-18), 6-32-22 (2026-12-18), 6-33-22 (2026-12-18), 6-33-23 (2026-12-18), 6-34-22 (2026-12-18), 6-34-23 (2026-12-18).
