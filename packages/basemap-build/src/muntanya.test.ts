import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GRADE_COLOURS } from '../../map-engine/src/labels/piste-grades'
import { REGIONS as SLOPE_REGIONS } from '../../slope-build/src/regions'
import { PBF_ROUTES, PLANETILER_VERSION, planetilerArgs, schemaText, sourcesYaml } from './muntanya'
import { REGIONS } from './regions'

describe('regions', () => {
  it('uses the same boxes as the slope build', () => {
    expect(REGIONS.pyrenees.bbox).toEqual(SLOPE_REGIONS.pyrenees.bbox)
    expect(REGIONS.alps.bbox).toEqual(SLOPE_REGIONS.alps.bbox)
  })

  it('reads one extract per region, as Planetiler\x27s YAML schemas take one OSM file', () => {
    for (const route of Object.values(PBF_ROUTES)) expect(route).toHaveLength(1)
  })

  it('names a PBF route for every region', () => {
    expect(PBF_ROUTES.pyrenees).toEqual(['europe'])
    expect(PBF_ROUTES.alps).toEqual(['alps'])
  })
})

describe('sourcesYaml', () => {
  it('writes one osm source per PBF, downloading from Geofabrik when the file is missing', () => {
    const yaml = sourcesYaml(['spain', 'andorra'], 'C:/data/sources')
    expect(yaml).toContain('sources:')
    expect(yaml).toContain('osm_spain:')
    expect(yaml).toContain('osm_andorra:')
    expect(yaml).toContain('url: "geofabrik:spain"')
    expect(yaml).toContain('local_path: "C:/data/sources/spain.osm.pbf"')
  })

  it('turns backslashes of a Windows path into slashes, so YAML does not read an escape', () => {
    expect(sourcesYaml(['alps'], 'C:\\Users\\a\\data')).toContain(
      'local_path: "C:/Users/a/data/alps.osm.pbf"',
    )
  })
})

describe('schemaText', () => {
  const schema = readFileSync(new URL('../ubac-muntanya.yml', import.meta.url), 'utf8')

  it('puts the sources in front of the schema and keeps the schema as it is', () => {
    const text = schemaText(['alps'], '/d', schema)
    expect(text.indexOf('sources:')).toBeLessThan(text.indexOf('schema_name:'))
    expect(text).toContain(schema)
  })

  it('has no sources block of its own, so the CLI is the only place that names PBFs', () => {
    expect(schema).not.toMatch(/^sources:/m)
  })

  it('never draws ski touring routes (decision 3)', () => {
    expect(schema).not.toMatch(/^\s*-\s*skitour/m)
    expect(schema).toContain('downhill')
    expect(schema).toContain('nordic')
  })

  // Every glacier, named or not: the crevasse warning goes on all of them (#146).
  it('writes the surface of every glacier', () => {
    const area = schema.split(/^ {2}- id: /m).find((part) => part.startsWith('glacier_area\n'))
    expect(area).toMatch(/geometry: polygon$/m)
    expect(area).toMatch(/natural: glacier/)
    expect(area).not.toMatch(/exclude_when/)
    // Small ones too, at every zoom.
    expect(area).toMatch(/^ {8}min_size: 0$/m)
  })

  // Without them no piste is ever coloured, and nothing else would fail (#144).
  it('writes the grade of the resort pistes, and of no backcountry route', () => {
    const grade = schema.split(/^ {2}- id: /m).find((part) => part.startsWith('piste_grade\n'))
    expect(grade).toMatch(/- key: piste:difficulty\s+tag_value: piste:difficulty/)
    expect(grade).toMatch(/__all__:\s+- piste:type: downhill\s+- piste:difficulty:/)
    const listed = grade?.match(/- piste:difficulty:\n((?: +- \w+\n)+)/)?.[1]?.match(/\w+/g)
    expect(listed).toEqual(Object.keys(GRADE_COLOURS))
    expect(grade).toMatch(/exclude_when:\s+piste:grooming: backcountry/)
    expect(grade).toMatch(/^ {8}min_size: 0$/m)
  })
})

describe('planetilerArgs', () => {
  const args = planetilerArgs({
    schemaPath: '/w/schema.yml',
    output: '/w/out.pmtiles',
    bbox: { west: -2, south: 42.2, east: 3.4, north: 43.1 },
    tmpDir: '/w/tmp',
    layerStats: true,
  })

  it('runs generate-custom with the schema and the region box', () => {
    expect(args[0]).toBe('generate-custom')
    expect(args).toContain('--schema=/w/schema.yml')
    expect(args).toContain('--output=/w/out.pmtiles')
    expect(args).toContain('--bounds=-2,42.2,3.4,43.1')
  })

  it('stops at z14 like the basemap and keeps the temp files out of the data folder', () => {
    expect(args).toContain('--maxzoom=14')
    expect(args).toContain('--tmpdir=/w/tmp')
    expect(args).toContain('--force')
  })

  it('asks for layer statistics only when told to', () => {
    expect(args).toContain('--output_layerstats=true')
    expect(
      planetilerArgs({
        schemaPath: 's',
        output: 'o',
        bbox: { west: 0, south: 0, east: 1, north: 1 },
        tmpDir: 't',
      }),
    ).not.toContain('--output_layerstats=true')
  })

  it('pins Planetiler 0.11', () => {
    expect(PLANETILER_VERSION).toMatch(/^0\.11\./)
  })
})
