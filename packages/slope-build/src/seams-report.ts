import { INSIDE, type SeamCount } from './seams'
import type { BorderCount } from './source-borders'

const WORST = 20

/** The report to read, in the language of the specs. */
export function seamsReport(
  count: SeamCount,
  borders: BorderCount,
  archives: readonly (readonly [string, string])[],
) {
  const share = (n: number, of: number) => `${of ? ((100 * n) / of).toFixed(2) : '0.00'} %`
  const kinds = Object.entries(count.kinds).sort(([a], [b]) =>
    a === INSIDE ? -1 : b === INSIDE ? 1 : a.localeCompare(b),
  )
  const worst = [...count.seams, ...borders.seams]
    .sort((a, b) => Math.abs(b.step) - Math.abs(a.step))
    .slice(0, WORST)
  return `${[
    '# Salts a les vores de les tessel·les',
    '',
    "L'escriu `pnpm slope:seams`. No s'edita a mà.",
    '',
    "A cada vora entre dues tessel·les de z13 es mira quant canvia l'altitud de més respecte del que fa el terreny a cada banda, en vuit trams per vora. Una cresta al llarg de la vora no compta. Es compta com a salt el que canviaria en 3° o més el pendent d'un terreny pla; en una cara de 35° el mateix salt el canvia uns 2°. Només es veuen els salts d'un píxel a l'altre: un desnivell repartit en quatre píxels o més no surt aquí. La primera fila és el mateix càlcul al mig de les tessel·les, on no hi ha cap vora: és el que dona el terreny sol.",
    '',
    '| Vora entre | Trams | Salts | Part | El més gran |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...kinds.map(
      ([name, k]) =>
        `| ${name === INSIDE ? 'cap: mig de la tessel·la' : name.replace(' | ', ' i ')} | ${k.stretches} | ${k.seams} | ${share(k.seams, k.stretches)} | ${k.worst.toFixed(1)} m |`,
    ),
    '',
    "## On s'ajunten dos models d'elevació",
    '',
    "Mapterhorn ajunta un model per país o regió, i la vora cau dins de les tessel·les. El mateix salt es mira al llarg del contorn de cada model, en trams de 64 píxels, i també 40 píxels al costat, on no hi ha contorn. Si les dues parts s'assemblen, el contorn no fa cap salt.",
    '',
    '| Model | Trams | Salts al contorn | Salts al costat | El més gran |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...Object.entries(borders.sources)
      .sort(([, a], [, b]) => b.stretches - a.stretches)
      .map(
        ([name, k]) =>
          `| ${name} | ${k.stretches} | ${share(k.seams, k.stretches)} | ${share(k.control, k.controlled)} | ${k.worst.toFixed(1)} m |`,
      ),
    '',
    `## Els ${worst.length} salts més grans`,
    '',
    '| Lat, lon | Salt | Entre |',
    '| --- | ---: | --- |',
    ...worst.map(
      (s) =>
        `| ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)} | ${s.step.toFixed(1)} m | ${s.between.includes(' | ') ? s.between.replace(' | ', ' i ') : `contorn de ${s.between}`} |`,
    ),
    '',
    `Arxius: ${archives.map(([name, builtAt]) => `${name} (${builtAt.slice(0, 10)})`).join(', ')}.`,
  ].join('\n')}\n`
}
