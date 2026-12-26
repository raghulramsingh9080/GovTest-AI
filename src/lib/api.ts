import type {
  AlertItem,
  BatchAiAnalysisResult,
  DashboardMetrics,
  Defect,
  DefectStatus,
  DemoApplication,
  DemoDefectConfig,
  DemoPayment,
  Portal,
  Schedule,
  TestModule,
  TestResult,
  TestRun,
  ViewportMode,
} from '../shared/types';

async function request<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const isGet = method === 'GET';
  const timeoutMs = init?.timeoutMs ?? (url.includes('/api/ai/') || url.includes('/analyze') ? 45_000 : 12_000);
  const maxAttempts = isGet ? 2 : 1;

  const headers: Record<string, string> = {};
  if (init?.body) {
    headers['Content-Type'] = 'application/json';
  }

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...init,
        method,
        cache: isGet ? 'no-store' : init?.cache,
        signal: init?.signal ?? controller.signal,
        headers: {
          Accept: 'application/json',
          ...headers,
          ...(init?.headers as Record<string, string> | undefined),
        },
      });
      const text = await res.text();
      const contentType = res.headers.get('content-type') ?? '';
      let data: unknown = {};

      if (text) {
        if (/^\s*<!doctype|^\s*<html/i.test(text) || contentType.includes('text/html')) {
          throw new Error(
            res.ok
              ? `Server returned HTML instead of JSON for ${url}. Please restart the server.`
              : `Server unavailable (${res.status}) while loading ${url}.`
          );
        }
        try {
          data = JSON.parse(text);
        } catch {
          if (!res.ok) {
            throw new Error(`Request failed (${res.status}): ${text.slice(0, 140)}`);
          }
          throw new Error(`Invalid JSON response (${res.status}) from ${url}.`);
        }
      }

      if (!res.ok) {
        const obj = (data ?? {}) as { error?: string; message?: string };
        const err = new Error(obj.error || obj.message || `Request failed (${res.status})`);
        if (isGet && attempt < maxAttempts && [502, 503, 504].includes(res.status)) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        throw err;
      }

      return data as T;
    } catch (err) {
      const errorObj =
        err instanceof Error && err.name === 'AbortError'
          ? new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s for ${url}.`)
          : err instanceof Error
            ? err
            : new Error('Network error while contacting the server.');
      lastError = errorObj;
      if (isGet && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw errorObj;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new Error('Unable to complete request.');
}

export const api = {
  getDashboard: () => request<DashboardMetrics>('/api/dashboard'),

  getPortals: () => request<Portal[]>('/api/portals'),
  createPortal: (payload: {
    name: string;
    department: string;
    base_url: string;
    environment: string;
    check_interval_min: number;
  }) =>
    request<Portal>('/api/portals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePortal: (id: number) =>
    request<{ ok: boolean }>(`/api/portals/${id}`, { method: 'DELETE' }),

  getSchedules: () => request<Schedule[]>('/api/schedules'),
  updateSchedule: (id: number, payload: Partial<{
    interval_minutes: number;
    enabled: boolean;
    viewport: ViewportMode;
    check_links: boolean;
    check_forms: boolean;
    check_submissions: boolean;
    check_payments: boolean;
    check_performance: boolean;
    check_compatibility: boolean;
  }>) =>
    request<Schedule>(`/api/schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getRuns: () => request<TestRun[]>('/api/runs'),
  getRunDetail: (id: number) => request<{ run: TestRun; results: TestResult[] }>(`/api/runs/${id}`),
  executeRun: (payload: {
    portal_id: number;
    viewport: ViewportMode;
    trigger_type?: 'manual' | 'retest';
    modules?: TestModule[];
  }) =>
    request<{ runId: number; passed: number; failed: number; warning: number; total: number }>(
      '/api/runs/execute',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  getDefects: (params?: { status?: string; severity?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.severity && params.severity !== 'all') qs.set('severity', params.severity);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<Defect[]>(`/api/defects${suffix}`);
  },
  getDefect: (id: string) => request<Defect>(`/api/defects/${encodeURIComponent(id)}`),
  updateDefectStatus: (id: string, status: DefectStatus) =>
    request<Defect>(`/api/defects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  retestDefect: (id: string) =>
    request<{ run: { runId: number; passed: number; failed: number }; defect: Defect }>(
      `/api/defects/${encodeURIComponent(id)}/retest`,
      { method: 'POST' }
    ),
  analyzeDefect: (id: string) =>
    request<Defect>(`/api/defects/${encodeURIComponent(id)}/analyze`, { method: 'POST' }),

  getLatestBatchAi: () => request<BatchAiAnalysisResult | null>('/api/ai/batch-latest'),
  runBatchAi: () => request<BatchAiAnalysisResult>('/api/ai/analyze-batch', { method: 'POST' }),

  getAlerts: () => request<AlertItem[]>('/api/alerts'),
  acknowledgeAlert: (id: number) =>
    request<{ ok: boolean }>(`/api/alerts/${id}/acknowledge`, { method: 'PATCH' }),
  acknowledgeAllAlerts: () =>
    request<{ ok: boolean }>('/api/alerts/acknowledge-all', { method: 'POST' }),

  // Demo Government Portal
  getDemoConfig: () => request<DemoDefectConfig>('/api/demo-portal/config'),
  updateDemoConfig: (payload: Partial<DemoDefectConfig>) =>
    request<DemoDefectConfig>('/api/demo-portal/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getDemoApplications: () => request<DemoApplication[]>('/api/demo-portal/applications'),
  getDemoPayments: () => request<DemoPayment[]>('/api/demo-portal/payments'),
};

export function formatShortTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function severityTextClass(severity: string): string {
  if (severity === 'Critical') return 'text-red-700 font-semibold';
  if (severity === 'High') return 'text-orange-700 font-semibold';
  if (severity === 'Medium') return 'text-amber-700 font-medium';
  return 'text-slate-600 font-medium';
}

export function statusTextClass(status: string): string {
  if (status === 'Retest Passed' || status === 'Resolved' || status === 'passed') {
    return 'text-emerald-700 font-medium';
  }
  if (status === 'Open' || status === 'failed') {
    return 'text-red-700 font-medium';
  }
  if (status === 'Investigating' || status === 'warning') {
    return 'text-amber-700 font-medium';
  }
  return 'text-slate-600 font-medium';
}
