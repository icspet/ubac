# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely>=2.1", "numpy"]
# ///
"""The ground between the regions of eaws-regions that no region covers, as GeoJSON.

Each service draws its own border, so narrow strips are left between two of them. The avalanche
view hatches them as "No bulletin": unpainted they could be read as ground without danger.

    uv run scripts/bulletin_gaps.py            writes the file
    uv run scripts/bulletin_gaps.py --check    fails if the file no longer fits the official shapes
"""

import argparse
import io
import json
import tarfile
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import box, mapping, shape

# The whole folder in one request: file by file GitLab soon answers 429.
ARCHIVE = (
    'https://gitlab.com/eaws/eaws-regions/-/archive/master/eaws-regions-master.tar.gz'
    '?path=public/micro-regions'
)
OUT = Path(__file__).parent.parent / 'apps/web/src/map/bulletin-gaps.geojson'
LAYERS = Path(__file__).parent.parent / 'packages/map-engine/src/bulletin/layers.ts'

# Metres and square metres.
WIDEST = 1000
SMALLEST_AREA = 10_000
# Share of the outline that runs along regions: under it, it is a bay in the outer border.
ENCLOSED = 0.9
# A region this near a gap is beside it.
TOUCHING = 5
SQUARE = 60_000
DEGREE = 111_320
SIMPLIFY = 10


def to_metres(c):
    return np.column_stack([c[:, 0] * DEGREE * np.cos(np.radians(c[:, 1])), c[:, 1] * DEGREE])


def to_degrees(c):
    lat = c[:, 1] / DEGREE
    return np.column_stack([c[:, 0] / DEGREE / np.cos(np.radians(lat)), lat])


def second_services() -> tuple[str, ...]:
    """The prefixes the map does not draw, from their one home in layers.ts."""
    listed = LAYERS.read_text(encoding='utf-8').split('SECOND_SERVICE = [')[1].split(']')[0]
    return tuple(name.strip(" '") for name in listed.replace('\n', '').split(',') if name.strip())


def collections(folder: Path | None):
    """The files of the official shapes, downloaded unless a folder has them."""
    if folder:
        for path in sorted(folder.glob('*.geojson.json')):
            yield json.loads(path.read_text(encoding='utf-8'))
        return
    with urllib.request.urlopen(ARCHIVE, timeout=120) as response:
        packed = io.BytesIO(response.read())
    with tarfile.open(fileobj=packed) as archive:
        for member in archive:
            if member.name.endswith('.geojson.json'):
                yield json.load(archive.extractfile(member))


def regions(day: str, folder: Path | None):
    """The shapes the map draws that day, in metres."""
    second = second_services()
    for collection in collections(folder):
        for feature in collection['features']:
            p = feature['properties']
            old = p.get('end_date') and p['end_date'] <= day
            future = p.get('start_date') and p['start_date'] > day
            if old or future or p['id'].startswith(second):
                continue
            flat = shapely.force_2d(shape(feature['geometry']))
            yield shapely.make_valid(shapely.transform(flat, to_metres))


def polygons(geometry):
    return [g for g in shapely.get_parts(geometry) if g.geom_type == 'Polygon']


def gaps_in(job) -> list[bytes]:
    x, y, near = job
    square = box(x * SQUARE, y * SQUARE, (x + 1) * SQUARE, (y + 1) * SQUARE)
    shapes = [shapely.from_wkb(g) for g in near]
    land = shapely.union_all(shapes)
    half = WIDEST / 2
    closed = land.buffer(half, quad_segs=3).buffer(-half, quad_segs=3)
    found = []
    for gap in polygons(closed.difference(land)):
        if gap.area < SMALLEST_AREA or not square.contains(gap.representative_point()):
            continue
        # Along one region alone it is a fjord or a river, and not a border drawn apart.
        if sum(region.distance(gap) < TOUCHING for region in shapes) < 2:
            continue
        beside = land.intersection(gap.buffer(30)).buffer(3)
        if gap.boundary.intersection(beside).length >= ENCLOSED * gap.boundary.length:
            found.append(shapely.to_wkb(gap))
    return found


def gaps(day: str, folder: Path | None):
    shapes = list(regions(day, folder))
    if not shapes:
        raise SystemExit('No shapes were read')
    tree = shapely.STRtree(shapes)
    west, south, east, north = (int(v // SQUARE) for v in shapely.total_bounds(shapes))
    jobs = []
    for x in range(west, east + 1):
        for y in range(south, north + 1):
            square = box(x * SQUARE, y * SQUARE, (x + 1) * SQUARE, (y + 1) * SQUARE)
            around = square.buffer(3 * WIDEST, join_style='mitre')
            near = [
                shapely.MultiPolygon(polygons(shapes[i].intersection(around)))
                for i in tree.query(around, 'intersects')
            ]
            if near:
                jobs.append((x, y, [shapely.to_wkb(g) for g in near]))
    with ProcessPoolExecutor(3) as pool:
        return [shapely.from_wkb(g) for some in pool.map(gaps_in, jobs, chunksize=2) for g in some]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--day', default=datetime.now(UTC).date().isoformat())
    parser.add_argument('--shapes', type=Path, help='a folder with the micro-regions files')
    args = parser.parse_args()
    found = gaps(args.day, args.shapes)
    total = sum(g.area for g in found) / 1e6
    print(f'{len(found)} gaps, {total:.1f} km2, on {args.day}')
    if args.check:
        kept = json.loads(OUT.read_text(encoding='utf-8'))
        old = shapely.transform(shape(kept['features'][0]['geometry']), to_metres)
        changed = shapely.union_all(found).symmetric_difference(shapely.make_valid(old)).area / 1e6
        print(f'{changed:.1f} km2 differ from the file, of {kept["day"]}')
        raise SystemExit(changed > total * 0.05)
    drawn = shapely.MultiPolygon([p for g in found for p in polygons(g.simplify(SIMPLIFY))])
    rounded = shapely.transform(drawn, lambda c: np.round(to_degrees(c), 5))
    feature = {'type': 'Feature', 'properties': {}, 'geometry': mapping(rounded)}
    text = json.dumps(
        {'type': 'FeatureCollection', 'day': args.day, 'features': [feature]},
        separators=(',', ':'),
    )
    OUT.write_text(text + '\n', encoding='utf-8', newline='\n')
    print(f'{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
