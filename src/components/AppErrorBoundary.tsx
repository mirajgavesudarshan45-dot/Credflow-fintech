import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CredFlowLogo } from './CredFlowLogo';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('CredFlow UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-6">
          <div className="bg-white border border-[#E5EAF2] rounded-xl p-8 max-w-md w-full space-y-4 text-center">
            <div className="flex justify-center">
              <CredFlowLogo size={36} />
            </div>
            <h1 className="text-2xl font-bold text-[#172033]">Something went wrong</h1>
            <p className="text-sm text-[#667085] leading-relaxed">
              CredFlow encountered an unexpected display error. Your saved account ledger is safe.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Reload CredFlow
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
