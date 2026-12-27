"""Forest and water tiles of the winter map (spec 019, T008), from ESA WorldCover 2021.

One PMTiles archive per region, zooms 9 to 12, every tile that overlaps the region's box. A tile is
514 px: its 512 and one more on each side, so that it can be read without its neighbours. Its red
channel holds 0 (no data), 1 (open ground), 2 (trees) or 3 (water).

    uv run --with rasterio --with numpy --with pillow --with pmtiles \
        scripts/forest_tiles.py C:/Users/you/ubac-data/forest

WorldCover is read in windows, one zoom 9 tile of ground at a time. Finished tiles are kept under
`work/` until the archive is written, so a stopped run goes on from where it was. A read that fails
stops the run: it is never written as ground with no data.

Credit (CC BY 4.0): see ATTRIBUTION.
"""

import io
import math
import shutil
import sys
import time
import urllib.error
import urllib.request
from functools import cache
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds

ATTRIBUTION = (
    'Adapted from © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data '
    '(2021) processed by ESA WorldCover consortium'
)
SOURCE = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map'
# The same boxes as `REGIONS` in packages/slope-build/src/regions.ts: west, south, east, north.
REGIONS = {'pyrenees': (-2.0, 42.2, 3.4, 43.1), 'alps': (5.5, 43.8, 15.5, 48.0)}
MIN_ZOOM, BLOCK_ZOOM, MAX_ZOOM = 9, 9, 12
SIZE, BORDER = 512, 1
NO_DATA, OPEN, TREES, WATER = 0, 1, 2, 3
# WorldCover classes: 10 is tree cover and 80 permanent water. 0 is no data.
CLASSES = np.full(256, OPEN, dtype='uint8')
CLASSES[[0, 10, 80]] = NO_DATA, TREES, WATER
# Half the width of the Web Mercator world, in its metres.
HALF = 20037508.342789244
# Pixels of the finest zoom around a block: one pixel of the coarsest, which is this many.
MARGIN = BORDER * 2 ** (MAX_ZOOM - MIN_ZOOM)


def columns_and_rows(bbox, z):
    """The tiles of zoom z that overlap a box."""
    west, south, east, north = bbox
    n = 2**z

    def x(lon):
        return (lon + 180) / 360 * n

    def y(lat):
        return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n

    return (
        range(math.floor(x(west)), math.ceil(x(east))),
        range(math.floor(y(north)), math.ceil(y(south))),
    )


@cache
def exists(url):
    """Whether WorldCover has this 3 degree tile: it has none where there is only sea."""
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=30):
                return True
        except urllib.error.HTTPError as error:
            if error.code in (403, 404):
                return False
            failure = error
        except (urllib.error.URLError, TimeoutError) as error:
            failure = error
        time.sleep(2**attempt)
    raise RuntimeError(f'Cannot reach {url}: {failure}')


def sources(bounds):
    """The URLs of the 3 degree tiles under Web Mercator bounds."""
    west, south, east, north = transform_bounds('EPSG:3857', 'EPSG:4326', *bounds)
    for lat in range(math.floor(south / 3) * 3, math.ceil(north / 3) * 3, 3):
        for lon in range(math.floor(west / 3) * 3, math.ceil(east / 3) * 3, 3):
            name = (
                f'{"N" if lat >= 0 else "S"}{abs(lat):02d}{"E" if lon >= 0 else "W"}{abs(lon):03d}'
            )
            url = f'{SOURCE}/ESA_WorldCover_10m_2021_v200_{name}_Map.tif'
            if exists(url):
                yield url


def read_block(x, y):
    """The values of a block tile and a margin, at the pixels of the finest zoom."""
    pixels = SIZE * 2 ** (MAX_ZOOM - BLOCK_ZOOM)
    metre = 2 * HALF / (SIZE * 2**MAX_ZOOM)
    side = pixels + 2 * MARGIN
    west = -HALF + (x * pixels - MARGIN) * metre
    north = HALF - (y * pixels - MARGIN) * metre
    transform = from_origin(west, north, metre, metre)
    bounds = (west, north - side * metre, west + side * metre, north)
    classes = np.zeros((side, side), 'uint8')
    for url in sources(bounds):
        part = np.zeros_like(classes)
        for attempt in range(5):
            try:
                with rasterio.open(url) as source:
                    reproject(
                        rasterio.band(source, 1),
                        part,
                        dst_transform=transform,
                        dst_crs='EPSG:3857',
                        src_nodata=0,
                        dst_nodata=0,
                        resampling=Resampling.nearest,
                    )
                break
            except rasterio.errors.RasterioError as error:
                if attempt == 4:
                    raise RuntimeError(f'Cannot read {url}: {error}') from error
                time.sleep(2**attempt)
        classes = np.where(classes == 0, part, classes)
    return CLASSES[classes]


def halve(values):
    """One zoom out: the most frequent of each 2 x 2. A tie goes to the lower value."""
    h, w = values.shape
    four = values.reshape(h // 2, 2, w // 2, 2)
    counts = np.stack([(four == v).sum((1, 3), dtype='uint8') for v in range(4)])
    return counts.argmax(0).astype('uint8')


def encode(tile):
    out = io.BytesIO()
    Image.fromarray(tile).convert('RGB').save(out, 'WEBP', lossless=True, method=4)
    return out.getvalue()


def cut(block, bbox, x, y, work):
    """Writes the tiles of every zoom that a block holds and the region has."""
    values = block
    margin = MARGIN
    for z in range(MAX_ZOOM, MIN_ZOOM - 1, -1):
        per_block = 2 ** (z - BLOCK_ZOOM)
        columns, rows = columns_and_rows(bbox, z)
        for tx in range(x * per_block, (x + 1) * per_block):
            for ty in range(y * per_block, (y + 1) * per_block):
                if tx not in columns or ty not in rows:
                    continue
                left = margin + (tx - x * per_block) * SIZE - BORDER
                top = margin + (ty - y * per_block) * SIZE - BORDER
                side = SIZE + 2 * BORDER
                path = work / f'{z}-{tx}-{ty}.webp'
                part = path.with_suffix('.tmp')
                part.write_bytes(encode(values[top : top + side, left : left + side]))
                part.replace(path)
        if z > MIN_ZOOM:
            values = halve(values)
            margin //= 2


def assemble(region, bbox, work, target):
    tiles = []
    for path in work.glob('*.webp'):
        z, x, y = (int(part) for part in path.stem.split('-'))
        tiles.append((zxy_to_tileid(z, x, y), path))
    expected = sum(
        len(columns) * len(rows)
        for columns, rows in (columns_and_rows(bbox, z) for z in range(MIN_ZOOM, MAX_ZOOM + 1))
    )
    if len(tiles) != expected:
        raise RuntimeError(f'{region}: {len(tiles)} tiles, expected {expected}')
    part = target.with_suffix('.tmp')
    west, south, east, north = bbox
    with part.open('wb') as file:
        writer = Writer(file)
        for tile_id, path in sorted(tiles):
            writer.write_tile(tile_id, path.read_bytes())
        writer.finalize(
            {
                'tile_type': TileType.WEBP,
                'tile_compression': Compression.NONE,
                'min_lon_e7': int(west * 1e7),
                'min_lat_e7': int(south * 1e7),
                'max_lon_e7': int(east * 1e7),
                'max_lat_e7': int(north * 1e7),
                'center_zoom': MIN_ZOOM,
                'center_lon_e7': int((west + east) / 2 * 1e7),
                'center_lat_e7': int((south + north) / 2 * 1e7),
            },
            {
                'attribution': ATTRIBUTION,
                'source': 'ESA WorldCover 10 m 2021 v200, https://doi.org/10.5281/zenodo.7254221',
                'values': {'0': 'no data', '1': 'open', '2': 'trees', '3': 'water'},
                'tile_size': SIZE + 2 * BORDER,
            },
        )
    part.replace(target)
    print(f'{target.name}: {len(tiles)} tiles, {target.stat().st_size / 1e6:.1f} MB', flush=True)


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    env = rasterio.Env(
        AWS_NO_SIGN_REQUEST='YES',
        GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
        CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',
        GDAL_HTTP_MAX_RETRY=4,
        GDAL_HTTP_RETRY_DELAY=2,
        GDAL_CACHEMAX=256,
    )
    with env:
        for region, bbox in REGIONS.items():
            target = out / f'forest-{region}.pmtiles'
            if target.exists():
                print(f'{target.name} is there already: delete it to build it again')
                continue
            work = out / 'work' / region
            work.mkdir(parents=True, exist_ok=True)
            columns, rows = columns_and_rows(bbox, BLOCK_ZOOM)
            blocks = [(x, y) for x in columns for y in rows]
            for i, (x, y) in enumerate(blocks, 1):
                done = work / f'block-{x}-{y}.done'
                if done.exists():
                    continue
                start = time.time()
                cut(read_block(x, y), bbox, x, y, work)
                done.touch()
                print(f'{region} {i}/{len(blocks)} {time.time() - start:.0f} s', flush=True)
            assemble(region, bbox, work, target)
            shutil.rmtree(work)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
