# Salts a les vores de les tessel·les

L'escriu `pnpm slope:seams`. No s'edita a mà.

A cada vora entre dues tessel·les de z13 es mira quant canvia l'altitud de més respecte del que fa el terreny a cada banda, en vuit trams per vora. Una cresta al llarg de la vora no compta. Es compta com a salt el que canviaria en 3° o més el pendent d'un terreny pla; en una cara de 35° el mateix salt el canvia uns 2°. Només es veuen els salts d'un píxel a l'altre: un desnivell repartit en quatre píxels o més no surt aquí. La primera fila és el mateix càlcul al mig de les tessel·les, on no hi ha cap vora: és el que dona el terreny sol.

| Vora entre | Trams | Salts | Part | El més gran |
| --- | ---: | ---: | ---: | ---: |
| cap: mig de la tessel·la | 1048576 | 11 | 0.00 % | 1.5 m |
| planet-overscaled i planet-overscaled | 155152 | 0 | 0.00 % | 0.5 m |
| planet-overscaled i regional | 4624 | 0 | 0.00 % | 0.2 m |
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
| 43.07003, 6.12202 | -7.8 m | contorn de frrgealti1metro |
| 42.41376, 2.21484 | -3.3 m | contorn de frhd2154c |
| 44.42322, 6.94847 | -2.7 m | contorn de frhd2154d |
| 42.78250, -0.57317 | -2.5 m | contorn de frhd2154c |
| 45.52096, 7.34322 | 2.3 m | contorn de itaosta |
| 47.82539, 7.56139 | -1.9 m | contorn de frrgealti1metro |
| 45.68762, 6.85350 | -1.8 m | contorn de itaosta |
| 45.84304, 10.76416 | 1.7 m | contorn de itlombardia |
| 47.82532, 7.56133 | -1.6 m | contorn de frrgealti5metro |
| 47.77900, 9.06772 | -1.5 m | contorn de swissalti3d |
| 42.33278, 2.48790 | 1.5 m | contorn de frhd2154c |
| 43.89637, 7.56852 | -1.5 m | contorn de frhd2154d |
| 44.42295, 6.94762 | -1.5 m | contorn de frrgealti1metro |
| 43.27691, 5.30344 | -1.4 m | contorn de frrgealti1metro |
| 43.07585, 6.04518 | 1.4 m | contorn de frhd2154d |
| 47.73355, 7.55247 | 1.4 m | contorn de frrgealti1metro |
| 42.68244, -0.22797 | 1.4 m | regional i regional |
| 47.65164, 9.48543 | -1.3 m | contorn de swissalti3d |
| 45.84313, 10.76943 | 1.3 m | contorn de itlombardia |
| 45.97427, 10.47122 | -1.3 m | contorn de itlombardia |

Arxius: 6-31-23 (2026-12-30), 6-32-23 (2026-12-30), 6-32-22 (2026-12-30), 6-33-22 (2026-12-30), 6-33-23 (2026-12-30), 6-34-22 (2026-12-30), 6-34-23 (2026-12-30).
