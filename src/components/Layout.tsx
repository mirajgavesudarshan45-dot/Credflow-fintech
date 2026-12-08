import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Building2,
  CalendarCheck2,
  FileSpreadsheet,
  FlaskConical,
  Info,
  LogOut,
  Menu,
  RotateCcw,
  Scale,
  Settings as SettingsIcon,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import type { LayoutDensity } from '@/lib/storage';
import { CredFlowLogo } from './CredFlowLogo';

export type PrimaryRoute =
  | '/'
  | '/invoices'
  | '/buyers'
  | '/collections'
  | '/forecast'
  | '/payment-rights'
  | '/assistant'
  | '/reports'
  | '/settings';

export interface SignedInUserInfo {
  displayName: string;
  email: string;
  photoURL: string | null;
}

interface LayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  hasInvoices: boolean;
  demoMode: boolean;
  onEnterDemoMode: () => void;
  onExitDemoMode: () => void;
  onResetDemoMode: () => void;
  recoveryNotice: string | null;
  onDismissRecovery: () => void;
  density: LayoutDensity;
  user: SignedInUserInfo | null;
  onSignOut: () => void;
  localImportCount?: number;
  onImportLocalData?: () => void;
  onDismissLocalImport?: () => void;
  importingLocal?: boolean;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  path: PrimaryRoute;
  label: string;
  shortLabel: string;
  icon: typeof CalendarCheck2;
}> = [
  { path: '/', label: 'Overview', shortLabel: 'Overview', icon: CalendarCheck2 },
  { path: '/invoices', label: 'Invoices', shortLabel: 'Invoices', icon: FileSpreadsheet },
  { path: '/buyers', label: 'Buyers', shortLabel: 'Buyers', icon: Building2 },
  {
    path: '/collections',
    label: 'Collection Intelligence',
    shortLabel: 'Queue',
    icon: Target,
  },
  { path: '/forecast', label: 'Cash-Flow Forecast', shortLabel: 'Forecast', icon: TrendingUp },
  { path: '/payment-rights', label: 'Payment Rights', shortLabel: 'Rights', icon: Scale },
  { path: '/assistant', label: 'AI Assistant', shortLabel: 'AI Draft', icon: Sparkles },
  { path: '/reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { path: '/settings', label: 'Settings', shortLabel: 'Settings', icon: SettingsIcon },
];

const MOBILE_BAR_ITEMS = [
  NAV_ITEMS[0], // Overview
  NAV_ITEMS[1], // Invoices
  NAV_ITEMS[3], // Collection Intelligence
  NAV_ITEMS[4], // Forecast
];

function isNavActive(currentPath: string, itemPath: PrimaryRoute): boolean {
  if (itemPath === '/') return currentPath === '/';
  if (
    itemPath === '/buyers' &&
    (currentPath.startsWith('/case-pack/') || currentPath.startsWith('/legal-notice/'))
  ) {
    return true;
  }
  return currentPath === itemPath;
}

export function Layout({
  currentPath,
  onNavigate,
  hasInvoices,
  demoMode,
  onEnterDemoMode,
  onExitDemoMode,
  onResetDemoMode,
  recoveryNotice,
  onDismissRecovery,
  density,
  user,
  onSignOut,
  localImportCount = 0,
  onImportLocalData,
  onDismissLocalImport,
  importingLocal = false,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const verticalPad = density === 'compact' ? 'py-5 sm:py-6' : 'py-6 sm:py-9';
  const initials = (user?.displayName || user?.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const handleMobileNav = (target: string) => {
    setMobileMenuOpen(false);
    onNavigate(target);
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F7F9FC] text-[#172033]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-[#142B52] focus:text-white focus:px-4 focus:py-2 focus:rounded-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar Navigation */}
      <aside
        aria-label="Sidebar navigation"
        className="no-print hidden md:flex md:flex-col md:w-64 shrink-0 bg-white border-r border-[#E5EAF2] sticky top-0 h-screen"
      >
        {/* Brand Header */}
        <div className="px-5 h-16 flex items-center border-b border-[#E5EAF2] shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 text-left min-h-[44px] whitespace-nowrap cursor-pointer"
            aria-label="CredFlow Home"
          >
            <CredFlowLogo size={30} />
            <div className="leading-tight">
              <span className="block font-[var(--font-display)] text-lg font-bold tracking-tight text-[#142B52]">
                CredFlow
              </span>
              <span className="block text-[10px] font-medium text-[#667085]">
                MSME Payment-Rights Copilot
              </span>
            </div>
          </button>
        </div>

        {/* 9-Section Primary Vertical Navigation */}
        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(currentPath, item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center gap-2.5 text-[14px] font-medium text-left transition-colors duration-150 cursor-pointer border-l-[3px] ${
                  active
                    ? 'bg-[#EFF6FF] text-[#142B52] border-[#2563EB] font-semibold'
                    : 'text-[#667085] border-transparent hover:bg-[#F7F9FC] hover:text-[#142B52]'
                }`}
              >
                <Icon
                  className={`w-[17px] h-[17px] shrink-0 ${
                    active ? 'text-[#2563EB]' : 'text-[#667085]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Primary CTA, Demo Toggle, About & User Account */}
        <div className="p-3.5 border-t border-[#E5EAF2] space-y-2 shrink-0">
          {demoMode ? (
            <button
              type="button"
              onClick={onExitDemoMode}
              className="w-full min-h-[40px] px-3 py-2 text-xs font-semibold text-[#92400E] bg-[#FFFBEB] hover:bg-[#FEF3C7] border border-[#FDE68A] rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exit Demo Mode</span>
            </button>
          ) : hasInvoices ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('/invoices')}
                className="flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload CSV</span>
              </button>
              <button
                type="button"
                onClick={onEnterDemoMode}
                title="Try isolated Demo Mode without affecting your real account"
                aria-label="Try Demo Mode"
                className="min-h-[40px] px-2.5 py-2 text-xs font-medium text-[#142B52] bg-[#F7F9FC] hover:bg-[#EFF6FF] border border-[#E5EAF2] rounded-lg inline-flex items-center justify-center cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onEnterDemoMode}
              className="w-full min-h-[40px] px-3 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Try Demo Mode</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('/about')}
            aria-current={currentPath === '/about' ? 'page' : undefined}
            className={`w-full min-h-[36px] px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
              currentPath === '/about'
                ? 'bg-[#EFF6FF] text-[#142B52] font-semibold'
                : 'text-[#667085] hover:bg-[#F7F9FC] hover:text-[#142B52]'
            }`}
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>About &amp; methodology</span>
          </button>

          {/* Signed-in Account Strip */}
          {user && (
            <div className="pt-2 border-t border-[#E5EAF2] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full border border-[#E5EAF2] object-cover shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#142B52] text-xs font-bold flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="text-xs font-semibold text-[#172033] truncate">{user.displayName}</p>
                  <p className="text-[11px] text-[#667085] truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#667085] hover:text-[#DC4444] hover:bg-[#FEF2F2] transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-white border-b border-[#E5EAF2]">
        <div className="px-4 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2 text-left min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="CredFlow Home"
          >
            <CredFlowLogo size={26} />
            <span className="font-[var(--font-display)] text-lg font-bold tracking-tight text-[#142B52]">
              CredFlow
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {demoMode ? (
              <button
                type="button"
                onClick={onExitDemoMode}
                className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg cursor-pointer"
              >
                Exit Demo
              </button>
            ) : (
              <button
                type="button"
                onClick={hasInvoices ? () => onNavigate('/invoices') : onEnterDemoMode}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#142B52] rounded-lg cursor-pointer"
              >
                {hasInvoices ? 'Upload CSV' : 'Demo Mode'}
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#E5EAF2] text-[#667085] hover:text-[#DC4444] cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Full Navigation Drawer ("More") */}
      {mobileMenuOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 bg-[#172033]/50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="All navigation sections"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="bg-white w-72 max-w-[85vw] h-full flex flex-col border-l border-[#E5EAF2]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 h-16 flex items-center justify-between border-b border-[#E5EAF2]">
              <span className="font-bold text-sm text-[#142B52]">All sections</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#667085] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(currentPath, item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleMobileNav(item.path)}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center gap-3 text-sm font-medium text-left cursor-pointer ${
                      active
                        ? 'bg-[#EFF6FF] text-[#142B52] font-semibold'
                        : 'text-[#667085] hover:bg-[#F7F9FC]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-[#2563EB]' : 'text-[#667085]'}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleMobileNav('/about')}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center gap-3 text-sm font-medium text-[#667085] hover:bg-[#F7F9FC] text-left cursor-pointer"
              >
                <Info className="w-4 h-4" />
                <span>About &amp; methodology</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Isolated Demo Mode Banner */}
        {demoMode && (
          <div
            role="status"
            className="no-print bg-[#FFFBEB] border-b border-[#FCD34D] text-[#92400E]"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong>DEMO MODE (Fictional Sample Data):</strong> Exploring Rahul Patil&rsquo;s
                  9-buyer dataset. Changes here never affect your real account ledger.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onResetDemoMode}
                  className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-[#92400E] bg-white border border-[#FCD34D] hover:bg-[#FEF3C7] rounded-md inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset sample</span>
                </button>
                <button
                  type="button"
                  onClick={onExitDemoMode}
                  className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-md cursor-pointer"
                >
                  Return to real account
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Optional Local Browser Ledger Import Banner for New Accounts */}
        {!demoMode && localImportCount > 0 && onImportLocalData && onDismissLocalImport && (
          <div
            role="region"
            aria-label="Import previous local ledger"
            className="no-print bg-[#EFF6FF] border-b border-[#BFDBFE] text-[#142B52]"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p>
                Found{' '}
                <strong className="font-semibold tabular-nums">
                  {localImportCount} invoice{localImportCount === 1 ? '' : 's'}
                </strong>{' '}
                saved previously in this browser. Import them into your private account?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={importingLocal}
                  onClick={onImportLocalData}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {importingLocal ? 'Importing…' : 'Import to account'}
                </button>
                <button
                  type="button"
                  disabled={importingLocal}
                  onClick={onDismissLocalImport}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#142B52] hover:bg-[#DBEAFE] rounded-lg cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Safe Storage / Sync Notice */}
        {recoveryNotice && (
          <div
            role="status"
            className="no-print bg-[#FEF2F2] border-b border-[#FECACA] text-[#991B1B]"
          >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-start justify-between gap-4 text-sm">
              <p>{recoveryNotice}</p>
              <button
                type="button"
                onClick={onDismissRecovery}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#991B1B] hover:text-[#172033] cursor-pointer shrink-0"
                aria-label="Dismiss notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main
          id="main-content"
          className={`flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 ${verticalPad} pb-24 md:pb-12`}
        >
          {children}
        </main>

        {/* Quiet Footer */}
        <footer className="no-print border-t border-[#E5EAF2] bg-white mb-16 md:mb-0">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#667085]">
            <p>
              CredFlow – AI Receivables Intelligence &amp; MSME Payment-Rights Copilot. Calculations
              are informational estimates; not legal advice.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/about')}
              className="md:hidden text-[#142B52] hover:text-[#2563EB] font-medium underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[36px] flex items-center cursor-pointer"
            >
              About &amp; methodology
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Fixed Bottom Navigation (4 primary + More drawer for all 9 sections) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5EAF2] safe-area-bottom"
      >
        <div className="grid grid-cols-5 h-16">
          {MOBILE_BAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(currentPath, item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'text-[#142B52] font-semibold border-t-2 border-[#2563EB]'
                    : 'text-[#667085] border-t-2 border-transparent hover:text-[#172033]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[11px] font-medium text-[#667085] border-t-2 border-transparent hover:text-[#172033] cursor-pointer"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
