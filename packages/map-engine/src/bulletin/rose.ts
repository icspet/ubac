import { ASPECTS, type Aspect } from './read'

export interface RoseSector {
  aspect: Aspect
  /** Whether the bulletin names it. */
  named: boolean
  /** An SVG path around 0 0, north up. */
  path: string
}

/** The eight sectors of an aspect rose, clockwise from north. */
export function roseSectors(named: readonly Aspect[], radius: number): RoseSector[] {
  const point = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180
    return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`
  }
  return ASPECTS.map((aspect, i) => ({
    aspect,
    named: named.includes(aspect),
    path: `M0 0L${point(i * 45 - 22.5)}A${radius} ${radius} 0 0 1 ${point(i * 45 + 22.5)}Z`,
  }))
}
