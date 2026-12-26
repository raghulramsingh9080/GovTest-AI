import { useState } from 'react';
import { Sparkles, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import type { BatchAiAnalysisResult, Defect } from '../shared/types';

interface AiAnalysisViewProps {
  defects: Defect[];
  latestReport: BatchAiAnalysisResult | null;
  onReportUpdated: (report: BatchAiAnalysisResult) => void;
  onOpenDefectId: (id: string) => void;
}

export function AiAnalysisView({
  defects,
  latestReport,
  onReportUpdated,
  onOpenDefectId,
}: AiAnalysisViewProps) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const openDefects = (defects ?? []).filter(
    (d) => d.status === 'Open' || d.status === 'Investigating'
  );

  const clusters = Array.isArray(latestReport?.clusters) ? latestReport.clusters : [];
  const nextActions = Array.isArray(latestReport?.top_next_actions)
    ? latestReport.top_next_actions
    : [];

  async function handleRunBatch() {
    setError(null);
    setSuccessMsg(null);
    setRunning(true);
    try {
      const report = await api.runBatchAi();
      onReportUpdated(report);
      setSuccessMsg(`Generated fresh triage brief across ${openDefects.length} open defects.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI defect grouping.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-sm font-semibold text-slate-900">AI Error Log Clustering & Triage</h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Initial defect severities (Critical, High, Medium, Low) are assigned deterministically by rule-based checks. Use AI analysis to summarize technical logs, cluster related failures, and recommend where developers should investigate first.
          </p>
        </div>
        <button
          onClick={handleRunBatch}
          disabled={running || openDefects.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className={`w-4 h-4 ${running ? 'animate-pulse' : ''}`} />
          {running ? 'Analyzing Open Defects...' : `Analyze ${openDefects.length} Open Defects`}
        </button>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 p-4 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {running && !latestReport ? (
        <div className="space-y-4">
          <div className="h-32 bg-white border border-slate-200 rounded-md animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-44 bg-white border border-slate-200 rounded-md animate-pulse" />
            <div className="h-44 bg-white border border-slate-200 rounded-md animate-pulse" />
          </div>
        </div>
      ) : latestReport ? (
        <div className="space-y-5">
          {/* Executive Summary */}
          <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-slate-900">Executive Summary</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Generated {formatShortTime(latestReport.analyzed_at)}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">
              {latestReport.executive_summary}
            </p>
            {latestReport.citizen_impact && (
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-500 mb-1">Citizen Experience Impact</p>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {latestReport.citizen_impact}
                </p>
              </div>
            )}
          </section>

          {/* Root-Cause Clusters */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Grouped Failure Clusters ({clusters.length})
            </h3>
            {clusters.length === 0 ? (
              <p className="bg-white border border-slate-200 rounded-md p-5 text-xs text-slate-500">
                No failure clusters returned in the latest report.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clusters.map((cluster, idx) => (
                  <div
                    key={`${cluster.cluster_name}-${idx}`}
                    className="bg-white border border-slate-200 rounded-md p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="text-sm font-semibold text-slate-900">
                        {cluster.cluster_name}
                      </h4>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          cluster.priority === 'Immediate'
                            ? 'text-red-700'
                            : cluster.priority === 'High'
                              ? 'text-orange-700'
                              : 'text-slate-600'
                        }`}
                      >
                        {cluster.priority} Priority
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-medium text-slate-900">Shared cause:</span>{' '}
                      {cluster.shared_cause}
                    </p>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-medium text-slate-900">Investigate:</span>{' '}
                      {cluster.recommended_investigation}
                    </p>
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-xs font-mono tabular-nums">
                      {(cluster.defect_ids ?? []).map((id) => (
                        <button
                          key={id}
                          onClick={() => onOpenDefectId(id)}
                          className="text-blue-700 hover:underline font-medium cursor-pointer"
                        >
                          {id}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Next Actions */}
          {nextActions.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-md p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Prioritized Developer Actions
              </h3>
              <ol className="space-y-2 list-decimal list-inside text-sm text-slate-700">
                {nextActions.map((step, i) => (
                  <li key={i} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-md p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No batch AI report generated yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click <span className="font-medium text-slate-900">Analyze Open Defects</span> above to group similar failures and generate an engineering triage brief using your server-side Gemini API.
          </p>
        </div>
      )}
    </div>
  );
}
