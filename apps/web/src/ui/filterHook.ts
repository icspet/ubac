import type { FilterTiles } from '@ubac/map-engine'

declare global {
  interface Window {
    /** Set by a test before the app loads: the panel says these, not what the map paints:
     * with no counts, that there are none. */
    __ubacFilter?: { tiles?: FilterTiles; distant?: boolean; estimate?: boolean }
  }
}

/** Only the e2e server's builds have test hooks. */
export const filterHook = import.meta.env.VITE_TEST_HOOKS ? window.__ubacFilter : undefined
