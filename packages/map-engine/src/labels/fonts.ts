import type { LayerSpecification } from 'maplibre-gl'

/**
 * The font stacks of `apps/web/public/glyphs/`, named as the folders are. Each stack holds one
 * font, so a stack name is a folder name.
 */
export const NAME_FONT = 'Atkinson Hyperlegible Next Regular'
export const NAME_FONT_BOLD = 'Atkinson Hyperlegible Next Bold'
export const NAME_FONT_ITALIC = 'Atkinson Hyperlegible Next Italic'
export const ELEVATION_FONT = 'Atkinson Hyperlegible Mono Medium'

export const LABEL_FONTS: readonly string[] = [
  NAME_FONT,
  NAME_FONT_BOLD,
  NAME_FONT_ITALIC,
  ELEVATION_FONT,
]

/** Every font a layer writes in: its `text-font`, and the `text-font` of a `format` section. */
export function fontsUsed(layers: readonly LayerSpecification[]): string[] {
  const found = new Set<string>()
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    for (const [key, item] of Object.entries(value)) {
      if (key === 'text-font') collect(item)
      else walk(item)
    }
  }
  const collect = (value: unknown): void => {
    if (typeof value === 'string') found.add(value)
    else if (Array.isArray(value)) for (const item of value) collect(item)
  }
  for (const layer of layers) walk((layer as { layout?: unknown }).layout)
  return [...found].filter((font) => font !== 'literal')
}
