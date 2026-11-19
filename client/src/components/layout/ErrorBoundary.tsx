import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

interface State {
  error: Error | null;
}

/** Last-resort boundary so a rendering bug never leaves the teacher with a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6">
        <div role="alert" className="max-w-md rounded-xl border border-line bg-surface p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-fg">Something went wrong</h1>
          <p className="mt-2 text-sm text-fg-muted">
            The page hit an unexpected error. Your saved work is safe. Reload to continue.
          </p>
          <p className="mt-3 rounded bg-sunken px-3 py-2 font-mono text-xs break-words text-fg-muted">
            {this.state.error.message}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button variant="primary" onClick={() => window.location.reload()}>
              Reload page
            </Button>
            <Button onClick={() => window.location.assign('/')}>Go to dashboard</Button>
          </div>
        </div>
      </div>
    );
  }
}
