import { useId } from 'react'
import {
  type Drawing,
  type FullDrawing,
  ICON_CUT,
  ICON_GRID,
  ICON_SIZE,
  ICON_STROKE,
  ICON_VIEW_BOX,
  type IconName,
  icons,
} from './icons'

/**
 * One icon of the set, in the colour of the text beside it. It says nothing to a screen reader:
 * the button has the name, and `aria-pressed` or `aria-expanded` the state. A map view has one
 * drawing, so `filled` changes nothing in it.
 */
export function Icon({ name, filled = false }: { name: IconName; filled?: boolean }) {
  const drawing: Drawing = icons[name]
  const full = !('line' in drawing)
  const fill = !full && filled ? drawing.filled : undefined
  return (
    <svg
      className="icon"
      data-icon={name}
      data-filled={full || Boolean(fill)}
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
      {full ? (
        <Full drawing={drawing} />
      ) : fill ? (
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

function Full({ drawing: { solid, cut, stroke, width } }: { drawing: FullDrawing }) {
  const mask = useId()
  return (
    <>
      {cut && (
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={ICON_GRID} height={ICON_GRID}>
          <rect width={ICON_GRID} height={ICON_GRID} fill="white" stroke="none" />
          <path d={cut} stroke="black" strokeWidth={ICON_CUT} />
        </mask>
      )}
      {solid && (
        <path
          d={solid}
          fill="currentColor"
          stroke="none"
          mask={cut ? `url(#${mask})` : undefined}
        />
      )}
      {stroke && <path d={stroke} strokeWidth={width} />}
    </>
  )
}
