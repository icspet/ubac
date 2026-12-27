import { expect, it, vi } from 'vitest'
import {
  type LinkWindow,
  linkOpened,
  linkWaiting,
  onLink,
  retryLink,
  watchLinks,
} from './linkedLine'

it('takes the line off the address and keeps it until it is opened', () => {
  let changed = () => {}
  const win: LinkWindow = {
    location: { hash: '#line=abc', pathname: '/', search: '?view=slope', reload: vi.fn() },
    history: { state: null, replaceState: vi.fn() },
    addEventListener: (_, listener) => {
      changed = listener
    },
  }
  watchLinks(win)
  expect(linkWaiting()).toBe('abc')
  expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/?view=slope')
  linkOpened('other')
  expect(linkWaiting()).toBe('abc')
  linkOpened('abc')
  expect(linkWaiting()).toBeNull()

  const heard = vi.fn()
  const stop = onLink(heard)
  // A camera in the address is left to the map.
  win.location.hash = '#12/42.6/0.6'
  changed()
  expect(heard).not.toHaveBeenCalled()
  expect(win.history.replaceState).toHaveBeenCalledTimes(1)
  win.location.hash = '#line=def'
  changed()
  expect(heard).toHaveBeenCalledTimes(1)
  expect(linkWaiting()).toBe('def')
  // What failed to load is put back and asked for again.
  retryLink(win)
  expect(win.history.replaceState).toHaveBeenLastCalledWith(null, '', '/?view=slope#line=def')
  expect(win.location.reload).toHaveBeenCalled()
  stop()
})
