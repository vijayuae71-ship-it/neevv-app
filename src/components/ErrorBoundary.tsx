'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { isMissingFile, reloadOnce } from '@/utils/firstPaint';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/** Part of the site did not arrive, and asking again did not help. */
export const Reconnect = () => (
  <div role="alert" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', fontFamily: "'Inter Variable', system-ui, sans-serif", color: '#17263a' }}>
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>The page did not load fully</h1>
      <p style={{ fontSize: 17, margin: '8px 0 20px' }}>Check your connection, then load it again.</p>
      <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 48, padding: '0 24px', fontSize: 17, fontWeight: 600, color: '#fff', background: '#17263a', border: 0 }}>Load again</button>
    </div>
  </div>
);

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (isMissingFile(error)) reloadOnce();
    console.error('neevv Error Boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError && isMissingFile(this.state.error)) return <Reconnect />;
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-sand p-6">
          <div className="max-w-md text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mx-auto">
              <AlertTriangle size={32} className="text-red-500" />
            </div>
            <h2 className="text-xl font-bold text-gray-900">Something went wrong</h2>
            <p className="text-sm text-gray-600">
              Don't worry — your progress has been auto-saved. Refresh to continue where you left off.
            </p>
            <button
              className="btn btn-primary gap-2"
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={16} /> Refresh Page
            </button>
            <p className="text-xs text-gray-400">
              Error: {this.state.error?.message || 'Unknown error'}
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
