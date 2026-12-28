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
  let changed: (event: { newURL: string }) => void = () => {}
  const goTo = (hash: string, now = hash) => {
    win.location.hash = now
    changed({ newURL: `https://map.test/?view=slope${hash}` })
  }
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
  goTo('#12/42.6/0.6')
  expect(heard).not.toHaveBeenCalled()
  expect(win.history.replaceState).toHaveBeenCalledTimes(1)
  goTo('#line=def')
  expect(heard).toHaveBeenCalledTimes(1)
  expect(linkWaiting()).toBe('def')
  expect(win.history.replaceState).toHaveBeenCalledTimes(2)
  // What failed to load is put back and asked for again.
  retryLink(win)
  expect(win.history.replaceState).toHaveBeenLastCalledWith(null, '', '/?view=slope#line=def')
  expect(win.location.reload).toHaveBeenCalled()

  // The map writes its place in the address before the change is heard: the line is not lost, and
  // that place stays.
  vi.mocked(win.history.replaceState).mockClear()
  goTo('#line=ghi', '#12/42.6/0.6')
  expect(linkWaiting()).toBe('ghi')
  expect(win.history.replaceState).not.toHaveBeenCalled()
  stop()
})
