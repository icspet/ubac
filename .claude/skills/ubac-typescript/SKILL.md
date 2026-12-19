---
name: ubac-typescript
description: TypeScript good practices for Ubac, taken from what code reviews keep finding. Use when writing or reviewing TypeScript in apps/web or packages: errors, resources, concurrency, main-thread cost, structure, tests, syntax and displayed numbers.
---

Short rules, each with its reason. They come from review findings on PRs #70 to #104. The
constitution wins when a rule here disagrees with it.

## Errors

- **Never swallow an error.** `.catch(() => undefined)` hid decode failures. Handle it or rethrow.
- **Keep the cause's text in the message.** Workers pass only `error.message`, so a bare
  `new Error('failed')` loses the reason.
- **Name what failed**: the file, tile or URL.
- **Build errors fail hard.** Never write a fallback that looks like real data. A missing slope
  tile must never look like flat ground (constitution I).

```ts
throw new Error(`Cannot decode ${url}: ${err instanceof Error ? err.message : String(err)}`);
```

## Resources

- **`pipeline()` from `node:stream/promises`, not `.pipe()`.** A leaked fd broke the atomic rename
  on Windows.
- **Close file handles on every path**, with `try/finally`.
- **Clean up on unmount**: cancel `requestAnimationFrame`, remove listeners, disconnect
  ResizeObservers. It must be safe under StrictMode double mount.
- **Pass an `AbortSignal` through every fetch**, so stale requests stop.
- **Time out network requests and honour `Retry-After`**, or a slow host stalls the app.

```ts
useEffect(() => {
  const ctl = new AbortController();
  load(url, ctl.signal).catch((e) => { if (!ctl.signal.aborted) report(e); });
  return () => ctl.abort();
}, [url]);
```

## Concurrency

- **Share in-flight reads.** Cache the promise, so the same tile is not fetched twice.
- **Drop a failed cached instance so it can reopen, but check identity first.** A late failure
  must not evict a newer instance.
- **Lock file for shared on-disk state**, because several processes can write at once.
- **Write to a temp file, then rename.** Make the tmp name unique (pid plus random) so writers
  never collide.

```ts
const p = open(key);
cache.set(key, p);
p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
```

## Main thread (constitution V, under 4 ms)

- **No React render per animation frame.** Write `transform` directly on the element.
- **Read layout before writes, and measure only on change.** Interleaving forces layout thrash.
- **Pass tile bytes through without decoding** unless the pixels are needed.
- **Measure before moving work to a worker.** Copying data can cost more than the work saved.

## Structure

- **Map logic goes in `packages/map-engine` as pure functions with unit tests.** React components
  stay thin.
- **One source of truth for constants.** If a duplicate is unavoidable, test that it matches.
- **Never import build code into the client.** It drags Node APIs and size into the bundle.

## Tests

- **Write the test first and see it fail.** A test that never failed proves nothing.
- **Test failure paths**: 404 versus 5xx versus network error, truncated bodies.
- **In e2e, count frames, not fixed sleeps.** Sleeps are slow on CI and flaky on a busy machine.
- **No broad regexes in `known-errors.ts`.** They hide real errors.
- **Visual baselines come only from CI** (the `update-screenshots` workflow).

## Syntax and tooling

- **Erasable TypeScript only**: no `enum`, no parameter properties, no `namespace`. Node strips
  types itself, and these need a transform. Use a union of string literals or an `as const` object.
- **Respect `verbatimModuleSyntax`**: write `import type { X }` for types.
- **Import with the extension** (`./tile.ts`) where the native loader needs it.
- **No new dependency without a reason in the PR** (constitution VII).

## Numbers shown to users

- **Displayed values must agree with what the map paints.** `formatSlope` must never round across
  a class threshold (30, 35, 40, 45): 29.96° is painted as under 30°, so it reads `29.9°`, not
  `30.0°`.
