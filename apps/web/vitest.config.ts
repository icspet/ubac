import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'validation/**/*.test.ts',
      'vite-plugin-*.test.ts',
      'perf/**/*.test.ts',
    ],
    passWithNoTests: true,
  },
})
