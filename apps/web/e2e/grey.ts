import type { Page } from './test'

/** Shows or hides the grey of ground that is not known (spec 021), where the view has its layer. */
export const showGrey = (page: Page, on: boolean) =>
  page.evaluate((on) => {
    const map = window.__ubacMap
    if (!map?.getLayer('ubac-unknown')) return
    map.setLayoutProperty('ubac-unknown', 'visibility', on ? 'visible' : 'none')
    return new Promise<void>((resolve) => {
      map.once('render', () => resolve())
      map.triggerRepaint()
    })
  }, on)
