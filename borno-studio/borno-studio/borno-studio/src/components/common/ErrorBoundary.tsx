import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Borno Studio ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[var(--studio-bg)] p-6 text-[var(--studio-text)]">
          <div className="max-w-md rounded-2xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-6 shadow-xl">
            <div className="mb-3 flex items-center gap-3 text-red-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="text-lg font-bold">Borno Studio — Recovery Mode</h1>
            </div>
            <p className="mb-3 text-sm text-[var(--studio-muted)]">
              The editor encountered an unexpected error. Your saved projects and custom Bengali fonts
              in IndexedDB remain safe.
            </p>
            <div className="mb-4 rounded-lg bg-[var(--studio-elevated)] p-3 font-mono text-xs text-red-300">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Borno Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
