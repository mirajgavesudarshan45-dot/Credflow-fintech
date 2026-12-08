import { CredFlowLogo } from './CredFlowLogo';

interface FullPageLoaderProps {
  message: string;
  subtitle?: string;
  accent?: boolean;
}

export function FullPageLoader({ message, subtitle, accent = false }: FullPageLoaderProps) {
  return (
    <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <CredFlowLogo size={38} />
        <p className={`text-sm font-medium ${accent ? 'text-[#142B52]' : 'text-[#667085]'}`}>
          {message}
        </p>
        {subtitle && <p className="text-xs text-[#667085]">{subtitle}</p>}
      </div>
    </div>
  );
}

interface WorkspaceErrorViewProps {
  message: string;
  onRetry: () => void;
  onSignOut: () => void;
}

export function WorkspaceErrorView({ message, onRetry, onSignOut }: WorkspaceErrorViewProps) {
  return (
    <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-6">
      <div className="bg-white border border-[#E5EAF2] rounded-xl p-8 max-w-md w-full space-y-4 text-center">
        <div className="flex justify-center">
          <CredFlowLogo size={36} />
        </div>
        <h1 className="text-xl font-bold text-[#172033]">Could not open workspace</h1>
        <p className="text-sm text-[#667085] leading-relaxed">{message}</p>
        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

interface NotFoundViewProps {
  onGoHome: () => void;
}

export function NotFoundView({ onGoHome }: NotFoundViewProps) {
  return (
    <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-4 max-w-lg mx-auto">
      <div className="flex justify-center">
        <CredFlowLogo size={36} />
      </div>
      <h1 className="text-2xl font-bold text-[#172033]">Page not found</h1>
      <p className="text-sm text-[#667085]">The CredFlow page you requested does not exist.</p>
      <button
        type="button"
        onClick={onGoHome}
        className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
      >
        Go to Overview
      </button>
    </div>
  );
}
