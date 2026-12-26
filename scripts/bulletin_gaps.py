# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely>=2.1", "numpy"]
# ///
"""The ground between the regions of eaws-regions that no region covers, as GeoJSON.

Each service draws its own border, so narrow strips are left between two of them. The avalanche
view hatches them as "No bulletin": unpainted they could be read as ground without danger. Where a
second service publishes for a strip, that part carries its region and is painted by its level.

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
# A hole with regions all round is taken whole up to this width: hatched only at its edges, its
# middle would read as ground without danger.
WIDEST_HOLE = 2000
SMALLEST_AREA = 10_000
# Share of the outline that runs along regions: under it, it is a bay in the outer border.
ENCLOSED = 0.9
# A region this near a gap is beside it.
TOUCHING = 5
SQUARE = 60_000
DEGREE = 111_320
SIMPLIFY = 10
# Square kilometres of the file that may lie over drawn regions: about twice what `SIMPLIFY` leaves.
MOST_OVER = 0.6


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
    """The shapes of that day by id, in metres: those the map draws, and the second services'."""
    drawn, others = [], []
    second = second_services()
    for collection in collections(folder):
        for feature in collection['features']:
            p = feature['properties']
            old = p.get('end_date') and p['end_date'] <= day
            future = p.get('start_date') and p['start_date'] > day
            if old or future:
                continue
            flat = shapely.force_2d(shape(feature['geometry']))
            whole = shapely.make_valid(shapely.transform(flat, to_metres))
            if p['id'].startswith(second):
                others.append((p['id'], whole))
            else:
                drawn.append(whole)
    return drawn, others


def polygons(geometry):
    """Every polygon in it, also those of a collection's multipolygons."""
    parts = shapely.get_parts(shapely.get_parts(geometry))
    return [g for g in parts if g.geom_type == 'Polygon']


def gaps_in(job) -> list[bytes]:
    x, y, near = job
    square = box(x * SQUARE, y * SQUARE, (x + 1) * SQUARE, (y + 1) * SQUARE)
    shapes = [shapely.from_wkb(g) for g in near]
    land = shapely.union_all(shapes)
    half = WIDEST / 2
    closed = land.buffer(half, quad_segs=3).buffer(-half, quad_segs=3)
    holes = [
        hole
        for part in polygons(land)
        for hole in map(shapely.Polygon, part.interiors)
        if hole.buffer(-WIDEST_HOLE / 2).is_empty
    ]
    # A hole can hold ground of a region that is an island in it.
    whole = [p for hole in holes for p in polygons(hole.difference(land))]
    strips = polygons(closed.difference(shapely.union_all([land, *whole])))
    found = []
    for gap in whole + strips:
        if gap.area < SMALLEST_AREA or not square.contains(gap.representative_point()):
            continue
        # Along one region alone it is a fjord or a river, and not a border drawn apart.
        if sum(region.distance(gap) < TOUCHING for region in shapes) < 2:
            continue
        beside = land.intersection(gap.buffer(30)).buffer(3)
        if gap.boundary.intersection(beside).length >= ENCLOSED * gap.boundary.length:
            found.append(shapely.to_wkb(gap))
    return found


def gaps(shapes):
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


def by_region(found, others):
    """The gaps split by the second service's region that covers them; '' where none does."""
    split = {'': []}
    tree = shapely.STRtree([region for _, region in others])
    for gap in found:
        left = gap
        for i in sorted(tree.query(gap, 'intersects')):
            name, region = others[i]
            inside = polygons(left.intersection(region))
            if inside:
                split.setdefault(name, []).extend(inside)
                left = left.difference(region)
        split[''].extend(polygons(left))
    return split


def uncovered(wanted, there):
    """The pieces of over a hectare that have less than half of their ground in the others."""
    if not there:
        return [p for p in wanted if p.area >= SMALLEST_AREA]
    tree = shapely.STRtree(there)
    return [
        p
        for p in wanted
        if p.area >= SMALLEST_AREA
        and p.intersection(shapely.union_all([there[i] for i in tree.query(p, 'intersects')])).area
        < p.area / 2
    ]


def check(split, drawn) -> bool:
    """Whether the file still has every gap, no other, and nothing over a drawn region."""
    kept = json.loads(OUT.read_text(encoding='utf-8'))
    old = {
        f['properties'].get('id', ''): polygons(
            shapely.make_valid(shapely.transform(shape(f['geometry']), to_metres))
        )
        for f in kept['features']
    }
    fits = True
    for name in sorted(old.keys() | split.keys()):
        now, before = split.get(name, []), old.get(name, [])
        for what, pieces in (('missing', uncovered(now, before)), ('old', uncovered(before, now))):
            for piece in pieces:
                fits = False
                ((x, y),) = to_degrees(np.array(piece.representative_point().coords))
                where = f'{y:.4f} N {x:.4f} E'
                print(f'{what}: {piece.area / 1e6:.2f} km2 at {where} {name}')
    tree = shapely.STRtree(drawn)
    over = 0
    for piece in (p for pieces in old.values() for p in pieces):
        beside = [drawn[i] for i in tree.query(piece, 'intersects')]
        over += piece.intersection(shapely.union_all(beside)).area / 1e6
    print(f'{over:.2f} km2 of the file of {kept["day"]} lie over drawn regions')
    return fits and over <= MOST_OVER


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--day', default=datetime.now(UTC).date().isoformat())
    parser.add_argument('--shapes', type=Path, help='a folder with the micro-regions files')
    args = parser.parse_args()
    drawn, others = regions(args.day, args.shapes)
    if not drawn:
        raise SystemExit('No shapes were read')
    split = by_region(gaps(drawn), others)
    for what, pieces in (
        ('with no bulletin', split['']),
        ('of a second service', [p for name, ps in split.items() if name for p in ps]),
    ):
        area = sum(p.area for p in pieces) / 1e6
        print(f'{len(pieces)} gaps {what}, {area:.1f} km2, on {args.day}')
    if args.check:
        raise SystemExit(not check(split, drawn))
    features = []
    for name, pieces in sorted(split.items()):
        simple = shapely.union_all([g.simplify(SIMPLIFY) for g in pieces])
        simple = shapely.MultiPolygon(polygons(simple))
        rounded = shapely.transform(simple, lambda c: np.round(to_degrees(c), 5))
        properties = {'id': name} if name else {}
        features.append({'type': 'Feature', 'properties': properties, 'geometry': mapping(rounded)})
    text = json.dumps(
        {'type': 'FeatureCollection', 'day': args.day, 'features': features},
        separators=(',', ':'),
    )
    OUT.write_text(text + '\n', encoding='utf-8', newline='\n')
    print(f'{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
