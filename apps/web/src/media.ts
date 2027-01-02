/** The media queries TypeScript asks about. A screen size is the same as in styles/breakpoints.css,
    which says why. */
export const PHONE = '(max-width: 720px)'
/** Where the view, the line and the places share one panel with tabs (spec 022): at the foot of a
    phone held upright, at the left of a computer. A lower screen has no room for it. */
export const TALL = '(min-height: 501px)'
export const PHONE_UPRIGHT = '(max-width: 720px) and (min-height: 501px)'
export const PHONE_LOW = '(max-width: 720px) and (max-height: 500px)'
/** A small phone held sideways. */
export const PHONE_LOWEST = '(max-width: 720px) and (max-height: 340px)'
/** A computer, or a tablet: that panel stands at the left, with the view picker in it. */
export const ROOMY = '(min-width: 721px) and (min-height: 501px)'

/** Where a pinned point's card is docked at the bottom. */
export const DOCKED = '(max-width: 720px) and (max-height: 799px), (max-height: 500px)'

/** The same, held upright: there it can be dragged down. */
export const DOCKED_UPRIGHT = '(max-width: 720px) and (min-height: 501px) and (max-height: 799px)'

/** Asked at the time of the call: `.matches` for now, `change` to follow it. */
export const motionQuery = () => window.matchMedia('(prefers-reduced-motion: reduce)')
