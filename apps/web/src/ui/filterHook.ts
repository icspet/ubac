import type { FilterTiles } from '@ubac/map-engine'

declare global {
  interface Window {
    /** Set by a test before the app loads: shows the terrain filter, with these tile counts. */
    __ubacFilter?: { tiles?: FilterTiles }
  }
}

/**
 * The filter does not paint the map yet (spec 003, T004), so no build a person uses shows it: only
 * the e2e server, whose builds have test hooks, and only when a test asks.
 */
export const filterHook = import.meta.env.VITE_TEST_HOOKS ? window.__ubacFilter : undefined
