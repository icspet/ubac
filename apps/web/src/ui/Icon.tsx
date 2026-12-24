import { type Drawing, ICON_SIZE, ICON_STROKE, ICON_VIEW_BOX, type IconName, icons } from './icons'

/**
 * One icon of the set, in the colour of the text beside it. It says nothing to a screen reader:
 * the button has the name, and `aria-pressed` or `aria-expanded` the state.
 */
export function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  const drawing: Drawing = icons[name]
  const fill = filled ? drawing.filled : undefined
  return (
    <svg
      className="icon"
      data-icon={name}
      data-filled={Boolean(fill)}
      viewBox={ICON_VIEW_BOX}
      width={ICON_SIZE}
      height={ICON_SIZE}
      fill="none"
      stroke="currentColor"
      strokeWidth={ICON_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {fill ? (
        <>
          <path d={fill.solid} fill="currentColor" />
          {fill.stroke && <path d={fill.stroke} />}
        </>
      ) : (
        <path d={drawing.line} />
      )}
    </svg>
  )
}
