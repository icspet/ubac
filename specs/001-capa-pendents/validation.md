# T010: slope against ICGC at Pyrenees control points

Run on 2026-12-17. Repeat with `pnpm validate:slope` (needs network and Playwright's Chromium).
The script is `apps/web/validation/slope-icgc.validation.ts`; the points are in `points.ts`.

## Verdict

**The check fails on the current z12 data, and T010 stays open.** It will be re-run once the
high-resolution source ships (read Mapterhorn z13 and up, slope up to z14, as set out in
`research-hires.md`). T010 is ticked only when this check passes.

**SC-002 fails.** The spec asks for a difference under 3 degrees at 5 control points. Four points
pass (largest 2.3 degrees). Pedraforca differs by +4.0 degrees and falls in the next class.

The five points do not show a bias, but a supplementary check of 20 more points does. On the
steepest ICGC terrain (45 degrees and above) Ubac reads lower, on average 6.3 degrees lower, and
12.4 degrees lower at worst. See "Finding for a product decision".

## Method

1. Pick five points in the Catalan Pyrenees, one per band: below 30, 30-35, 35-40, 40-45 and
   45 and above. For each massif the ICGC 5 m grid was scanned within about 300 m of the named
   summit. The chosen cell sits on a smooth face (slope varies by under 3 degrees over a 35 m
   window) and near the middle of its band. The name is the nearest named feature, not a surveyed
   landmark. This choice favours agreement: a rough face, such as a rock band or a gully, would
   compare worse.
2. ICGC reference: read the 5 m cell that contains the point, and compute the Horn slope over the
   3x3 cells around it (15 m window). Horn is the method Ubac uses, so only the data differs.
3. Ubac value: `createPointReader` from `@ubac/map-engine` (the readout behind the point card),
   at DEM zoom 12 (the finest the app reads), over the same Mapterhorn archive through the app's
   own `browserDemDeps().getTile`. The WebP decode runs in headless Chromium with the same options
   as `browser-image.ts`. Class edges come from `slopeClass`.
4. Compare slope in degrees, the class (30, 35, 40, 45 lower bounds) and elevation (US2 asks for
   30 m).

## Sources and limits

| | Ubac | Reference |
| --- | --- | --- |
| Product | Mapterhorn planet.pmtiles, Terrarium WebP, 512 px tiles | ICGC "Model d'elevacions del terreny de Catalunya", LiDAR 5 m, 2021-2023 |
| URL | https://download.mapterhorn.com/planet.pmtiles | https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif |
| Version | file dated 2026-09-11, etag `fa356a37f6efbb757fe00d1767bddf01-2650` | file dated 2026-05-04 |
| Resolution | z12, about 14 m per pixel at 42.5 N | 5 m, EPSG:25831, null -9999 |
| Service page | https://mapterhorn.com | https://www.icgc.cat/en/Geoinformation-and-Maps/Data-and-products/Elevations/Territorial-elevations/Elevation-models |

Limits worth knowing:

- ICGC publishes no slope-class map to compare against. The "WMS Slopes above 20%"
  (`https://geoserveis.icgc.cat/icgc_mp20p5m/wms/service`) says only whether a point is above
  20%, about 11.3 degrees, which cannot test 30 degrees and up. The DEM WCS
  (`geoserveis.icgc.cat/icc_mdt/wcs/service`) and the old elevation WMS answer 404 and are being
  retired. So the reference is slope computed by us from the official 5 m DEM, not a published ICGC
  slope map.
- The Ubac pixel is about three times wider than the ICGC cell, so its 3x3 window spans about 42 m
  against 15 m. Steep, short features (couloirs, rock bands, ridges) are smoothed, and a steep face
  reads lower. The "ICGC 15 m" column recomputes the reference with cells 3 apart (15 m spacing) to
  separate resolution from data.
- Mapterhorn is built from several sources, with Copernicus GLO-30 as the global base. How much
  national LiDAR it holds at each point was not checked, so differences may come from the data and
  not only from the pixel size.
- The ICGC grid is 2021-2023 LiDAR; Mapterhorn's input dates differ. Snow, rockfall and survey
  year are not accounted for.
- Elevation of the ICGC cell is the value of the cell, not an interpolation.

## Results (SC-002)

Slopes in degrees. Ubac minus ICGC is against the 5 m reference.

| Point | Lat, lon | ICGC 5 m | ICGC 15 m | Ubac | Difference | Class ICGC / Ubac | Same class | Elevation ICGC / Ubac (diff, m) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pla de Beret ski area (Val d'Aran) | 42.70406, 0.93361 | 17.9 | 19.7 | 19.6 | +1.7 | <30 / <30 | yes | 1603 / 1604 (+1) |
| Besiberri Sud massif (Vall de Boi) | 42.60418, 0.84707 | 32.5 | 32.8 | 32.4 | -0.1 | 30-35 / 30-35 | yes | 2371 / 2372 (+1) |
| Puigmal (Ripolles) | 42.38453, 2.11863 | 37.9 | 35.6 | 35.7 | -2.3 | 35-40 / 35-40 | yes | 2859 / 2864 (+5) |
| Pedraforca (Bergueda) | 42.24084, 1.70193 | 43.3 | 43.3 | 47.3 | +4.0 | 40-45 / 45+ | **no** | 2399 / 2427 (+28) |
| Pica d'Estats (Pallars Sobira) | 42.66680, 1.39902 | 49.9 | 49.9 | 50.5 | +0.7 | 45+ / 45+ | yes | 3020 / 3020 (0) |

- Largest absolute difference: 4.0 degrees (limit 3). Mean signed difference: +0.8 degrees.
- Class agreement: 4 of 5.
- Elevation: all five within 30 m (largest 28 m, at Pedraforca).
- Pedraforca: Ubac reads 4.0 degrees higher, and 28 m higher. The ICGC 15 m column equals the 5 m
  one, so smoothing does not explain it. The Mapterhorn pixel there holds different heights than
  the ICGC cell, which points to the source data or to where the 14 m pixel falls on a steep face.
  This was not investigated further. It errs towards showing steeper, not flatter.

## Supplementary points

Twenty more cells from the same scan (four per band, in the five massifs), run with the same
code. They are not part of the verdict; they show the direction of the differences. Per-point
values are printed by the script.

| ICGC class | Points | Mean Ubac minus ICGC | Largest absolute | 3 degrees or more off |
| --- | --- | --- | --- | --- |
| below 30 | 4 | +0.6 | 2.4 | 0 |
| 30-35 | 4 | -0.1 | 1.0 | 0 |
| 35-40 | 4 | -1.3 | 4.2 | 1 |
| 40-45 | 4 | -1.6 | 4.0 | 1 |
| 45 and above | 4 | -6.3 | 12.4 | 2 |

The two large misses at 45 and above are on faces where ICGC reads 52.3 and 49.7 degrees and
Ubac reads 39.9 and 40.6 (Pedraforca and Puigmal). Both put terrain that ICGC puts in the top
class in the 35-40 class.

## Finding for a product decision

Where the terrain is steepest, Ubac can paint a face one or two classes lower than the 5 m ICGC
DEM gives, and in the sample it does so more often than the other way. The cause is probably
resolution: a 14 m pixel with a 3x3 window averages over a 42 m span. With 5 plus 20 points on
smooth faces this is a signal, not a measured rate. It matters because the layer is the first thing
a skier looks at, and under-reading the steepest terrain is the unsafe direction (constitution I).

Not done here: the algorithm is unchanged. Options for the product owner:

- state the resolution and the bias in the legend ("30 m class data, steep faces may read lower");
- raise DEM resolution where better data exists (ICGC 5 m in Catalonia would need a new data
  source, so it needs a decision and a budget);
- accept it for the first release and test with more points, including rough terrain.

## Conclusion

On smooth faces Ubac matches the ICGC 5 m DEM within 3 degrees at four of five control points and
matches the class at four of five. The fifth, Pedraforca, is 4.0 degrees high and changes class.
By the spec's own test (SC-002), the check fails. The supplementary points show that terrain at
45 degrees and above can read about 6 degrees low on average. The slope layer is a screening aid
based on a coarse DEM; it does not say that any slope is safe or that it is dangerous.
