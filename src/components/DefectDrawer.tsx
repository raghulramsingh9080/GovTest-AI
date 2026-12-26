import { useEffect, useState } from 'react';
import { X, RefreshCw, Sparkles, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api, formatShortTime, severityTextClass, statusTextClass } from '../lib/api';
import type { Defect, DefectStatus } from '../shared/types';

interface DefectDrawerProps {
  defect: Defect | null;
  onClose: () => void;
  onUpdated: (defect: Defect) => void;
  onRefreshDashboard: () => void;
}

const STATUSES: DefectStatus[] = ['Open', 'Investigating', 'Resolved', 'Retest Passed'];

export function DefectDrawer({ defect, onClose, onUpdated, onRefreshDashboard }: DefectDrawerProps) {
  const [analyzing, setAnalyzing] = useState(false);
  const [retesting, setRetesting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setError(null);
    setFeedback(null);
    setImgError(false);
  }, [defect?.id]);

  if (!defect) return null;

  async function handleStatusChange(nextStatus: DefectStatus) {
    if (!defect) return;
    setError(null);
    setFeedback(null);
    setUpdatingStatus(true);
    try {
      const updated = await api.updateDefectStatus(defect.id, nextStatus);
      onUpdated(updated);
      onRefreshDashboard();
      setFeedback(`Status updated to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update defect status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleRetest() {
    if (!defect) return;
    setError(null);
    setFeedback(null);
    setRetesting(true);
    try {
      const res = await api.retestDefect(defect.id);
      onUpdated(res.defect);
      onRefreshDashboard();
      setFeedback(
        res.defect.status === 'Retest Passed'
          ? 'Retest passed. Defect automatically marked as Retest Passed.'
          : 'Retest completed. The defect is still reproducible.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retest failed.');
    } finally {
      setRetesting(false);
    }
  }

  async function handleAnalyzeAi() {
    if (!defect) return;
    setError(null);
    setFeedback(null);
    setAnalyzing(true);
    try {
      const updated = await api.analyzeDefect(defect.id);
      onUpdated(updated);
      onRefreshDashboard();
      setFeedback('AI root-cause analysis saved to SQLite.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35" onClick={onClose}>
      <aside
        className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Defect details for ${defect.id}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums mb-1.5">
              <span className="text-slate-900 font-semibold">{defect.id}</span>
              <span aria-hidden="true">·</span>
              <span className={severityTextClass(defect.severity)}>{defect.severity}</span>
              <span aria-hidden="true">·</span>
              <span className={statusTextClass(defect.status)}>{defect.status}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{defect.module}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 leading-snug">{defect.title}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close defect details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-slate-50 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <label htmlFor="defect-status-select" className="text-xs font-medium text-slate-600">
              Status
            </label>
            <select
              id="defect-status-select"
              value={defect.status}
              disabled={updatingStatus}
              onChange={(e) => handleStatusChange(e.target.value as DefectStatus)}
              className="text-xs font-medium bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRetest}
              disabled={retesting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retesting ? 'animate-spin' : ''}`} />
              {retesting ? 'Retesting...' : 'Retest Now'}
            </button>
            <button
              onClick={handleAnalyzeAi}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className={`w-3.5 h-3.5 ${analyzing ? 'animate-pulse' : ''}`} />
              {analyzing ? 'Analyzing...' : 'Analyze with AI'}
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {error && (
            <div className="flex items-start gap-2.5 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-start gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Evidence Screenshot */}
          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Captured Evidence Screenshot</h3>
            <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-100">
              {!imgError ? (
                <img
                  src={defect.screenshot_url}
                  alt={`Evidence capture for ${defect.id}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-auto block"
                />
              ) : (
                <div className="px-5 py-8 text-center text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-800">{defect.id} — Evidence snapshot unavailable</p>
                  <p>{defect.actual_result}</p>
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
              Affected URL: {defect.affected_url} · First seen {formatShortTime(defect.first_seen_at)} · Occurrences: {defect.occurrence_count}
            </p>
          </section>

          {/* Expected vs Actual */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <p className="text-xs font-semibold text-emerald-700 mb-1">Expected Result</p>
              <p className="text-sm text-slate-700 leading-relaxed">{defect.expected_result}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-red-700 mb-1">Actual Result</p>
              <p className="text-sm text-slate-900 leading-relaxed">{defect.actual_result}</p>
            </div>
          </section>

          {/* Rule-Based Triage */}
          <section className="pt-4 border-t border-slate-200 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Rule-Based Classification</h3>
            <div>
              <p className="text-xs font-medium text-slate-500">Possible Cause</p>
              <p className="text-sm text-slate-800 mt-0.5 leading-relaxed">{defect.possible_cause}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Recommended Action</p>
              <p className="text-sm text-slate-800 mt-0.5 leading-relaxed">{defect.recommended_action}</p>
            </div>
          </section>

          {/* AI Analysis */}
          <section className="pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-900">AI Error Log Analysis</h3>
              {defect.ai_analyzed_at && (
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {formatShortTime(defect.ai_analyzed_at)}
                </span>
              )}
            </div>
            {defect.ai_summary ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3 text-sm">
                <div>
                  <p className="text-xs font-medium text-slate-500">Suggested Category</p>
                  <p className="text-slate-900 font-medium mt-0.5">{defect.ai_category}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Summary</p>
                  <p className="text-slate-800 mt-0.5 leading-relaxed">{defect.ai_summary}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Likely Root Cause</p>
                  <p className="text-slate-800 mt-0.5 leading-relaxed">{defect.ai_root_cause}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">Suggested Developer Steps</p>
                  <p className="text-slate-800 mt-0.5 whitespace-pre-line leading-relaxed">
                    {defect.ai_fix_steps}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                No AI summary saved yet. Click <span className="font-medium text-slate-900">Analyze with AI</span> to summarize the technical error log and suggest targeted fixes.
              </p>
            )}
          </section>

          {/* Technical Log */}
          <section className="pt-4 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Technical Error Log</h3>
            <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
              {defect.technical_log}
            </pre>
          </section>
        </div>
      </aside>
    </div>
  );
}
