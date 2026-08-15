import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '../ui/primitives'

interface Props {
  children: ReactNode
  /** Changing this resets the boundary — pass the route so a nav clears the error. */
  resetKey?: string
}

interface State {
  error: Error | null
  previousResetKey?: string
}

/**
 * Per-route error boundary.
 *
 * A render crash inside one page — a malformed WebGL context, an unexpected
 * null in a chart — should not blank the whole application. The shell, the
 * navigation and every other route stay usable.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.previousResetKey !== props.resetKey) {
      return { error: null, previousResetKey: props.resetKey }
    }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error caught by boundary:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-24 text-center">
        <h2 className="text-xl font-semibold">This page could not be rendered</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Something went wrong drawing this view. The rest of the application is unaffected — you
          can navigate away, or reload to try again.
        </p>
        <p className="mt-4 max-w-md truncate font-mono text-xs text-faint">
          {this.state.error.message}
        </p>
        <Button className="mt-6" variant="outline" onClick={() => window.location.reload()}>
          Reload the page
        </Button>
      </div>
    )
  }
}
