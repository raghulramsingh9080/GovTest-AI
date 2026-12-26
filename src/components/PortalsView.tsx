import { useState } from 'react';
import { Plus, Trash2, Play, Clock, Globe } from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import type { Portal, Schedule, ViewportMode } from '../shared/types';

interface PortalsViewProps {
  portals: Portal[];
  schedules: Schedule[];
  onRefresh: () => void;
  onRunPortal: (portalId: number) => Promise<void>;
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function PortalsView({ portals, schedules, onRefresh, onRunPortal }: PortalsViewProps) {
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [environment, setEnvironment] = useState('Authorized Staging');
  const [intervalMin, setIntervalMin] = useState(30);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [savingScheduleId, setSavingScheduleId] = useState<number | null>(null);

  async function handleAddPortal(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setStatusMessage(null);

    const normalizedName = name.trim();
    const normalizedUrl = normalizeUrlInput(baseUrl);
    const safeInterval = Number.isFinite(intervalMin)
      ? Math.max(1, Math.min(1440, Math.round(intervalMin)))
      : 30;

    if (normalizedName.length < 2) {
      setFormError('Please enter a portal name (at least 2 characters).');
      return;
    }
    if (!normalizedUrl) {
      setFormError('Please enter an approved website URL (for example, https://example.gov).');
      return;
    }

    setSubmitting(true);
    try {
      await api.createPortal({
        name: normalizedName,
        department: department.trim() || 'Digital Services',
        base_url: normalizedUrl,
        environment,
        check_interval_min: safeInterval,
      });
      setName('');
      setDepartment('');
      setBaseUrl('');
      setIntervalMin(30);
      setStatusMessage(`Registered "${normalizedName}" for monitoring.`);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register portal URL.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: number, portalName: string) {
    if (deletingId !== null) return;
    setFormError(null);
    setStatusMessage(null);
    setDeletingId(id);
    try {
      await api.deletePortal(id);
      setStatusMessage(`Removed "${portalName}".`);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete portal.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRun(id: number) {
    setFormError(null);
    setStatusMessage(null);
    setRunningId(id);
    try {
      await onRunPortal(id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to run check for this portal.');
    } finally {
      setRunningId(null);
    }
  }

  async function handleScheduleUpdate(
    s: Schedule,
    patch: Partial<{
      enabled: boolean;
      interval_minutes: number;
      viewport: ViewportMode;
      check_links: boolean;
      check_forms: boolean;
      check_submissions: boolean;
      check_payments: boolean;
      check_performance: boolean;
      check_compatibility: boolean;
    }>
  ) {
    setFormError(null);
    setStatusMessage(null);
    setSavingScheduleId(s.id);
    try {
      await api.updateSchedule(s.id, patch);
      setStatusMessage(`Updated schedule "${s.name}".`);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update schedule.');
    } finally {
      setSavingScheduleId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Add Approved Portal Form */}
      <section className="bg-white border border-slate-200 rounded-md p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Register Approved Website</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Only monitor authorized government test portals or staging environments. Private and localhost targets are blocked.
          </p>
        </div>

        <form onSubmit={handleAddPortal} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">Portal Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Municipal Permit Staging"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Public Works"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">Approved URL</label>
            <input
              type="text"
              inputMode="url"
              required
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://example.gov"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">Min</label>
            <input
              type="number"
              min={1}
              max={1440}
              value={intervalMin}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setIntervalMin(30);
                  return;
                }
                const n = Number(raw);
                setIntervalMin(Number.isFinite(n) ? Math.max(1, Math.min(1440, n)) : 30);
              }}
              className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Adding...' : 'Add URL'}
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <label className="inline-flex items-center gap-1.5">
            <span>Environment:</span>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
            >
              <option value="Authorized Staging">Authorized Staging</option>
              <option value="Sandbox Demo">Sandbox Demo</option>
              <option value="Pre-Production QA">Pre-Production QA</option>
            </select>
          </label>
        </div>

        {formError && (
          <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {formError}
          </p>
        )}
        {statusMessage && (
          <p className="mt-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {statusMessage}
          </p>
        )}
      </section>

      {/* Monitored Websites Table */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Monitored Portals ({portals.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">Portal & URL</th>
                <th className="py-2.5 px-4">Environment</th>
                <th className="py-2.5 px-4 text-right">Availability</th>
                <th className="py-2.5 px-4 text-right">Avg Load</th>
                <th className="py-2.5 px-4">Last Checked</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {portals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    No portals configured yet. Register an approved website above.
                  </td>
                </tr>
              ) : (
                portals.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-2 font-medium text-slate-900">
                        <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>{p.name}</span>
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5 pl-6">
                        {p.portal_type === 'demo'
                          ? '/portal (Built-in Demo Government Portal)'
                          : p.base_url}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {p.environment}
                      <span className="text-slate-400"> · {p.department}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                      {Number(p.availability_pct ?? 0).toFixed(1)}%
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                      {p.avg_load_ms ?? 0} ms
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatShortTime(p.last_checked_at)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => handleRun(p.id)}
                          disabled={runningId === p.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50 rounded-md hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                        >
                          <Play className="w-3 h-3" />
                          {runningId === p.id ? 'Running...' : 'Run Check'}
                        </button>
                        {p.portal_type !== 'demo' && (
                          <button
                            disabled={deletingId === p.id}
                            onClick={() => handleDelete(p.id, p.name)}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 cursor-pointer disabled:opacity-40"
                            title="Remove portal"
                            aria-label={`Remove ${p.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Automated Scheduler */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Automated Test Schedules</h2>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {schedules.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-md p-6 text-center text-xs text-slate-500">
              No automated schedules configured yet.
            </div>
          ) : (
            schedules.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{s.name}</h3>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {s.portal_name} · Last run: {formatShortTime(s.last_run_at)} · Next run:{' '}
                      {s.enabled ? formatShortTime(s.next_run_at) : 'Paused'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-xs text-slate-600 flex items-center gap-1.5">
                      Every
                      <select
                        value={s.interval_minutes}
                        disabled={savingScheduleId === s.id}
                        onChange={(e) =>
                          handleScheduleUpdate(s, { interval_minutes: Number(e.target.value) })
                        }
                        className="border border-slate-300 rounded px-2 py-1 text-xs font-mono tabular-nums bg-white"
                      >
                        <option value={5}>5 min</option>
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={60}>60 min</option>
                        <option value={360}>6 hr</option>
                      </select>
                    </label>

                    <select
                      value={s.viewport}
                      disabled={savingScheduleId === s.id}
                      onChange={(e) =>
                        handleScheduleUpdate(s, { viewport: e.target.value as ViewportMode })
                      }
                      className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                    >
                      <option value="both">Desktop & Mobile</option>
                      <option value="desktop">Desktop Only</option>
                      <option value="mobile">Mobile Only</option>
                    </select>

                    <button
                      onClick={() => handleScheduleUpdate(s, { enabled: !s.enabled })}
                      disabled={savingScheduleId === s.id}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors whitespace-nowrap ${
                        s.enabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {s.enabled ? 'Active' : 'Paused'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-2 pt-3 border-t border-slate-100 text-xs text-slate-700">
                  {[
                    { key: 'check_links', label: 'Broken Links' },
                    { key: 'check_forms', label: 'Form Validation' },
                    { key: 'check_submissions', label: 'Submissions' },
                    { key: 'check_payments', label: 'Sandbox Payment' },
                    { key: 'check_performance', label: 'Performance SLA' },
                    { key: 'check_compatibility', label: 'Mobile Layout' },
                  ].map((mod) => (
                    <label key={mod.key} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(s[mod.key as keyof Schedule])}
                        disabled={savingScheduleId === s.id}
                        onChange={(e) =>
                          handleScheduleUpdate(s, { [mod.key]: e.target.checked })
                        }
                        className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span>{mod.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
