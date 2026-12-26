import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatShortTime, severityTextClass, statusTextClass } from '../lib/api';
import type { Defect } from '../shared/types';

interface DefectsViewProps {
  defects: Defect[];
  onSelectDefect: (defect: Defect) => void;
}

const STATUS_TABS = ['all', 'Open', 'Investigating', 'Retest Passed', 'Resolved'];

export function DefectsView({ defects, onSelectDefect }: DefectsViewProps) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [query, setQuery] = useState('');

  const safeDefects = defects ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeDefects.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (severityFilter !== 'all' && d.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        String(d.id ?? '').toLowerCase().includes(q) ||
        String(d.title ?? '').toLowerCase().includes(q) ||
        String(d.affected_url ?? '').toLowerCase().includes(q) ||
        String(d.module ?? '').toLowerCase().includes(q) ||
        String(d.portal_name ?? '').toLowerCase().includes(q)
      );
    });
  }, [safeDefects, statusFilter, severityFilter, query]);

  const hasActiveFilter = statusFilter !== 'all' || severityFilter !== 'all' || query.trim() !== '';

  function clearFilters() {
    setStatusFilter('all');
    setSeverityFilter('all');
    setQuery('');
  }

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md w-fit">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Statuses' : tab}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search defects"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, title, URL..."
              className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md w-56 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Defect Registry Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-medium tabular-nums">
            Showing {filtered.length} of {safeDefects.length} defect{safeDefects.length === 1 ? '' : 's'}
          </span>
          {hasActiveFilter && (
            <button
              onClick={clearFilters}
              className="text-blue-700 hover:underline font-medium cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">Defect ID</th>
                <th className="py-2.5 px-4">Title & Affected Page</th>
                <th className="py-2.5 px-4">Module</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">AI Summary</th>
                <th className="py-2.5 px-5 text-right">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    {hasActiveFilter
                      ? 'No defects match the current filters.'
                      : 'No defects recorded yet. Run a test suite to scan your portal.'}
                  </td>
                </tr>
              ) : (
                filtered.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => onSelectDefect(d)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {d.id}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900 leading-snug">{d.title}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">{d.affected_url}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 capitalize whitespace-nowrap">
                      {d.module}
                    </td>
                    <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${severityTextClass(d.severity)}`}>
                      {d.severity}
                    </td>
                    <td className={`py-3.5 px-4 text-xs whitespace-nowrap ${statusTextClass(d.status)}`}>
                      {d.status}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {d.ai_summary ? 'Saved' : 'Pending'}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                      {formatShortTime(d.last_seen_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
