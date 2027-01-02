import { CLASS_NAMES, classOf, TOLERANCE_DEGREES, withinTolerance } from './class-tile-tolerance'

/** One pixel of the class archive and the slope an independent model gives there. */
export interface Sample {
  massif: string
  /** Class index of our archive. */
  painted: number
  /** Slope of the reference, in degrees. */
  reference: number
}

/** All shares go from 0 to 1. */
export interface Agreement {
  points: number
  /** Same class as the reference. */
  exact: number
  /** Less than `TOLERANCE_DEGREES` from the painted class. */
  within: number
  /** Painted gentler than the reference by the tolerance or more: the error that matters most. */
  gentler: number
  /** Painted steeper than the reference by the tolerance or more. */
  steeper: number
}

export interface Coverage {
  /** z13 tiles in the archive, of the ones its boxes hold. */
  tiles: number
  expected: number
  /** Tiles drawn from a coarser model, enlarged. */
  enlarged: number
  builtAt: string
  codeHash: string
  /** The newest date of the elevation files it was made from. */
  source: string
}

/** What one reference says of the classes. */
export interface ModelReport {
  reference: { url: string; lastModified: string }
  all: Agreement
  /** By the class of the reference. */
  classes: Record<string, Agreement>
  massifs: Record<string, Agreement>
}

export interface SlopeReport {
  catalonia: ModelReport
  alps: ModelReport
  archives: Record<string, Coverage>
}

export function agreement(samples: readonly Sample[]): Agreement {
  const count = { exact: 0, within: 0, gentler: 0, steeper: 0 }
  for (const { painted, reference } of samples) {
    if (painted === classOf(reference)) count.exact++
    if (withinTolerance(reference, painted)) count.within++
    else if (painted < classOf(reference)) count.gentler++
    else count.steeper++
  }
  const share = (n: number) => (samples.length ? Math.round((n / samples.length) * 1e4) / 1e4 : 0)
  return {
    points: samples.length,
    exact: share(count.exact),
    within: share(count.within),
    gentler: share(count.gentler),
    steeper: share(count.steeper),
  }
}

/** The agreement of each group of samples, in the order the groups first appear. */
export function agreementBy(samples: readonly Sample[], group: (sample: Sample) => string) {
  const groups = new Map<string, Sample[]>()
  for (const sample of samples) {
    const key = group(sample)
    const held = groups.get(key)
    if (held) held.push(sample)
    else groups.set(key, [sample])
  }
  return Object.fromEntries([...groups].map(([key, held]) => [key, agreement(held)]))
}

export const byClass = (samples: readonly Sample[]) => {
  const found = agreementBy(samples, ({ reference }) => CLASS_NAMES[classOf(reference)] as string)
  return Object.fromEntries(CLASS_NAMES.map((name) => [name, found[name] ?? agreement([])]))
}

/** Pixels between two points: over the 3 of the slope window, so that none shares its ground. */
export const STEP = 6

/** How much a share may get worse from one build to the next before it is a stop. */
export const SLACK = 0.005

/** What got worse than in the report before. Empty: nothing did. */
export function regressions(before: SlopeReport, now: SlopeReport): string[] {
  const found: string[] = []
  const compare = (where: string, was: Agreement | undefined, is: Agreement | undefined) => {
    if (!was?.points) return
    const points = is?.points ?? 0
    if (points < was.points) found.push(`${where}: ${was.points} points before, ${points} now`)
    if (!is?.points) return
    const say = (what: string, a: number, b: number) =>
      found.push(`${where}: ${what} ${percent(a)} before, ${percent(b)} now`)
    // Without a margin: slopes computed a little low everywhere only show here.
    if (is.exact < was.exact - SLACK) say('same class', was.exact, is.exact)
    if (is.within < was.within - SLACK) say('within tolerance', was.within, is.within)
    if (is.gentler > was.gentler + SLACK) say('painted gentler', was.gentler, is.gentler)
  }
  for (const where of ['catalonia', 'alps'] as const) {
    const [was, is] = [before[where], now[where]]
    compare(`${where}, all`, was.all, is.all)
    for (const name of CLASS_NAMES) {
      compare(`${where}, ${name}`, was.classes[name], is.classes[name])
    }
    for (const name of Object.keys(was.massifs)) {
      compare(name, was.massifs[name], is.massifs[name])
    }
  }
  for (const [name, was] of Object.entries(before.archives)) {
    const is = now.archives[name]
    if (!is) {
      found.push(`${name}: the archive is gone`)
      continue
    }
    if (is.tiles < was.tiles) found.push(`${name}: ${was.tiles} tiles before, ${is.tiles} now`)
    else if (is.tiles < is.expected) found.push(`${name}: ${is.expected - is.tiles} tiles missing`)
    // The only sign of coarser data where no reference has points, as in Austria.
    const [a, b] = [enlargedShare(was), enlargedShare(is)]
    if (b > a + SLACK) found.push(`${name}: enlarged ${percent(a)} before, ${percent(b)} now`)
  }
  return found
}

const enlargedShare = ({ enlarged, tiles }: Coverage) => (tiles ? enlarged / tiles : 0)

const percent = (share: number) => `${(share * 100).toFixed(1)} %`

function table(head: string, rows: Record<string, Agreement>) {
  return [
    `| ${head} | Punts | Mateixa classe | A menys de ${TOLERANCE_DEGREES}° | Pintat més pla | Pintat més dret |`,
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...Object.entries(rows).map(([name, a]) =>
      a.points
        ? `| ${name} | ${a.points} | ${percent(a.exact)} | ${percent(a.within)} | ${percent(a.gentler)} | ${percent(a.steeper)} |`
        : `| ${name} | 0 | | | | |`,
    ),
  ]
}

const figures = ({ all, classes, massifs }: ModelReport) => [
  ...table('Classe de la referència', { ...classes, Totes: all }),
  '',
  ...table('Massís', massifs),
  '',
]

/** The report to read, in the language of the specs. Its figures are those of the JSON beside it. */
export function markdown({ catalonia, alps, archives }: SlopeReport): string {
  return `${[
    '# Les classes de pendent contra un model independent',
    '',
    "L'escriu `pnpm validate:slope-report`. No s'edita a mà.",
    '',
    "Hi ha dues referències, una a Catalunya i una als Alps francesos. No n'hi ha cap a la resta dels Pirineus ni a Suïssa, Itàlia o Àustria. El pendent es compara a la nostra quadrícula, amb una finestra d'uns 21 m.",
    '',
    `Els punts són fixos: un de cada ${STEP} píxels de z13 en horitzontal i en vertical, en un quadrat al voltant de cada massís. On dos quadrats se sobreposen, el punt compta un sol cop, al primer massís.`,
    '',
    `«Més pla» i «més dret» compten els punts que són a ${TOLERANCE_DEGREES}° o més de la classe que es pinta. Pintar més pla del que és és el pitjor dels dos errors.`,
    '',
    '## Catalunya',
    '',
    `La referència és el model d'elevacions de 5 m de l'[ICGC](${catalonia.reference.url}), canviat per última vegada el ${catalonia.reference.lastModified}. És d'un altre productor que les nostres dades: prova la font i el procés.`,
    '',
    ...figures(catalonia),
    '## Alps francesos',
    '',
    `La referència és el model [LiDAR HD](${alps.reference.url}) de l'IGN, portat a cel·les de 5 m i consultat el ${alps.reference.lastModified}. En molts llocs les nostres dades ja surten d'aquest mateix model: allà prova que el procés no canvia el pendent, però no diu si la font té errors.`,
    '',
    ...figures(alps),
    '## Arxius',
    '',
    "| Arxiu | Tessel·les a z13 | Ampliades d'un model més gruixut | Dades d'elevació del | Construït el |",
    '| --- | ---: | ---: | --- | --- |',
    ...Object.entries(archives).map(
      ([name, c]) =>
        `| ${name} | ${c.tiles} de ${c.expected} | ${percent(enlargedShare(c))} | ${c.source} | ${c.builtAt.slice(0, 10)} |`,
    ),
  ].join('\n')}\n`
}
