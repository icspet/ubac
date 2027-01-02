import { describe, expect, test } from 'vitest'
import { clampPanel, loadPanelWidth, PANEL_MIN, panelMax, savePanelWidth } from './panelWidth'

const holding = (value: string | null) => ({ getItem: () => value })

describe('the width of the panel of a computer', () => {
  test('stops before the compass, and at 640 px', () => {
    expect(panelMax(1000)).toBe(444)
    expect(panelMax(1440)).toBe(640)
    expect(panelMax(2560)).toBe(640)
  })

  test('is never under the narrowest, in a small window either', () => {
    expect(panelMax(740)).toBe(PANEL_MIN)
    expect(clampPanel(100, 1440)).toBe(PANEL_MIN)
    expect(clampPanel(600, 740)).toBe(PANEL_MIN)
    expect(clampPanel(900, 1440)).toBe(640)
    expect(clampPanel(500.4, 1440)).toBe(500)
  })

  test('is read back as it was saved', () => {
    const kept = new Map<string, string>()
    savePanelWidth(480, { setItem: (key, value) => void kept.set(key, value) })
    expect(loadPanelWidth({ getItem: (key) => kept.get(key) ?? null })).toBe(480)
  })

  test('is the narrowest with nothing saved, a wrong value or a blocked store', () => {
    for (const value of [null, '', 'wide', '20', '9000', 'NaN'])
      expect(loadPanelWidth(holding(value))).toBe(PANEL_MIN)
    const blocked = () => {
      throw new Error('blocked')
    }
    expect(loadPanelWidth({ getItem: blocked })).toBe(PANEL_MIN)
    expect(() => savePanelWidth(400, { setItem: blocked })).not.toThrow()
  })
})
