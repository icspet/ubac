/** Named starting views. Europe-wide by default; showcase zones come later. */
export const views = {
  europe: { center: [9.5, 46.2] as [number, number], zoom: 5.2, pitch: 0, bearing: 0 },
  pirineus: { center: [1.55, 42.62] as [number, number], zoom: 11.6, pitch: 62, bearing: -18 },
  chamonix: { center: [6.87, 45.88] as [number, number], zoom: 11.8, pitch: 64, bearing: 160 },
} as const

export type ViewName = keyof typeof views
