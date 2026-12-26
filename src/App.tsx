import { Component, type ErrorInfo, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Globe,
  Play,
  Bug,
  Sparkles,
  FileBarChart2,
  Building2,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';
import { api } from './lib/api';
import { OverviewView } from './components/OverviewView';
import { PortalsView } from './components/PortalsView';
import { TestRunnerView } from './components/TestRunnerView';
import { DefectsView } from './components/DefectsView';
import { AiAnalysisView } from './components/AiAnalysisView';
import { ReportsAlertsView } from './components/ReportsAlertsView';
import { DemoPortalView } from './components/DemoPortalView';
import { DefectDrawer } from './components/DefectDrawer';
import type {
  AlertItem,
  BatchAiAnalysisResult,
  DashboardMetrics,
  Defect,
  Portal,
  Schedule,
  TestRun,
} from './shared/types';

type TabKey = 'overview' | 'portals' | 'runner' | 'defects' | 'ai' | 'reports' | 'demo';

const NAV_ITEMS: Array<{ id: TabKey; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'portals', label: 'URL Monitors', icon: Globe },
  { id: 'runner', label: 'Test Runner', icon: Play },
  { id: 'defects', label: 'Defects', icon: Bug },
  { id: 'ai', label: 'AI Analysis', icon: Sparkles },
  { id: 'reports', label: 'Reports & Alerts', icon: FileBarChart2 },
  { id: 'demo', label: 'Demo Portal', icon: Building2 },
];

const TAB_TITLES: Record<TabKey, string> = {
  overview: 'Overview',
  portals: 'URL Monitors & Scheduler',
  runner: 'Automated Test Runner',
  defects: 'Defect Registry',
  ai: 'AI Defect Analysis',
  reports: 'Reports & Alerts',
  demo: 'CivicServices Demo Portal',
};

class ViewErrorBoundary extends Component<
  { viewName: string; onRetry: () => void; children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { viewName: string; onRetry: () => void; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): { hasError: boolean; message: string } {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Handled by fallback UI
  }

  componentDidUpdate(prevProps: { viewName: string }): void {
    if (prevProps.viewName !== this.props.viewName && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white border border-red-200 rounded-md p-6 text-sm text-red-800 space-y-2">
          <p className="font-semibold">Unable to display {this.props.viewName}</p>
          <p className="text-xs text-red-700">{this.state.message}</p>
          <button
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              this.props.onRetry();
            }}
            className="mt-2 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [portals, setPortals] = useState<Portal[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [defects, setDefects] = useState<Defect[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [batchAi, setBatchAi] = useState<BatchAiAnalysisResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [globalRunning, setGlobalRunning] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [selectedDefect, setSelectedDefect] = useState<Defect | null>(null);
  const [avatarError, setAvatarError] = useState(false);
  const hasLoadedMetricsRef = useRef(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (selectedDefect) setSelectedDefect(null);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDefect, mobileMenuOpen]);

  const refreshAll = useCallback(async () => {
    try {
      const [mRes, pRes, sRes, rRes, dRes, aRes, bRes] = await Promise.allSettled([
        api.getDashboard(),
        api.getPortals(),
        api.getSchedules(),
        api.getRuns(),
        api.getDefects(),
        api.getAlerts(),
        api.getLatestBatchAi(),
      ]);

      const failedSections: string[] = [];

      if (mRes.status === 'fulfilled' && mRes.value && typeof mRes.value === 'object') {
        hasLoadedMetricsRef.current = true;
        setMetrics(mRes.value);
      } else {
        failedSections.push('dashboard');
      }

      if (pRes.status === 'fulfilled' && Array.isArray(pRes.value)) {
        setPortals(pRes.value);
      } else {
        failedSections.push('portals');
      }

      if (sRes.status === 'fulfilled' && Array.isArray(sRes.value)) {
        setSchedules(sRes.value);
      } else {
        failedSections.push('schedules');
      }

      if (rRes.status === 'fulfilled' && Array.isArray(rRes.value)) {
        setRuns(rRes.value);
      } else {
        failedSections.push('runs');
      }

      if (dRes.status === 'fulfilled' && Array.isArray(dRes.value)) {
        setDefects(dRes.value);
      } else {
        failedSections.push('defects');
      }

      if (aRes.status === 'fulfilled' && Array.isArray(aRes.value)) {
        setAlerts(aRes.value);
      } else {
        failedSections.push('alerts');
      }

      if (bRes.status === 'fulfilled') {
        setBatchAi(bRes.value ?? null);
      } else {
        failedSections.push('AI report');
      }

      if (mRes.status === 'rejected') {
        const reason = mRes.reason instanceof Error ? mRes.reason.message : 'Unable to connect to GovTest AI server.';
        if (!hasLoadedMetricsRef.current) {
          setLoadError(reason);
        } else {
          setBannerMsg({ kind: 'err', text: `Refresh failed: ${reason}` });
        }
      } else {
        setLoadError(null);
        if (failedSections.length > 0) {
          setBannerMsg({
            kind: 'err',
            text: `Some sections could not refresh (${failedSections.join(', ')}). Displaying available data.`,
          });
        }
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unable to connect to GovTest AI server.';
      if (!hasLoadedMetricsRef.current) {
        setLoadError(reason);
      } else {
        setBannerMsg({ kind: 'err', text: `Refresh failed: ${reason}` });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  async function handleRunPortalSuite(portalId?: number) {
    const targetId = portalId ?? portals.find((p) => p.portal_type === 'demo')?.id ?? portals[0]?.id;
    if (!targetId) return;
    setGlobalRunning(true);
    setBannerMsg(null);
    try {
      const result = await api.executeRun({
        portal_id: targetId,
        viewport: 'both',
        trigger_type: 'manual',
      });
      await refreshAll();
      setBannerMsg({
        kind: 'ok',
        text: `Test Run #${result.runId} complete: ${result.passed} passed, ${result.failed} failed, ${result.warning} warnings.`,
      });
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to execute test suite.',
      });
    } finally {
      setGlobalRunning(false);
    }
  }

  async function handleOpenDefectId(id: string) {
    try {
      const fresh = await api.getDefect(id);
      setSelectedDefect(fresh);
    } catch (err) {
      const local = defects.find((d) => d.id === id);
      if (local) {
        setSelectedDefect(local);
      } else {
        setBannerMsg({
          kind: 'err',
          text: err instanceof Error ? err.message : `Unable to open defect ${id}.`,
        });
      }
    }
  }

  function handleDefectUpdated(updated: Defect) {
    setSelectedDefect(updated);
    setDefects((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    setMetrics((prev) =>
      prev
        ? {
            ...prev,
            recent_defects: prev.recent_defects.map((d) => (d.id === updated.id ? updated : d)),
          }
        : prev
    );
  }

  async function handleAckAlert(id: number) {
    try {
      await api.acknowledgeAlert(id);
      await refreshAll();
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to acknowledge alert.',
      });
    }
  }

  async function handleAckAllAlerts() {
    try {
      await api.acknowledgeAllAlerts();
      await refreshAll();
    } catch (err) {
      setBannerMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to acknowledge alerts.',
      });
    }
  }

  function navigateTo(tab: string) {
    setActiveTab(tab as TabKey);
    setMobileMenuOpen(false);
  }

  const openCriticalCount = metrics?.critical_defects ?? 0;

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            GovTest AI
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'defects' && openCriticalCount > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-red-700">
                    {openCriticalCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 flex items-center gap-3">
          {!avatarError ? (
            <img
              src="/src/assets/images/admin_avatar_1798264551402.jpg"
              alt="QA Administrator"
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="w-9 h-9 rounded-full object-cover bg-slate-200 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold flex items-center justify-center shrink-0">
              QA
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">QA Administrator</p>
            <p className="text-[11px] text-slate-500 truncate">Digital Services Team</p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-900/40"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 h-full bg-white border-r border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-blue-700" />
                <span className="font-display text-base font-bold text-slate-900">GovTest AI</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md ${
                      active ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">GovTest AI</span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <button
            onClick={() => handleRunPortalSuite()}
            disabled={globalRunning || portals.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {globalRunning ? 'Running Suite...' : 'Run Test Suite'}
          </button>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1380px] w-full mx-auto space-y-5">
          {bannerMsg && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-md border text-xs ${
                bannerMsg.kind === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{bannerMsg.text}</span>
              <button
                onClick={() => setBannerMsg(null)}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-24 bg-white border border-slate-200 rounded-md animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-md animate-pulse" />
            </div>
          ) : loadError ? (
            <div className="bg-white border border-red-200 rounded-md p-6 text-sm text-red-800 space-y-2">
              <p className="font-semibold">Unable to load dashboard data</p>
              <p className="text-xs">{loadError}</p>
              <button
                onClick={refreshAll}
                className="mt-2 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : (
            <ViewErrorBoundary viewName={TAB_TITLES[activeTab]} onRetry={refreshAll}>
              {activeTab === 'overview' && metrics && (
                <OverviewView
                  metrics={metrics}
                  onSelectDefect={setSelectedDefect}
                  onNavigate={navigateTo}
                  onAckAlert={handleAckAlert}
                />
              )}
              {activeTab === 'portals' && (
                <PortalsView
                  portals={portals}
                  schedules={schedules}
                  onRefresh={refreshAll}
                  onRunPortal={handleRunPortalSuite}
                />
              )}
              {activeTab === 'runner' && (
                <TestRunnerView
                  portals={portals}
                  runs={runs}
                  onRefresh={refreshAll}
                  onOpenDefectId={handleOpenDefectId}
                />
              )}
              {activeTab === 'defects' && (
                <DefectsView defects={defects} onSelectDefect={setSelectedDefect} />
              )}
              {activeTab === 'ai' && (
                <AiAnalysisView
                  defects={defects}
                  latestReport={batchAi}
                  onReportUpdated={setBatchAi}
                  onOpenDefectId={handleOpenDefectId}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsAlertsView
                  alerts={alerts}
                  onAckAlert={handleAckAlert}
                  onAckAll={handleAckAllAlerts}
                  onOpenDefectId={handleOpenDefectId}
                />
              )}
              {activeTab === 'demo' && (
                <DemoPortalView onRunRetest={() => handleRunPortalSuite()} />
              )}
            </ViewErrorBoundary>
          )}
        </main>
      </div>

      {/* Defect Slide-Over Inspector */}
      <DefectDrawer
        defect={selectedDefect}
        onClose={() => setSelectedDefect(null)}
        onUpdated={handleDefectUpdated}
        onRefreshDashboard={refreshAll}
      />
    </div>
  );
}
