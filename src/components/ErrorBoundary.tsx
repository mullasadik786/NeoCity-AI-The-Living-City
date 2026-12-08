import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred in NeoCity AI.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('NeoCity ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let parsedErrorMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          parsedErrorMessage = `Database ${parsed.operationType || 'operation'} error on ${parsed.path || 'record'}: ${parsed.error}`;
        }
      } catch {
        // Plain text error message
      }

      return (
        <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-xl font-semibold text-white">NeoCity Interface Interrupted</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{parsedErrorMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors"
            >
              Reload Simulation
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
