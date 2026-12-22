import logo from './ubac-horizontal-dark.svg'
import symbol from './ubac-symbol-dark.svg'

export function Brand() {
  return (
    <a className="brand" href="/" aria-label="Ubac, home">
      {/* The symbol alone where the row is tight: on a phone, and on a narrow wide layout, where
          the full logo pushes GPX under the compass. */}
      <picture>
        <source
          media="(max-width: 480px), (min-width: 721px) and (max-width: 860px)"
          srcSet={symbol}
          width={39}
          height={24}
        />
        <img src={logo} alt="" width={104} height={32} />
      </picture>
    </a>
  )
}
