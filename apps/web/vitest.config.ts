import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['src/**/*.test.{ts,tsx}', 'vite-plugin-*.test.ts'], passWithNoTests: true },
})
