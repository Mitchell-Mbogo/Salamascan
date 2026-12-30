import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Menu,
  Monitor,
  ScanLine,
  Settings,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PATHOGEN_PROFILES, ZONE_LIST } from '@shared/constants';
import type { Incident, SystemSettings, ZoneId } from '@shared/types';

export type NavTab = 'scanner' | 'alerts' | 'kiosk' | 'analytics' | 'settings';

export interface ToastItem {
  id: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  incidentId?: string;
}

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  settings: SystemSettings;
  onUpdateZone: (zoneId: ZoneId) => void;
  onToggleAudio: () => void;
  apiConnected: boolean;
  openAlertCount: number;
  escalatedCount: number;
  toasts: ToastItem[];
  onDismissToast: (id: string) => void;
  onOpenIncident: (incidentId: string) => void;
  activeIncident?: Incident | null;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof ScanLine; badgeKey?: 'alerts' }> = [
  { id: 'scanner', label: 'Live Scanner', icon: ScanLine },
  { id: 'alerts', label: 'Authority Alerts', icon: Bell, badgeKey: 'alerts' },
  { id: 'kiosk', label: 'Kiosk Display', icon: Monitor },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings & Policy', icon: Settings },
];

export function Layout({
  activeTab,
  onSelectTab,
  settings,
  onUpdateZone,
  onToggleAudio,
  apiConnected,
  openAlertCount,
  escalatedCount,
  toasts,
  onDismissToast,
  onOpenIncident,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  if (activeTab === 'kiosk') {
    return <div className="min-h-screen bg-obsidian text-slate-100">{children}</div>;
  }

  const pathogen = PATHOGEN_PROFILES[settings.pathogenProfile];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-obsidian text-slate-100">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-borderSubtle bg-slatebase transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-borderSubtle px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 ring-1 ring-sky-400/35">
              <ShieldCheck className="h-5 w-5 text-sky-400" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight text-white">SentinelPPE</p>
              <p className="font-mono text-[10px] uppercase tracking-wider text-sky-400/90">
                Compliance Scanner
              </p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-slate-400 hover:bg-surface hover:text-white lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25'
                    : 'text-slate-400 hover:bg-surface hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.badgeKey === 'alerts' && openAlertCount > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      escalatedCount > 0
                        ? 'bg-red-500/20 text-red-300 ring-1 ring-red-500/40'
                        : 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30'
                    }`}
                  >
                    {openAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-borderSubtle p-4">
          <div className="rounded-lg border border-borderSubtle bg-surface/70 p-3 text-xs">
            <div className="flex items-center gap-2 font-medium text-slate-200">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              Detection Mode
            </div>
            <p className="mt-1 leading-relaxed text-slate-400">
              Hybrid browser AI (BlazeFace + COCO-SSD ROI heuristic) &amp; interactive public-zone
              simulator.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Telemetry Bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-borderSubtle bg-slatebase/90 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="rounded-md p-2 text-slate-400 hover:bg-surface hover:text-white lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2">
              <label htmlFor="zone-select" className="hidden text-xs font-medium text-slate-400 sm:inline">
                Active Zone
              </label>
              <select
                id="zone-select"
                value={settings.activeZoneId}
                onChange={(e) => onUpdateZone(e.target.value as ZoneId)}
                className="rounded-lg border border-borderSubtle bg-surface px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none focus:border-sky-400"
              >
                {ZONE_LIST.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
              </select>
            </div>

            <span className="hidden items-center gap-1.5 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-300 md:inline-flex">
              <AlertTriangle className="h-3 w-3" />
              {pathogen.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] ${
                apiConnected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
              title={apiConnected ? 'Connected to live SSE alert stream' : 'Reconnecting to API server'}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  apiConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {apiConnected ? 'API Live' : 'Offline'}
            </div>

            <button
              type="button"
              onClick={onToggleAudio}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                settings.audioAlertsEnabled
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                  : 'border-borderSubtle bg-surface text-slate-400 hover:text-slate-200'
              }`}
              title={settings.audioAlertsEnabled ? 'Mute alert chimes' : 'Enable alert chimes'}
            >
              {settings.audioAlertsEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {settings.audioAlertsEnabled ? 'Audio On' : 'Muted'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('kiosk')}
              className="hidden items-center gap-1.5 rounded-lg border border-borderSubtle bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50 hover:text-white sm:inline-flex"
            >
              <Monitor className="h-3.5 w-3.5 text-sky-400" />
              Public Kiosk
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main ref={mainRef} className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>

      {/* Live Toast Notifications */}
      <div className="pointer-events-none fixed right-4 top-20 z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-xl border p-3.5 shadow-2xl backdrop-blur-md transition-all ${
              toast.severity === 'critical'
                ? 'border-red-500/50 bg-red-950/90 text-red-50'
                : toast.severity === 'warning'
                  ? 'border-amber-500/40 bg-slatebase/95 text-slate-100'
                  : 'border-sky-500/35 bg-slatebase/95 text-slate-100'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold">{toast.title}</p>
                <p className="mt-0.5 text-xs text-slate-300/90">{toast.description}</p>
                {toast.incidentId && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenIncident(toast.incidentId!);
                      onDismissToast(toast.id);
                    }}
                    className="mt-2 font-mono text-[11px] font-medium text-sky-300 underline-offset-2 hover:underline"
                  >
                    Inspect &amp; Acknowledge →
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismissToast(toast.id)}
                className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
