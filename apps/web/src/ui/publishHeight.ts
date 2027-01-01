type Name = '--filter-height' | '--track-panel-height' | '--region-height' | '--glacier-height'

/** What the low height of the sheet covers of the foot of a phone, or 0 where there is none. */
export const sheetCovers = () =>
  Number.parseFloat(document.documentElement.style.getPropertyValue('--sheet-low')) || 0

/** A `ref` that keeps the height of its element in a CSS variable, for what goes beside it. */
export const publishHeight = (name: Name) => (element: HTMLElement | null) => {
  if (!element) return
  const { style } = document.documentElement
  const publish = () => {
    // Put away by the stylesheet it takes no room, nor the gap next to it.
    if (element.offsetHeight) style.setProperty(name, `${element.offsetHeight}px`)
    else style.removeProperty(name)
  }
  // At once: the first framing of a line measures what depends on it.
  publish()
  const observer = new ResizeObserver(publish)
  observer.observe(element)
  return () => {
    observer.disconnect()
    style.removeProperty(name)
  }
}

/** The card of a region, which on a phone takes the place of the legend. */
export const regionHeight = publishHeight('--region-height')
/** The crevasse warning on top of a phone's sheet, which grows by it. */
export const glacierHeight = publishHeight('--glacier-height')
