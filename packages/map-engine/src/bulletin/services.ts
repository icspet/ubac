/**
 * The warning services, by the prefix of their region ids, with their names and public pages.
 * Copied from the `outline` layer of eaws-regions (CC0, https://gitlab.com/eaws/eaws-regions),
 * checked on 22 December 2026. The prefix is also the name of the service's file.
 */
export const SERVICES: Record<string, { name: string; url: string }> = {
  AD: { name: 'SMA', url: 'https://www.meteo.ad/en/snowstate' },
  'AT-02': { name: 'LWD Kärnten', url: 'https://lawinenwarndienst.ktn.gv.at/?lang=en' },
  'AT-03': {
    name: 'LWD Niederösterreich',
    url: 'https://www.lawinenwarndienst-niederoesterreich.at',
  },
  'AT-04': { name: 'LWD Oberösterreich', url: 'https://oberoesterreich.avalanche-warnings.eu' },
  'AT-05': { name: 'LWD Salzburg', url: 'https://lawine.salzburg.at/en' },
  'AT-06': { name: 'LWD Steiermark', url: 'https://www.lawine-steiermark.at' },
  'AT-07': { name: 'LWD Tirol', url: 'https://avalanche.report' },
  'AT-08': {
    name: 'LWD Vorarlberg',
    url: 'https://warnung.vorarlberg.at/vtgdb/dist/index.html#//lwd_lagebericht_en.html',
  },
  CH: { name: 'SLF', url: 'https://whiterisk.ch/en/conditions' },
  CZ: { name: 'HS CR', url: 'https://www.horskasluzba.cz/cz/pocasi-na-horach/lavinova-predpoved' },
  'DE-BY': { name: 'LWD Bayern', url: 'https://lawinenwarndienst.bayern.de/' },
  ES: {
    name: 'AEMET',
    url: 'https://www.aemet.es/es/eltiempo/prediccion/montana/boletin_peligro_aludes',
  },
  'ES-AR': { name: 'Aludes Aragón', url: 'https://aludes.aragon.es/' },
  'ES-CT': { name: 'ICGC', url: 'https://bpa.icgc.cat' },
  'ES-CT-L': { name: "Centre de Lauegi d'Aran", url: 'https://lauegi.report/en' },
  FI: { name: 'FMI', url: 'https://en.ilmatieteenlaitos.fi/avalanche-forecast' },
  FR: { name: 'Météo-France', url: 'https://meteofrance.com/meteo-montagne' },
  GB: { name: 'SAIS', url: 'https://www.sais.gov.uk' },
  IS: { name: 'IMO', url: 'https://en.vedur.is/avalanches/forecast/' },
  'IT-21': { name: 'AINEVA Piemonte', url: 'https://bollettini-en.aineva.it' },
  'IT-23': { name: "AINEVA Valle d'Aosta", url: 'https://bollettini-en.aineva.it' },
  'IT-25': { name: 'AINEVA Lombardia', url: 'https://bollettini-en.aineva.it' },
  'IT-25-SO-LI': { name: 'ALPSOLUT', url: 'https://www.livigno.eu/en/avalanche-bulletin' },
  'IT-32-BZ': { name: 'AINEVA Bolzano', url: 'https://avalanche.report' },
  'IT-32-TN': { name: 'AINEVA Trentino', url: 'https://avalanche.report' },
  'IT-34': { name: 'AINEVA Veneto', url: 'https://bollettini-en.aineva.it' },
  'IT-36': { name: 'AINEVA Friuli Venezia Giulia', url: 'https://bollettini-en.aineva.it' },
  'IT-57': { name: 'AINEVA Marche', url: 'https://bollettini-en.aineva.it' },
  'IT-MeteoMont': {
    name: 'METEOMONT',
    url: 'https://meteomont.carabinieri.it/home?lang=en',
  },
  LI: { name: 'SLF', url: 'https://whiterisk.ch/en/conditions' },
  NO: { name: 'NVE', url: 'https://www.varsom.no/en/avalanches/avalanche-warnings/' },
  PL: { name: 'Górskie OPR', url: 'https://lawiny.gopr.pl/' },
  'PL-12': { name: 'Tatrzańskie OPR', url: 'https://lawiny.topr.pl/en/home-english/' },
  RO: {
    name: 'ANM',
    url: 'https://www.meteoromania.ro/Upload-Produse/nivologie/nivologie.pdf',
  },
  SE: { name: 'Naturvårdsverket', url: 'https://lavinprognoser.se/en/' },
  SI: {
    name: 'ARSO',
    url: 'https://meteo.arso.gov.si/met/en/weather/bulletin/mountain/avalanche/bulletin/',
  },
  SK: { name: 'SLP and HZS', url: 'https://avalanches.sk/' },
  UA: {
    name: 'Ukrainian Hydrometeorological Center',
    url: 'https://www.meteo.gov.ua/en/Sniholavinni-poperedzhennya',
  },
}

/** The European Avalanche Warning Services, where every bulletin can be found. */
export const EAWS_URL = 'https://www.avalanches.org/'

/** ICGC, not Lauegi, publishes the northern fringe of Aran, despite its id. */
const PUBLISHED_BY: Record<string, string> = { 'ES-CT-L-04': 'ES-CT' }

/** The service of a region: the longest prefix that names one, with that one exception. */
export function serviceOf(region: string): string | undefined {
  if (region in PUBLISHED_BY) return PUBLISHED_BY[region]
  const parts = region.split('-')
  for (let n = parts.length; n > 0; n--) {
    const prefix = parts.slice(0, n).join('-')
    if (prefix in SERVICES) return prefix
  }
  return undefined
}

/** Switzerland's file is 4.6 MB, too big to read on the main thread: level and link only. */
export const hasReadableFile = (service: string) => service !== 'CH' && service !== 'LI'
