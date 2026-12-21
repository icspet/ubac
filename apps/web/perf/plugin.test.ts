import { expect, test } from 'vitest'
import { resultFileName } from './plugin.ts'

const date = new Date('2026-12-21T10:20:30.400Z')

test('names the result file after the device', () => {
  expect(resultFileName('iPhone 13', date)).toBe('2026-12-21T10-20-30-400Z-iphone-13.json')
})

test('a device name cannot leave the results folder', () => {
  expect(resultFileName('../../etc/passwd', date)).toBe('2026-12-21T10-20-30-400Z-etc-passwd.json')
  expect(resultFileName(undefined, date)).toBe('2026-12-21T10-20-30-400Z-unnamed.json')
})
