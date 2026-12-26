import { Component, type ErrorInfo, type ReactNode, useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarController,
  DoughnutController,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Title,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { ArrowRight, Check } from 'lucide-react';
import { formatShortTime, severityTextClass, statusTextClass } from '../lib/api';
import type { DashboardMetrics, Defect } from '../shared/types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarController,
  DoughnutController,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Title
);

class ChartErrorBoundary extends Component<
  { fallbackLabel: string; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallbackLabel: string; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fallback renders cleanly inside the card
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
          {this.props.fallbackLabel}
        </div>
      );
    }
    return this.props.children;
  }
}

interface OverviewViewProps {
  metrics: DashboardMetrics;
  onSelectDefect: (defect: Defect) => void;
  onNavigate: (tab: string) => void;
  onAckAlert: (id: number) => Promise<void> | void;
}

export function OverviewView({
  metrics,
  onSelectDefect,
  onNavigate,
  onAckAlert,
}: OverviewViewProps) {
  const [ackingId, setAckingId] = useState<number | null>(null);
  const runsHistory = metrics.runs_history ?? [];
  const severityBreakdown = metrics.severity_breakdown ?? [];
  const moduleBreakdown = metrics.module_breakdown ?? [];
  const recentDefects = metrics.recent_defects ?? [];
  const recentAlerts = metrics.recent_alerts ?? [];

  const historyData = useMemo(
    () => ({
      labels: runsHistory.map((r) => r.label),
      datasets: [
        {
          label: 'Passed',
          data: runsHistory.map((r) => Number(r.passed ?? 0)),
          backgroundColor: '#15803D',
          borderRadius: 3,
          maxBarThickness: 28,
        },
        {
          label: 'Warning',
          data: runsHistory.map((r) => Number(r.warning ?? 0)),
          backgroundColor: '#D97706',
          borderRadius: 3,
          maxBarThickness: 28,
        },
        {
          label: 'Failed',
          data: runsHistory.map((r) => Number(r.failed ?? 0)),
          backgroundColor: '#B91C1C',
          borderRadius: 3,
          maxBarThickness: 28,
        },
      ],
    }),
    [runsHistory]
  );

  const historyOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
      },
      plugins: {
        legend: { position: 'bottom' as const, labels: { boxWidth: 10, font: { size: 11 } } },
      },
    }),
    []
  );

  const severityData = useMemo(
    () => ({
      labels: severityBreakdown.map((s) => s.severity),
      datasets: [
        {
          data: severityBreakdown.map((s) => Number(s.count ?? 0)),
          backgroundColor: ['#B91C1C', '#C2410C', '#D97706', '#64748B'],
          borderColor: '#FFFFFF',
          borderWidth: 2,
        },
      ],
    }),
    [severityBreakdown]
  );

  const severityOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '64%',
      plugins: {
        legend: { position: 'bottom' as const, labels: { boxWidth: 10, font: { size: 11 } } },
      },
    }),
    []
  );

  const totalOpenForChart = severityBreakdown.reduce((sum, s) => sum + Number(s.count ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Total Tests Executed</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {metrics.total_tests_executed ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.passed_tests ?? 0} passed · {metrics.failed_tests ?? 0} failed ·{' '}
            {metrics.warning_tests ?? 0} warnings
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Test Success Rate</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {Number(metrics.success_rate_pct ?? 0).toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Avg latency {metrics.avg_load_ms ?? 0} ms
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Critical Defects</p>
          <p className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1.5">
            {metrics.critical_defects ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.open_defects ?? 0} open · {metrics.resolved_defects ?? 0} resolved / passed
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md px-5 py-4">
          <p className="text-xs font-medium text-slate-500">Portal Availability</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {Number(metrics.avg_availability_pct ?? 0).toFixed(1)}%
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.monitored_portals ?? 0} approved portal
            {(metrics.monitored_portals ?? 0) === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Automated Test History</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Passed, warning, and failed checks across recent runs
              </p>
            </div>
            <button
              onClick={() => onNavigate('runner')}
              className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              View Runner <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="relative w-full h-64">
            {runsHistory.length > 0 ? (
              <ChartErrorBoundary fallbackLabel="Unable to render test history chart.">
                <Bar data={historyData} options={historyOptions} />
              </ChartErrorBoundary>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                No test runs recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Open Defect Severity</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rule-based classification across active issues
            </p>
          </div>
          <div className="relative w-full h-52">
            {totalOpenForChart > 0 ? (
              <ChartErrorBoundary fallbackLabel="Unable to render severity breakdown chart.">
                <Doughnut data={severityData} options={severityOptions} />
              </ChartErrorBoundary>
            ) : (
              <div className="h-full flex items-center justify-center text-center text-sm text-emerald-700 font-medium">
                No open defects detected.
              </div>
            )}
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-y-1.5 text-xs">
            {severityBreakdown.map((item) => (
              <div key={item.severity} className="flex items-center justify-between pr-3">
                <span className="text-slate-600">{item.severity}</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Split: Priority Defects Table + Recent Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recent Defects</h2>
            <button
              onClick={() => onNavigate('defects')}
              className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              All Defects <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Defect</th>
                  <th className="py-2.5 px-4">Module</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentDefects.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500 text-sm">
                      Run a test suite to populate defect findings.
                    </td>
                  </tr>
                ) : (
                  recentDefects.map((defect) => (
                    <tr
                      key={defect.id}
                      onClick={() => onSelectDefect(defect)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 leading-snug">{defect.title}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {defect.id} · {defect.affected_url}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 capitalize whitespace-nowrap">
                        {defect.module}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${severityTextClass(defect.severity)}`}>
                        {defect.severity}
                      </td>
                      <td className={`py-3 px-5 text-xs text-right whitespace-nowrap ${statusTextClass(defect.status)}`}>
                        {defect.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recent Alerts</h2>
            <button
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Log
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentAlerts.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">No alerts generated yet.</p>
            ) : (
              recentAlerts.map((alert) => (
                <div key={alert.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-slate-900 leading-snug">
                      {alert.subject}
                    </p>
                    {alert.status === 'sent' && (
                      <button
                        disabled={ackingId === alert.id}
                        onClick={async () => {
                          setAckingId(alert.id);
                          try {
                            await onAckAlert(alert.id);
                          } finally {
                            setAckingId(null);
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-emerald-700 rounded hover:bg-slate-100 cursor-pointer shrink-0 disabled:opacity-50"
                        title="Acknowledge alert"
                        aria-label="Acknowledge alert"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                    {alert.message}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {alert.channel} · {formatShortTime(alert.created_at)}
                    {alert.status === 'acknowledged' ? ' · acknowledged' : ''}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Module Breakdown Bar */}
      {moduleBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-md p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Module Test Coverage</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
            {moduleBreakdown.map((m) => {
              const total = Number(m.passed ?? 0) + Number(m.failed ?? 0);
              const pct = total > 0 ? Math.round((Number(m.passed ?? 0) / total) * 100) : 100;
              return (
                <div key={m.module} className="border-t border-slate-200 pt-2.5">
                  <p className="text-xs font-medium text-slate-600 capitalize">{m.module}</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {pct}%
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {m.passed}/{total} passed
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
