import { defineConfig } from 'vitest/config'

// Not part of `pnpm test`: it reads live services. Run it with `pnpm validate:slope`.
export default defineConfig({
  test: { include: ['validation/**/*.validation.ts'], testTimeout: 300_000, hookTimeout: 120_000 },
})
