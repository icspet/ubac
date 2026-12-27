/** A part of the app loaded when it is first asked for. */
import { Component, type ComponentType, lazy, type ReactNode, Suspense, useState } from 'react'

/** Without it, code that does not arrive takes the whole app down, and the line with it. */
class Boundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { failed: boolean }
> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="lazy-failed" role="alert">
        <p>This part of Ubac could not be loaded.</p>
        <button type="button" className="retry-button" onClick={this.props.onRetry}>
          Try again
        </button>
      </div>
    )
  }
}

interface Props<P> {
  /** Must be the same function from one render to the next: a module's own. */
  load: () => Promise<{ default: ComponentType<P> }>
  props: P & object
}

export function LazyPart<P>({ load, props }: Props<P>) {
  // `lazy` keeps a failure for good: each new try needs one of its own.
  const [attempt, setAttempt] = useState(() => ({ Part: lazy(load), tries: 0 }))
  const retry = () => setAttempt(({ tries }) => ({ Part: lazy(load), tries: tries + 1 }))
  const Part = attempt.Part as unknown as ComponentType<object>
  return (
    <Boundary key={attempt.tries} onRetry={retry}>
      <Suspense>
        <Part {...props} />
      </Suspense>
    </Boundary>
  )
}
