import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['validation/**/*.validation.ts'], testTimeout: 120_000 },
})
