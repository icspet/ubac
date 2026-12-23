import { expect, test, vi } from 'vitest'
import { listenForEscape } from './useEscape'

const press = (target: EventTarget, key: string) =>
  target.dispatchEvent(Object.assign(new Event('keydown'), { key }))

test('only Escape calls back, until the listener is removed', () => {
  const target = new EventTarget()
  const onEscape = vi.fn()
  const remove = listenForEscape(target, onEscape)
  press(target, 'Enter')
  expect(onEscape).not.toHaveBeenCalled()
  press(target, 'Escape')
  expect(onEscape).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: 'Escape' }))
  remove()
  press(target, 'Escape')
  expect(onEscape).toHaveBeenCalledOnce()
})
