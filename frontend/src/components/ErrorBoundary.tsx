import React from 'react';

interface State {
  hasError: boolean;
  error: Error | null;
}

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/**
 * Catches rendering errors in child components and shows a graceful fallback.
 * Prevents the entire terminal from going blank when a single module fails.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // In production, wire this to your error reporting service
    console.error('[RiskLab] ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div
          role="alert"
          className="bg-[var(--rl-bg-card)] border border-[var(--rl-risk-high)]/40 rounded-lg p-6 space-y-3"
        >
          <p className="text-sm font-semibold text-[var(--rl-risk-high)]">
            Erro ao renderizar este módulo
          </p>
          <p className="text-xs text-[var(--rl-text-muted)] font-mono break-all">
            {this.state.error?.message ?? 'Erro desconhecido'}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-3 py-1.5 text-xs rounded border border-[var(--rl-border)] text-[var(--rl-accent-gold)] hover:bg-[var(--rl-bg-hover)] cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
