/** The screen sizes TypeScript asks about: the same as in styles/breakpoints.css, which says why. */
export const PHONE = '(max-width: 720px)'
export const PHONE_UPRIGHT = '(max-width: 720px) and (min-height: 501px)'
export const PHONE_LOW = '(max-width: 720px) and (max-height: 500px)'
/** Where the charts of a line have room to be open from the start. */
export const ROOMY = '(min-width: 721px) and (min-height: 501px)'
/** Where the top row has no room for the full logo. */
export const SYMBOL_ONLY =
  '(max-width: 480px), (max-width: 720px) and (max-height: 500px), (min-width: 721px) and (max-width: 860px)'
