import { type Aspect, roseSectors } from '@ubac/map-engine'

/** The aspects a bulletin names, painted on a rose with north up. Screen readers get the letters. */
export function AspectRose({ aspects }: { aspects: readonly Aspect[] }) {
  return (
    <span className="rose">
      <svg viewBox="-26 -41 52 67" width="52" height="67" aria-hidden="true">
        <text y="-29" textAnchor="middle">
          N
        </text>
        {roseSectors(aspects, 24).map((sector) => (
          <path
            key={sector.aspect}
            d={sector.path}
            data-aspect={sector.aspect}
            data-named={sector.named}
          />
        ))}
      </svg>
      <span className="visually-hidden">Aspects: {aspects.join(' ')}</span>
    </span>
  )
}
