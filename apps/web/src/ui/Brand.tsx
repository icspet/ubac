import logo from './ubac-horizontal-dark.svg'
import symbol from './ubac-symbol-dark.svg'

export function Brand() {
  return (
    <a className="brand" href="/" aria-label="Ubac, home">
      {/* On a phone the row also holds the view picker, GPX and search: the symbol alone. */}
      <picture>
        <source media="(max-width: 480px)" srcSet={symbol} width={39} height={24} />
        <img src={logo} alt="" width={104} height={32} />
      </picture>
    </a>
  )
}
