/** Always mounted, so screen readers announce the words. It takes no room of its own. */
export function LoadingColours({ show, label = 'Loading colours' }: LoadingProps) {
  return (
    <span className="legend__loading" aria-live="polite">
      {show ? label : ''}
    </span>
  )
}

interface LoadingProps {
  show: boolean
  label?: string
}
