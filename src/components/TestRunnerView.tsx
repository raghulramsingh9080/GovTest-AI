import { useEffect, useState } from 'react';
import { Play, Monitor, Smartphone, Layers } from 'lucide-react';
import { api, formatShortTime, statusTextClass } from '../lib/api';
import type { Portal, TestModule, TestResult, TestRun, ViewportMode } from '../shared/types';

interface TestRunnerViewProps {
  portals: Portal[];
  runs: TestRun[];
  onRefresh: () => void;
  onOpenDefectId: (id: string) => void;
}

const ALL_MODULES: Array<{ id: TestModule; label: string }> = [
  { id: 'availability', label: 'Availability' },
  { id: 'links', label: 'Broken Links' },
  { id: 'forms', label: 'Form Validation' },
  { id: 'submission', label: 'Submissions' },
  { id: 'payment', label: 'Payment Flow' },
  { id: 'performance', label: 'Load Latency' },
  { id: 'compatibility', label: 'Mobile Layout' },
];

export function TestRunnerView({ portals, runs, onRefresh, onOpenDefectId }: TestRunnerViewProps) {
  const [selectedPortalId, setSelectedPortalId] = useState<number>(portals[0]?.id ?? 0);
  const [viewport, setViewport] = useState<ViewportMode>('both');
  const [selectedModules, setSelectedModules] = useState<TestModule[]>(
    ALL_MODULES.map((m) => m.id)
  );
  const [executing, setExecuting] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<number | null>(runs[0]?.id ?? null);
  const [runDetail, setRunDetail] = useState<{ run: TestRun; results: TestResult[] } | null>(null);

  // Keep selectedPortalId valid when portals load or are deleted
  useEffect(() => {
    if (portals.length === 0) {
      setSelectedPortalId(0);
      return;
    }
    if (!portals.some((p) => p.id === selectedPortalId)) {
      setSelectedPortalId(portals[0].id);
    }
  }, [portals, selectedPortalId]);

  // Keep activeRunId valid when runs load or cascade-delete
  useEffect(() => {
    if (runs.length === 0) {
      setActiveRunId(null);
      setRunDetail(null);
      return;
    }
    if (!activeRunId || !runs.some((r) => r.id === activeRunId)) {
      setActiveRunId(runs[0].id);
    }
  }, [runs, activeRunId]);

  useEffect(() => {
    if (!activeRunId) return;
    let cancelled = false;
    setError(null);
    setLoadingDetail(true);
    api
      .getRunDetail(activeRunId)
      .then((data) => {
        if (!cancelled) {
          setRunDetail(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRunDetail(null);
          setError(err instanceof Error ? err.message : 'Unable to load test run details.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRunId]);

  function toggleModule(mod: TestModule) {
    setSelectedModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  }

  async function handleExecute() {
    if (!selectedPortalId || !portals.some((p) => p.id === selectedPortalId)) {
      setError('Select an approved portal before executing a test suite.');
      return;
    }
    if (selectedModules.length === 0) {
      setError('Select at least one test module.');
      return;
    }
    setError(null);
    setExecuting(true);
    try {
      const outcome = await api.executeRun({
        portal_id: selectedPortalId,
        viewport,
        trigger_type: 'manual',
        modules: selectedModules,
      });
      await onRefresh();
      setActiveRunId(outcome.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automated run failed.');
    } finally {
      setExecuting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Execution Configuration */}
      <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Automated Test Engine</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Execute live link, form validation, submission, sandbox payment, performance, and mobile layout checks.
            </p>
          </div>
          <button
            onClick={handleExecute}
            disabled={executing || portals.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {executing ? 'Executing Suite...' : 'Execute Test Suite'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Target Portal</label>
            <select
              value={selectedPortalId}
              disabled={portals.length === 0}
              onChange={(e) => setSelectedPortalId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
            >
              {portals.length === 0 ? (
                <option value={0}>No portals available</option>
              ) : (
                portals.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.environment})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Viewport Profile</span>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {[
                { id: 'both' as ViewportMode, label: 'Both', icon: Layers },
                { id: 'desktop' as ViewportMode, label: 'Desktop', icon: Monitor },
                { id: 'mobile' as ViewportMode, label: 'Mobile', icon: Smartphone },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = viewport === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setViewport(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-5 gap-y-2 pt-2 text-xs text-slate-700">
          {ALL_MODULES.map((m) => (
            <label key={m.id} className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedModules.includes(m.id)}
                onChange={() => toggleModule(m.id)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>{m.label}</span>
            </label>
          ))}
        </div>

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </p>
        )}
      </section>

      {/* Split: Run History List + Detailed Check Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-700">Execution History ({runs.length})</h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {runs.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No runs yet.</p>
            ) : (
              runs.map((r) => {
                const selected = activeRunId === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => setActiveRunId(r.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">Run #{r.id}</span>
                      <span className="text-slate-500 capitalize">{r.trigger_type}</span>
                    </div>
                    <p className="text-xs text-slate-700 truncate mt-0.5">{r.portal_name}</p>
                    <p className="text-[11px] font-mono tabular-nums mt-1 text-slate-500">
                      <span className="text-emerald-700">{r.passed_checks} pass</span> ·{' '}
                      <span className="text-red-700">{r.failed_checks} fail</span> ·{' '}
                      <span className="text-amber-700">{r.warning_checks} warn</span> ·{' '}
                      {formatShortTime(r.started_at)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {runDetail ? `Run #${runDetail.run.id} Results` : 'Select a Test Run'}
              </h3>
              {runDetail?.run.summary && (
                <p className="text-xs text-slate-500 mt-0.5">{runDetail.run.summary}</p>
              )}
            </div>
            {runDetail && (
              <span className="text-xs font-mono tabular-nums text-slate-500">
                Avg {runDetail.run.avg_load_ms} ms
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Test Check</th>
                  <th className="py-2.5 px-3">Module</th>
                  <th className="py-2.5 px-3 text-right">HTTP</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-3">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Defect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {loadingDetail ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Loading test results...
                    </td>
                  </tr>
                ) : !runDetail || runDetail.results.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No test check results to display.
                    </td>
                  </tr>
                ) : (
                  runDetail.results.map((res) => (
                    <tr key={res.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{res.test_name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{res.actual_result}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600 capitalize whitespace-nowrap">
                        {res.module}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {res.http_status ?? '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {res.response_ms} ms
                      </td>
                      <td className={`py-3 px-3 capitalize whitespace-nowrap ${statusTextClass(res.status)}`}>
                        {res.status}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {res.defect_id ? (
                          <button
                            onClick={() => onOpenDefectId(res.defect_id!)}
                            className="text-blue-700 hover:underline font-medium cursor-pointer"
                          >
                            {res.defect_id}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
