/** The red, green and blue bytes of a `#RRGGBB` colour of the tokens. */
export const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
