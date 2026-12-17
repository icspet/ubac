# Research: high-resolution slope data

Spike for the decision "make the slope layer faithful with 5 m data". Run on 2026-12-17 with the
tooling in `apps/web/validation/` (`hires.validation.ts`, `refs.ts`, `ubac.ts`). Nothing in the
product code changed. Every number below was printed by that script; run it with
`cd apps/web && npx vitest run --config vitest.validation.config.ts hires --silent=false`
(about 2 minutes, needs network and Chromium). No account, key or paid service was needed.

## Answer in short

1. Mapterhorn already serves z13 to z17 over the Pyrenees and most of the Alps, from national
   LiDAR and 2 to 5 m models, as 512 px Terrarium WebP tiles in regional PMTiles files. Ubac can
   read them with no hosting of its own. The code path (`createPointReader`, Horn) works on them
   unchanged.
2. Mapterhorn does not use ICGC data. In Catalonia it uses the Spanish national models (CNIG
   MDT02 and MDT05). So "ICGC 5 m" is not what Mapterhorn serves there, and the two disagree on
   rough terrain (see section 3).
3. Resolution helps, but only to a point and only on smooth faces. On rough short faces the
   error stays large at every zoom, and part of it comes from the data source, not the pixel size.
4. When zoomed out, computing slope from a downsampled DEM hides most of the steepest class
   (about 70 to 75 percent of class 45+ cells vanish at z10). Taking the maximum class per output
   pixel keeps all of them, and paints 1.7 to 3.6 times the true area.
5. Recommendation: one reader over Mapterhorn (planet z0-12 as the fallback, regional z13-14 where
   they exist), slope computed at z14 at most, max-class when zoomed out, and a coverage-driven
   resolution label. Hosting cost is zero, requests per tile and worker time do not change.

## 1. Mapterhorn high zoom

Source: https://mapterhorn.com/data-access, `https://download.mapterhorn.com/download_urls.json`
(459 archives), `https://download.mapterhorn.com/attribution.json` (151 sources).

- Layout: `planet.pmtiles` holds z0 to z12 (355.6 GB, the file Ubac reads today). Zoom 13 and up
  live in one archive per z6 tile, named `6-X-Y.pmtiles`, with X and Y from the tile coordinates
  (`X = x >> (z - 6)`). The whole Pyrenees from Aragon to the Cerdanya is in one file,
  `https://download.mapterhorn.com/6-32-23.pmtiles`: z13 to z17, 313.8 GB.
- Single tile endpoint also exists: `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`.
- Where only the global 30 m model exists there is no regional archive (the file for Toubkal,
  `6-30-26.pmtiles`, is not in the list). A missing archive or tile is the fallback signal.
- Licence: Mapterhorn adds none of its own. Each source keeps its licence and most ask for
  attribution (https://mapterhorn.com/faq). It says commercial use, caching and self-hosting are
  allowed, and the tile endpoint has no rate limit.
- Sources over the Pyrenees, from the coverage tiles
  (`https://single-archive-tiles.mapterhorn.com/coverage/{z}/{x}/{y}.mvt`, property `source`):
  Pla de Beret, Pedraforca, Puigmal, Aneto and Posets list `es2a` (MDT02, 2 m) and `es5a`/`es5c`
  (5 m); Pica d'Estats lists `es5a`/`es5c`; the French side lists `frrgealti1metro`,
  `frrgealti5metro` and `frhd2154c` (LiDAR HD 0.5 m); the Andorra summits list `es5a`/`es5c` and
  the French sources too. Coverage polygons overlap, so a point lists several sources. I assume
  the finest one wins; the Swiss result below agrees with that, but I did not confirm it with
  Mapterhorn.
- Tile bytes do not grow with zoom. Mean lossless WebP size over 3x3 tiles: Pica d'Estats 157 KB at
  z12, 160 KB at z13, 171 KB at z14, 182 KB at z15; Matterhorn 155, 154, 167, 185 KB.

## 2. Best open DEM per region

All of these are in Mapterhorn already (`attribution.json`), except where noted. "Host ourselves"
means what we would have to store to read the source directly. The answer is nothing if we go
through Mapterhorn.

| Region | Source in Mapterhorn | Resolution | Licence | Direct source format | Notes |
| --- | --- | --- | --- | --- | --- |
| Catalonia | CNIG MDT02 (`es2a`..), MDT05 (`es5a`..) | 2 m, 5 m | CC BY 4.0, "scne.es" | CNIG GeoTIFF | ICGC 5 m LiDAR is not in Mapterhorn (below) |
| Rest of Spain (Aragon, Navarra, Picos, Sierra Nevada) | CNIG MDT02, MDT05, MDT50 (`esmdt50*`) | 0.5, 2, 5 m | CC BY 4.0 | CNIG GeoTIFF, WCS `servicios.idee.es/wcs-inspire/mdt` | MDT50 only partial |
| Andorra | `es5a`/`es5c` and French polygons overlap it | unverified | CC BY 4.0 and Licence Ouverte | none found | IGN says its MDT excludes the Andorra sheets. No official Andorran open DEM found. Treat as unverified |
| France | RGE ALTI 1 m and 5 m, LiDAR HD 0.5 m (partial) | 5 m country-wide, 1 m partial, 0.5 m partial | Licence Ouverte 2.0 | IGN downloads, altimetry API | Attribution to IGN |
| Switzerland | swissALTI3D | 0.5 m | swisstopo Open Government Data | swisstopo, API `api3.geo.admin.ch/rest/services/height` | Attribution to swisstopo |
| Austria | `at1` (BEV ALS-DGM), Länder 1 m (Kärnten, Salzburg, Oberösterreich), `at10` | 1 m, 10 m | CC BY 4.0 | BEV and Länder downloads | Tirol and Vorarlberg not checked |
| Italy | Aosta 2 m, Bozen 2.5 m (CC0), Lombardia 5 m, Piemonte 5 m, Trentino 5 m (CC BY 2.5), TINITALY 10 m | 2 to 10 m | CC BY 4.0, CC0, CC BY 2.5 | regional portals | Veneto, Friuli not in the list |
| Germany (Alps) | Bayern 1 m | 1 m | per source | Bayern portal | licence not read |
| Slovenia | `si` ARSO | 1 m | CC BY 4.0 | ARSO | |
| Norway | `no` Kartverket | 1 m | CC BY 4.0 | Kartverket | Tromso z13 tile exists |
| Sweden | `se` Lantmateriet | 1 m | CC0 | Lantmateriet | Kebnekaise z13 tile exists |
| Elsewhere | `glo30` Copernicus | 30 m | Copernicus open licence | | z12 fallback |

Catalonia only, separate from Mapterhorn:

- ICGC "Model d'elevacions del terreny, LiDAR 5 m 2021-2023". GeoTIFF, EPSG:25831, float32, null
  -9999, 53,800 x 52,400 cells, 4.37 GB (`Content-Length 4369565862`, last modified 2026-05-04),
  `https://datacloud.icgc.cat/datacloud/model-elevacions-terreny/tif_unzip/model-elevacions-terreny-lidar-catalunya-5m-2021-2023.tif`.
  It is a Cloud Optimized GeoTIFF: 512 px tiles, deflate with predictor 2, 8 overview levels
  (10,918 tiles at full size), and it answers HTTP range requests. The spike read it with
  `geotiff` without downloading it. Finer versions (2 m, 1 m, 0.5 m) sit in the same folder.
- Licence: ICGC geoinformation is CC BY 4.0 and the user must cite the source in all cases
  (https://icgc.cat/en/Web/Help/Re-use-of-the-information). The pages give an example for
  derived products, "map derived from ... of the ICGC, used under CC BY 4.0". Exact wording for
  elevation models still needs confirming on the product page.
- The old services are gone or going: the DEM WCS (`icc_mdt`) and the old elevation WMS return
  404; the new WMS `https://geoserveis.icgc.cat/servei/catalunya/elevacions-territorial/wms`
  returns only 8 bit shaded images, not heights.

### Adding ICGC 5 m at z13 and z14: effort and size

- Two ways. (a) Ask Mapterhorn to add the ICGC model as a source (they take dataset requests as
  GitHub issues, https://mapterhorn.com/faq). Cost to us: an issue. Timing is theirs. (b) Build the
  tiles ourselves: reproject to Web Mercator, encode Terrarium, write 512 px lossless WebP tiles,
  pack into PMTiles for z13 and z14. Mapterhorn's pipeline is open source and could be reused;
  I did not run it. Expect days of the owner's time, not hours, plus a disk of about 20 GB for the
  intermediate files (estimate).
- Size, from the measured 160 to 170 KB per tile: Catalonia is about 32,000 km², a z14 tile at
  42.5 N covers about 3.25 km², so about 10,000 tiles, about 1.7 GB at z14 and 0.4 GB at z13. The
  Pyrenees alone would be about a quarter of that. These are estimates from tile counts, not
  a built archive.
- Hosting under constitution VI (50 EUR a month): Cloudflare R2 lists $0.0185 per GB-month, free
  egress, $0.36 per million reads, and a free tier of 10 GB and 10 million reads
  (https://developers.cloudflare.com/r2/pricing/). Two GB costs under $0.04 a month. Hosting is not
  the obstacle. The obstacle is keeping a second tile pipeline alive.

## 3. Fidelity

Method. Ubac value: `createPointReader` (Horn over the 3x3 pixels around the point) at the DEM
zoom named, over the real archives, with the WebP decoded in Chromium as in the app. Reference:
Horn on 5 m spacing (15 m window) from the official source named in each table. Bands are the
class of the reference, so a bin picked on the reference shows regression to the mean (low bins
read high, high bins read low) even for a noisy but unbiased reader. "Read lower class" counts
points where Ubac shows a lower class than the reference, the direction that matters for
constitution I. Pass line from SC-002 is under 3 degrees.

Points. Catalonia smooth: the 5 control and 20 extra points of `validation.md` (25). Catalonia
rough: 16 new cells, two per massif in eight massifs (Pica d'Estats, Besiberri Sud, Puigmal,
Pedraforca, Pla de Beret, Tuc de Colomers, Montsent de Pallars, Comaloforno), chosen as the cells
steeper than 38 degrees with the largest spread of slope over a 35 m window. They are cliffs,
rock bands, gully walls and in one massif (Pla de Beret) cuts in a ski area. Massif coordinates
for the scan are approximate; the point coordinates are exact (`points.ts`). Other regions: a 3x3
grid 150 m apart around each summit, no selection on slope.

Cases. (a) Mapterhorn z12. (b) Mapterhorn z13 to z16. (c) the ICGC 5 m grid sampled bilinearly
at the pixel size Ubac would have (14.1 m, 7.0 m, 3.5 m at 42.5 N), then the same Horn.

### Catalonia, per band, smooth points (ICGC 5 m reference)

| Case | Band | n | Mean diff | Mean abs | Max abs | Within 3 deg | Same class | Read lower class |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a) Mapterhorn z12 | below 30 | 5 | +0.9 | 1.4 | 2.4 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0.1 | 0.6 | 1.0 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | -1.5 | 1.9 | 4.2 | 4/5 | 4/5 | 1 |
| | 40-45 | 5 | -0.5 | 2.1 | 4.0 | 3/5 | 3/5 | 1 |
| | 45+ | 5 | -4.9 | 5.2 | 12.4 | 3/5 | 3/5 | 2 |
| | 30+ | 20 | -1.7 | 2.4 | 12.4 | 15/20 | 15/20 | 4 |
| b) Mapterhorn z14 | below 30 | 5 | -0.2 | 0.9 | 1.6 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0.1 | 0.8 | 1.7 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | +0.3 | 0.7 | 1.2 | 5/5 | 5/5 | 0 |
| | 40-45 | 5 | 0.0 | 1.8 | 2.6 | 5/5 | 4/5 | 0 |
| | 45+ | 5 | -3.1 | 5.0 | 17.2 | 4/5 | 4/5 | 1 |
| | 30+ | 20 | -0.7 | 2.1 | 17.2 | 19/20 | 18/20 | 1 |
| c) ICGC at z12 pixel | 30+ | 20 | -1.3 | 1.6 | 8.7 | 17/20 | 16/20 | 4 |
| c) ICGC at z13 pixel | 30+ | 20 | -0.8 | 1.1 | 4.6 | 18/20 | 18/20 | 2 |
| c) ICGC at z14 pixel | below 30 | 5 | -0.2 | 0.4 | 1.0 | 5/5 | 5/5 | 0 |
| | 30-35 | 5 | -0.3 | 0.4 | 1.2 | 5/5 | 5/5 | 0 |
| | 35-40 | 5 | 0.0 | 0.3 | 0.6 | 5/5 | 5/5 | 0 |
| | 40-45 | 5 | +0.2 | 0.3 | 1.1 | 5/5 | 5/5 | 0 |
| | 45+ | 5 | 0.0 | 0.6 | 1.4 | 5/5 | 5/5 | 0 |
| | 30+ | 20 | -0.1 | 0.4 | 1.4 | 20/20 | 20/20 | 0 |

Mapterhorn at other zooms, 30+ rows, smooth points: z13 mean abs 2.2, 16/20 within 3 deg;
z15 mean abs 3.5, 12/20; z16 mean abs 4.7, 7/20.

### Catalonia, rough points (16)

| Case | Band | n | Mean diff | Mean abs | Max abs | Within 3 deg | Same class | Read lower class |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a) Mapterhorn z12 | 35-40 | 3 | -16.1 | 16.1 | 17.6 | 0/3 | 0/3 | 3 |
| | 40-45 | 6 | -1.6 | 12.0 | 20.9 | 0/6 | 0/6 | 4 |
| | 45+ | 7 | -2.9 | 10.0 | 22.6 | 1/7 | 5/7 | 2 |
| | all | 16 | -4.9 | 11.9 | 22.6 | 1/16 | 5/16 | 9 |
| b) Mapterhorn z13 | all | 16 | -0.6 | 9.3 | 32.1 | 3/16 | 8/16 | 6 |
| b) Mapterhorn z14 | 35-40 | 3 | -2.3 | 2.3 | 3.2 | 2/3 | 3/3 | 0 |
| | 40-45 | 6 | -5.0 | 7.5 | 15.8 | 2/6 | 2/6 | 3 |
| | 45+ | 7 | +0.5 | 8.7 | 19.8 | 2/7 | 5/7 | 2 |
| | all | 16 | -2.1 | 7.0 | 19.8 | 6/16 | 10/16 | 5 |
| b) Mapterhorn z15 | all | 16 | -1.9 | 6.0 | 16.9 | 6/16 | 10/16 | 3 |
| b) Mapterhorn z16 | all | 16 | -1.8 | 9.5 | 18.5 | 2/16 | 5/16 | 6 |
| c) ICGC at z12 pixel | all | 16 | -4.1 | 11.5 | 22.4 | 1/16 | 5/16 | 9 |
| c) ICGC at z13 pixel | all | 16 | 0.0 | 8.2 | 34.8 | 3/16 | 7/16 | 7 |
| c) ICGC at z14 pixel | 35-40 | 3 | -0.9 | 1.5 | 2.6 | 3/3 | 2/3 | 0 |
| | 40-45 | 6 | -4.0 | 4.7 | 13.6 | 4/6 | 4/6 | 2 |
| | 45+ | 7 | +1.4 | 3.1 | 8.6 | 4/7 | 6/7 | 1 |
| | all | 16 | -1.0 | 3.4 | 13.6 | 11/16 | 12/16 | 3 |

What this shows:

- At z12 the 14 m pixel is the limit. ICGC resampled to the same pixel size gives almost the same
  errors (rough: mean abs 11.5 against 11.9). Better data would not help at z12.
- Moving to z14 helps a lot on smooth faces (30+ within 3 degrees: 15/20 to 19/20) and halves the
  error on rough ones with Mapterhorn data (11.9 to 7.0), and with ICGC data cuts it to 3.4.
- On rough faces Mapterhorn z14 (7.0) is worse than ICGC at the same pixel size (3.4). The gap is
  the data: CNIG MDT02/MDT05 against ICGC LiDAR 2021-2023, different survey years and processing.
  Putting the ICGC model into the tiles would buy about 3.6 degrees of mean absolute error on rough
  terrain at z14. I did not test it in a built archive; this is the resampled-ICGC result.
- Going finer than z14 makes it worse. At z15 and z16 the 3x3 window shrinks to 5 m and 2.5 m and
  starts to measure boulders and ledges, while the reference window is 15 m. This is a scale
  mismatch more than an error, but a skier looking for a 30 degree line wants the 10 to 15 m scale.
  Suggested cap: compute slope from z14 data and overscale above.
- The under-reading at 45+ is not gone at z14 for rough terrain: 2 of 7 points read a lower class,
  worst case 19.8 degrees. Higher resolution reduces it but does not remove it.

### Other regions, Mapterhorn against the official source (3x3 grids around summits)

Reference per region: Aragon is `servicios.idee.es/wcs-inspire/mdt` coverage `Elevacion25830_5`
(MDT05, 5 m); France is the IGN altimetry service `resource=ign_rge_alti_wld` sampled at 1 m
over 15 m and fitted with a plane (nearest-cell values, resolution varies by source); Switzerland
is the swisstopo height service, 5 m spacing. Aragon uses MDT05 as reference while Mapterhorn
serves MDT02 there, so part of the gap is the source. No independent reference exists for
Andorra.

| Region | Points | Zoom | Mean diff (all) | Mean abs (all) | Within 3 deg | Same class | Read lower class | 30+ mean abs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aragon | 27 | z12 | -1.4 | 3.0 | 13/27 | 19/27 | 7 | 3.8 |
| | | z13 | +0.8 | 3.0 | 15/27 | 21/27 | 3 | 2.9 |
| | | z14 | +0.7 | 4.2 | 11/27 | 22/27 | 2 | 4.4 |
| | | z15 | 0.0 | 6.0 | 6/27 | 18/27 | 4 | 6.4 |
| French Pyrenees | 26 | z12 | +4.2 | 5.2 | 15/26 | 19/26 | 1 | 5.0 |
| | | z13 | +3.1 | 5.6 | 9/26 | 18/26 | 2 | 5.2 |
| | | z14 | +2.5 | 6.6 | 7/26 | 18/26 | 3 | 6.3 |
| | | z15 | +1.6 | 6.3 | 7/26 | 17/26 | 4 | 6.4 |
| French Alps (La Meije) | 9 | z12 | -2.7 | 3.2 | 6/9 | 8/9 | 1 | 2.4 |
| | | z14 | -2.0 | 4.3 | 6/9 | 7/9 | 1 | 3.4 |
| Swiss Alps | 27 | z12 | -1.1 | 4.1 | 13/27 | 24/27 | 2 | 4.3 |
| | | z13 | -1.0 | 2.9 | 16/27 | 24/27 | 2 | 2.4 |
| | | z14 | +0.5 | 2.5 | 19/27 | 24/27 | 1 | 2.4 |
| | | z15 | +0.3 | 5.0 | 9/27 | 23/27 | 2 | 4.9 |

Of the Swiss points 20 are in the 45+ band (Matterhorn, Jungfrau and Bernina grids): z12 8/20
within 3 degrees, z13 12/20, z14 14/20, z15 4/20. Here resolution clearly pays: swissALTI3D is
0.5 m LiDAR and the reference is a different service on the same source.

Reading the French and Aragon rows with care:

- Higher zoom does not improve them. The references are 5 m models or 15 m plane fits, and the
  reference service is not guaranteed to be the same dataset as the tiles (RGE ALTI against LiDAR HD
  in Mapterhorn). The French "within 3 degrees" rates of 7/26 at z14 mean my reference and the tile
  disagree on terrain nobody would call close to the limit, so this reference is weaker evidence
  than the Catalan and Swiss ones. I did not find a reference of known resolution for France that
  needs no account. The result is "not demonstrated", not "worse".
- The positive mean diff in the French low bands (below 30) is partly the binning effect noted above.
- Andorra: the z13 to z15 readings differ from the z12 reading by 3.6 to 5.2 degrees mean absolute
  over 18 grid cells, so the regional archive holds finer content there than the planet file
  (z12 against z12 is 0.0 by construction). I cannot say it is accurate.

## 4. Zoomed-out views

ICGC 5 m, three 4 km windows (Pica d'Estats, Pedraforca, Besiberri Sud). Full-resolution slope is
Horn on 5 m. For each view zoom the output pixel is a block of cells (55 m at z10, 30 m at z11,
15 m at z12; block size is rounded to whole 5 m cells).

- A, downsample the DEM: mean height per block, then the engine's `slopeDegrees` on the coarse grid
  (what a tile built at that zoom does).
- B, full resolution then max: Horn at 5 m, then the maximum slope per block sets the class.

Class 45+ (first number for A, second for B):

| Window | Zoom | Class 45+ cells (5 m) | Share of them drawn as 45+ | Painted 45+ area over true area | Blocks holding a 45+ cell but drawn lower |
| --- | --- | --- | --- | --- | --- |
| Pica d'Estats | z10 | 129,745 | A 27%, B 100% | A 0.50, B 3.06 | A 86% |
| | z11 | 131,323 | A 47%, B 100% | A 0.69, B 2.35 | A 72% |
| | z12 | 131,323 | A 67%, B 100% | A 0.85, B 1.67 | A 51% |
| Pedraforca | z10 | 79,845 | A 31%, B 100% | A 0.46, B 3.63 | A 87% |
| | z11 | 80,115 | A 48%, B 100% | A 0.68, B 2.55 | A 74% |
| | z12 | 80,115 | A 65%, B 100% | A 0.84, B 1.73 | A 53% |
| Besiberri Sud | z10 | 119,302 | A 26%, B 100% | A 0.70, B 3.38 | A 83% |
| | z11 | 121,378 | A 50%, B 100% | A 0.87, B 2.45 | A 69% |
| | z12 | 121,378 | A 69%, B 100% | A 0.93, B 1.69 | A 49% |

For every class from 30 up taken together (the painted terrain), A draws 74 to 75 percent at z10
(Pica d'Estats, Pedraforca) and 69 percent at Besiberri; 79 to 84 percent at z11; 86 to 91 percent
at z12. B overpaints class 30 and up by 1.45, 1.42 and 1.65 times at z10, and by 1.18 to 1.31 times
at z12.

So downsampling loses most of the steepest class when zoomed out, as feared: at z10 about 7 in
10 cells of 45+ disappear. Max-class never loses one, by construction, and at z12 the extra paint
is 1.7 times the true 45+ area. At z10 it is 3 to 3.6 times: a ridge line of steep cells becomes a
broad band. That is the conservative direction but it is not neutral. Options not measured: a
threshold on the share of steep cells in a block (for example paint 45+ if 10 percent of the cells
reach it), which sits between A and B. Worth a measurement before choosing.

## 5. Recommendation

One approach: read Mapterhorn at the best zoom it has, compute slope at that data, paint with
max-class when zoomed out, and tell the user which resolution applies.

1. Source. Keep `planet.pmtiles` for z0 to z12. For map zoom 13 and above, route DEM tile
   requests to the regional archive `6-X-Y.pmtiles` (tile math in `ubac.ts`), and fall back to the
   planet tile (overscaled) when the archive or the tile does not exist. Compute slope on data up
   to z14 and overscale above: z15 and z16 got worse in Catalonia, Aragon and Switzerland.
2. Do not host anything for the first version. Cost: zero. Dependency: Mapterhorn's free endpoint
   and Cloudflare. Their FAQ allows self-hosting if that changes. Self-hosting only the Pyrenees
   and Alps z13-z14 slices would be tens of GB, still cheap on R2 (about $0.0185 per GB-month).
3. Ask Mapterhorn to add the ICGC LiDAR model. Result expected, from case (c): rough-terrain mean
   absolute error 7.0 to about 3.4 degrees at z14 in Catalonia. It costs one GitHub issue and
   needs no hosting. Building our own tiles is the fallback and is a pipeline to maintain, which
   the 5 hours a week of constitution VII does not favour.
4. Zoomed out, compute slope at z14 (or the finest available) and take the maximum class per
   output pixel when the map is below z12. Needs a decision on overpaint (1.7 times at z12, 3
   to 3.6 times at z10) and a measurement of a share threshold. This is a change to the slope tile
   protocol, not to the data.
5. Costs measured in the Chromium harness: a slope tile needs 5 DEM tiles (centre and 4
   neighbours) at any zoom, the same as today. Mean tile size 157 to 187 KB, so about 0.8 to 0.9 MB
   per slope tile at z13 to z16 against 0.8 MB at z12. WebP decode in Chromium: 22.8 ms at z12,
   24.3 ms at z14, 24.7 ms at z15 per tile (headless, including a base64 round trip, so an upper
   bound for the decode alone). `slopeDegreesPadded` for 512x512: median 14.4 ms in Node, independent
   of zoom. The extra cost of high zoom is a few milliseconds per tile and one more archive
   header and directory fetch per z6 region. The first fetch of a regional archive directory was
   not timed.

### Outside Catalonia

- Aragon, Navarra, rest of Spain: MDT02 and MDT05 in Mapterhorn. Fidelity at z13 is comparable
  to z12 against MDT05 (mean abs 3.0 both); the reference is lower resolution than the tiles, so
  this is a lower bound on what z13 and z14 deliver.
- France: RGE ALTI 5 m country-wide, 1 m and 0.5 m partial, in Mapterhorn. Agreement with the
  IGN service is weak in my test and does not improve with zoom, for reasons that look like
  reference quality. Needs a better reference before claiming a number.
- Andorra: no official open DEM found; tiles exist at z13 and differ from z12. Label as unverified.
- Switzerland, Austria, Italy (regional), Slovenia, Norway, Sweden: high-resolution data in
  Mapterhorn; Swiss z14 verified (14/20 within 3 degrees on 45+ terrain, mean abs 2.4).
  Austria, Italy, Norway and Sweden were not measured, only confirmed present (z13 tiles exist at
  Tromso and Kebnekaise, coverage lists at Grossglockner and the Dolomites).
- Elsewhere: z12 and 30 m. The honest fallback is to say so.

### What the legend and map must say

- Every view shows the resolution in use, not a generic claim. Mapterhorn publishes coverage as
  vector tiles with a `source` per polygon; join it to `attribution.json` (the FAQ allows hosting
  our copy) to show, for the centre of the view, text like "Slope from CNIG MDT02, 2 m, z14" or
  "Slope from Copernicus GLO-30, 30 m". Overlapping polygons need a rule for which wins; I
  assumed the finest and it agrees with the Swiss data, but it is not documented by Mapterhorn.
- Attribution per source in the map credit (CC BY 4.0 and the open licences above), as the
  constitution requires.
- The legend keeps "Slope is not avalanche danger." and adds the resolution and the paint rule
  ("steepest class in each pixel when zoomed out" if max-class is chosen).
- Never imply a slope is safe or that an unpainted slope is below a threshold. Where the data is
  30 m, say it is coarse and steep short faces can read low; this study measured up to 22 degrees
  low on rough faces at z12.

## Limits of this study

- 25 smooth and 16 rough points in Catalonia, 27 or fewer per other region. Small samples; bands
  have 3 to 7 points. Treat the per-band numbers as signs, not rates.
- Smooth points were chosen for smoothness; rough points were chosen to be hard. Real terrain is in
  between.
- The ICGC reference is a 15 m window of a 5 m model. A skier's 30 degree question may live at a
  different scale.
- Mapterhorn's input dates differ from the ICGC survey. Differences include real terrain change.
- Not measured: first-load latency of regional archives, behaviour near archive borders, mobile
  timings (Chromium desktop only), Austria, Italy, Norway, Sweden, Germany.
