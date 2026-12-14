import logo from './ubac-horizontal-dark.svg'

export function Brand() {
  return (
    <a className="brand" href="/" aria-label="Ubac, inici">
      <img src={logo} alt="" width={104} height={32} />
    </a>
  )
}
