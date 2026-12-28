/** Said at the foot of a box that scrolls while there is something under what it shows. */
export function MoreBelow({ className = '' }: { className?: string }) {
  return (
    <span className={`more-below ${className}`} aria-hidden="true">
      More below
    </span>
  )
}
