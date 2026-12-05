import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** Called when the user dismisses the error screen (e.g. close the editor). */
  onReset?: () => void
}

interface State {
  error: Error | null
}

/** Shows a readable error instead of a blank screen when a child throws while rendering. */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = { error: null }

  public static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info.componentStack)
  }

  private reset = () => {
    this.setState({ error: null })
    this.props.onReset?.()
  }

  public render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-paper p-4" role="alert">
        <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 text-center">
          <h2 className="font-serif text-xl font-medium text-ink">The editor hit a problem</h2>
          <p className="mt-2 text-sm text-ink-soft">{error.message || 'Something unexpected happened.'}</p>
          <details className="mt-4 text-left text-xs text-ink-soft">
            <summary className="cursor-pointer">Technical details</summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap">{error.stack}</pre>
          </details>
          <button
            onClick={this.reset}
            className="mt-5 rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper active:scale-[0.97]"
          >
            Back to journal
          </button>
        </div>
      </div>
    )
  }
}
