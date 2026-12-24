interface ImportMetaEnv {
  /** Base URL of the slope archives. Unset means `/slope-data/`, served by vite-plugin-slope-data. */
  readonly VITE_SLOPE_BASE_URL?: string
  /** Base URL of the label archives. Unset means `/basemap-data/`, served by vite-plugin-slope-data. */
  readonly VITE_BASEMAP_BASE_URL?: string
  /** Folder URL of the elevation archives, ending in a slash. Unset means Mapterhorn's server. */
  readonly VITE_DEM_BASE_URL?: string
  /** Set to 1 only by the e2e server and `pnpm perf`: the test hooks, `window.__ubacMap`. */
  readonly VITE_TEST_HOOKS?: string
}
