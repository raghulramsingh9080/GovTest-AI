import { useMemo, useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  CheckCheck,
  Check,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { api, formatShortTime, isStaticMode, severityTextClass } from '../lib/api';
import { extractErrorMessage } from '../lib/errorUtils';
import type { AlertItem } from '../shared/types';

interface ReportsAlertsViewProps {
  alerts: AlertItem[];
  onAckAlert: (id: number) => Promise<void> | void;
  onAckAll: () => Promise<void> | void;
  onOpenDefectId: (id: string) => void;
}

type AlertFilter = 'all' | 'sent' | 'acknowledged';

export function ReportsAlertsView({
  alerts,
  onAckAlert,
  onAckAll,
  onOpenDefectId,
}: ReportsAlertsViewProps) {
  const [downloading, setDownloading] = useState<'pdf' | 'excel' | null>(null);
  const [ackFilter, setAckFilter] = useState<AlertFilter>('all');
  const [busyId, setBusyId] = useState<number | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const safeAlerts = alerts ?? [];
  const unackCount = safeAlerts.filter((a) => a.status === 'sent').length;

  const visibleAlerts = useMemo(() => {
    if (ackFilter === 'all') return safeAlerts;
    return safeAlerts.filter((a) => a.status === ackFilter);
  }, [safeAlerts, ackFilter]);

  async function downloadFile(kind: 'pdf' | 'excel') {
    setError(null);
    setFeedback(null);
    setDownloading(kind);

    try {
      if (isStaticMode()) {
        const defects = await api.getDefects();
        const csvEscape = (v: unknown) => {
          const str = String(v ?? '');
          const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
          return `"${safe.replace(/"/g, '""')}"`;
        };
        const headers = ['Defect ID', 'Title', 'Module', 'Severity', 'Status', 'Affected URL', 'Expected', 'Actual', 'Recommended Action'];
        const rows = defects.map((d) =>
          [d.id, d.title, d.module, d.severity, d.status, d.affected_url, d.expected_result, d.actual_result, d.recommended_action]
            .map(csvEscape)
            .join(',')
        );
        const csv = [headers.join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        const fname = 'govtest-ai-defects.csv';
        link.download = fname;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        setFeedback(`Downloaded ${fname} (static-host CSV export; server PDF/Excel require the Node backend).`);
        return;
      }

      const url = kind === 'pdf' ? '/api/reports/pdf' : '/api/reports/excel';
      const filename =
        kind === 'pdf' ? 'govtest-ai-defect-report.pdf' : 'govtest-ai-report.xlsx';

      const res = await fetch(url);
      if (!res.ok) {
        const text = await res.text();
        let message = `Download failed (${res.status}).`;
        try {
          const parsed = JSON.parse(text) as unknown;
          message = extractErrorMessage(parsed, message);
        } catch {
          // keep fallback message
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setFeedback(`Downloaded ${filename}.`);
    } catch (err) {
      setError(extractErrorMessage(err, `Unable to download ${kind.toUpperCase()} report.`));
    } finally {
      setDownloading(null);
    }
  }

  async function handleAckOne(id: number) {
    setError(null);
    setFeedback(null);
    setBusyId(id);
    try {
      await onAckAlert(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to acknowledge alert.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAckAllClick() {
    setError(null);
    setFeedback(null);
    setBusyId('all');
    try {
      await onAckAll();
      setFeedback('All pending alerts acknowledged.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to acknowledge alerts.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="flex items-start gap-2.5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Exportable Reports */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">PDF Defect Report</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Formatted summary of executed tests, rule-based severities, expected vs actual results, possible causes, and AI summaries for stakeholders.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => downloadFile('pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            {downloading === 'pdf' ? 'Preparing...' : 'Download PDF'}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">Excel Testing Workbook</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Multi-sheet .xlsx export containing Executive Summary metrics, complete Defect records, and full Test Execution Logs.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => downloadFile('excel')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {downloading === 'excel' ? 'Preparing...' : 'Download Excel'}
          </button>
        </div>
      </section>

      {/* Alert Notifications Table */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Notification & Email Alert Log ({visibleAlerts.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated alerts triggered when Critical or High defects appear or recover on retest.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {[
                { id: 'all' as AlertFilter, label: 'All' },
                { id: 'sent' as AlertFilter, label: `Unread (${unackCount})` },
                { id: 'acknowledged' as AlertFilter, label: 'Acknowledged' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setAckFilter(t.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                    ackFilter === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {unackCount > 0 && (
              <button
                onClick={handleAckAllClick}
                disabled={busyId !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {busyId === 'all' ? 'Updating...' : 'Acknowledge All'}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-5">Subject & Message</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Channel</th>
                <th className="py-2.5 px-4">Defect</th>
                <th className="py-2.5 px-4">Sent At</th>
                <th className="py-2.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visibleAlerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {ackFilter === 'all'
                      ? 'No alert notifications recorded yet.'
                      : 'No alerts match the selected filter.'}
                  </td>
                </tr>
              ) : (
                visibleAlerts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900">{a.subject}</div>
                      <div className="text-slate-500 mt-0.5 max-w-xl">{a.message}</div>
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${severityTextClass(a.severity)}`}>
                      {a.severity}
                    </td>
                    <td className="py-3 px-4 text-slate-600 capitalize whitespace-nowrap">
                      {a.channel} · {a.recipient}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      {a.defect_id ? (
                        <button
                          onClick={() => onOpenDefectId(a.defect_id!)}
                          className="text-blue-700 hover:underline font-medium cursor-pointer"
                        >
                          {a.defect_id}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatShortTime(a.created_at)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {a.status === 'sent' ? (
                        <button
                          onClick={() => handleAckOne(a.id)}
                          disabled={busyId !== null}
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {busyId === a.id ? 'Saving...' : 'Acknowledge'}
                        </button>
                      ) : (
                        <span className="text-slate-500">Acknowledged</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
