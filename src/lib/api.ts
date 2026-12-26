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
import { extractErrorMessage } from './errorUtils';
import { staticStore } from './staticDemoStore';

let staticMode = false;

export function isStaticMode(): boolean {
  return staticMode;
}

class BackendUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

async function rawFetchJson(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<{ ok: boolean; status: number; data: unknown; isMissingBackend: boolean }> {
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
      const isHtml = /^\s*<!doctype|^\s*<html/i.test(text) || contentType.includes('text/html');
      let data: unknown = {};

      if (text && !isHtml) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { message: text.slice(0, 160) };
        }
      }

      const isMissingBackend = Boolean(
        isHtml ||
          res.status === 405 ||
          (res.status === 404 &&
            (url === '/api/dashboard' ||
              (data &&
                typeof data === 'object' &&
                'error' in data &&
                typeof (data as Record<string, unknown>).error === 'object')))
      );

      if (res.status >= 502 && res.status <= 504 && isGet && attempt < maxAttempts) {
        lastError = new Error(extractErrorMessage(data, `Server temporarily unavailable (${res.status}).`));
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }

      return { ok: res.ok && !isHtml, status: res.status, data, isMissingBackend };
    } catch (err) {
      const errorObj =
        err instanceof Error && err.name === 'AbortError'
          ? new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s for ${url}.`)
          : new Error(extractErrorMessage(err, 'Network error while contacting the server.'));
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

async function request<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const { ok, status, data, isMissingBackend } = await rawFetchJson(url, init);
  if (!ok) {
    const message = extractErrorMessage(
      data,
      isMissingBackend
        ? `Backend API endpoint ${url} is not available on this host.`
        : `Request failed (${status}).`
    );
    if (isMissingBackend) {
      throw new BackendUnavailableError(message);
    }
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  getDashboard: async (): Promise<DashboardMetrics> => {
    if (staticMode) return staticStore.getDashboard();
    try {
      return await request<DashboardMetrics>('/api/dashboard');
    } catch (err) {
      if (err instanceof BackendUnavailableError) {
        staticMode = true;
        return staticStore.getDashboard();
      }
      throw err;
    }
  },

  getPortals: async (): Promise<Portal[]> => {
    if (staticMode) return staticStore.getPortals();
    return request<Portal[]>('/api/portals');
  },
  createPortal: async (payload: {
    name: string;
    department: string;
    base_url: string;
    environment: string;
    check_interval_min: number;
  }): Promise<Portal> => {
    if (staticMode) return staticStore.createPortal(payload);
    return request<Portal>('/api/portals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deletePortal: async (id: number): Promise<{ ok: boolean }> => {
    if (staticMode) return staticStore.deletePortal(id);
    return request<{ ok: boolean }>(`/api/portals/${id}`, { method: 'DELETE' });
  },

  getSchedules: async (): Promise<Schedule[]> => {
    if (staticMode) return staticStore.getSchedules();
    return request<Schedule[]>('/api/schedules');
  },
  updateSchedule: async (
    id: number,
    payload: Partial<{
      interval_minutes: number;
      enabled: boolean;
      viewport: ViewportMode;
      check_links: boolean;
      check_forms: boolean;
      check_submissions: boolean;
      check_payments: boolean;
      check_performance: boolean;
      check_compatibility: boolean;
    }>
  ): Promise<Schedule> => {
    if (staticMode) return staticStore.updateSchedule(id, payload);
    return request<Schedule>(`/api/schedules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getRuns: async (): Promise<TestRun[]> => {
    if (staticMode) return staticStore.getRuns();
    return request<TestRun[]>('/api/runs');
  },
  getRunDetail: async (id: number): Promise<{ run: TestRun; results: TestResult[] }> => {
    if (staticMode) return staticStore.getRunDetail(id);
    return request<{ run: TestRun; results: TestResult[] }>(`/api/runs/${id}`);
  },
  executeRun: async (payload: {
    portal_id: number;
    viewport: ViewportMode;
    trigger_type?: 'manual' | 'retest';
    modules?: TestModule[];
  }): Promise<{ runId: number; passed: number; failed: number; warning: number; total: number }> => {
    if (staticMode) return staticStore.executeRun(payload);
    return request<{ runId: number; passed: number; failed: number; warning: number; total: number }>(
      '/api/runs/execute',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  getDefects: async (params?: { status?: string; severity?: string }): Promise<Defect[]> => {
    if (staticMode) return staticStore.getDefects(params);
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.severity && params.severity !== 'all') qs.set('severity', params.severity);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<Defect[]>(`/api/defects${suffix}`);
  },
  getDefect: async (id: string): Promise<Defect> => {
    if (staticMode) return staticStore.getDefect(id);
    return request<Defect>(`/api/defects/${encodeURIComponent(id)}`);
  },
  updateDefectStatus: async (id: string, status: DefectStatus): Promise<Defect> => {
    if (staticMode) return staticStore.updateDefectStatus(id, status);
    return request<Defect>(`/api/defects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  retestDefect: async (
    id: string
  ): Promise<{ run: { runId: number; passed: number; failed: number }; defect: Defect }> => {
    if (staticMode) return staticStore.retestDefect(id);
    return request<{ run: { runId: number; passed: number; failed: number }; defect: Defect }>(
      `/api/defects/${encodeURIComponent(id)}/retest`,
      { method: 'POST' }
    );
  },
  analyzeDefect: async (id: string): Promise<Defect> => {
    if (staticMode) {
      throw new Error('AI defect analysis requires the backend server with GEMINI_API_KEY configured.');
    }
    return request<Defect>(`/api/defects/${encodeURIComponent(id)}/analyze`, { method: 'POST' });
  },

  getLatestBatchAi: async (): Promise<BatchAiAnalysisResult | null> => {
    if (staticMode) return null;
    return request<BatchAiAnalysisResult | null>('/api/ai/batch-latest');
  },
  runBatchAi: async (): Promise<BatchAiAnalysisResult> => {
    if (staticMode) {
      throw new Error('AI defect clustering requires the backend server with GEMINI_API_KEY configured.');
    }
    return request<BatchAiAnalysisResult>('/api/ai/analyze-batch', { method: 'POST' });
  },

  getAlerts: async (): Promise<AlertItem[]> => {
    if (staticMode) return staticStore.getAlerts();
    return request<AlertItem[]>('/api/alerts');
  },
  acknowledgeAlert: async (id: number): Promise<{ ok: boolean }> => {
    if (staticMode) return staticStore.acknowledgeAlert(id);
    return request<{ ok: boolean }>(`/api/alerts/${id}/acknowledge`, { method: 'PATCH' });
  },
  acknowledgeAllAlerts: async (): Promise<{ ok: boolean }> => {
    if (staticMode) return staticStore.acknowledgeAllAlerts();
    return request<{ ok: boolean }>('/api/alerts/acknowledge-all', { method: 'POST' });
  },

  // Demo Government Portal
  getDemoConfig: async (): Promise<DemoDefectConfig> => {
    if (staticMode) return staticStore.getDemoConfig();
    return request<DemoDefectConfig>('/api/demo-portal/config');
  },
  updateDemoConfig: async (payload: Partial<DemoDefectConfig>): Promise<DemoDefectConfig> => {
    if (staticMode) return staticStore.updateDemoConfig(payload);
    return request<DemoDefectConfig>('/api/demo-portal/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  getDemoApplications: async (): Promise<DemoApplication[]> => {
    if (staticMode) return staticStore.getDemoApplications();
    return request<DemoApplication[]>('/api/demo-portal/applications');
  },
  getDemoPayments: async (): Promise<DemoPayment[]> => {
    if (staticMode) return staticStore.getDemoPayments();
    return request<DemoPayment[]>('/api/demo-portal/payments');
  },
  demoCall: async (
    endpoint:
      | { action: 'legacyLink' }
      | { action: 'register'; body: { full_name: string; email: string; phone: string; address: string } }
      | { action: 'createApplication'; body: { citizen_name: string; email: string; certificate_type: string; purpose: string } }
      | { action: 'lookupApplication'; trackingId: string }
      | { action: 'contactInfo' }
      | { action: 'submitContact'; body: { full_name: string; email: string; message: string } }
      | { action: 'payFee'; body: { tracking_id: string; amount: number; method: string } }
  ): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> => {
    if (staticMode) {
      switch (endpoint.action) {
        case 'legacyLink':
          return staticStore.demoLegacyLink();
        case 'register':
          return staticStore.demoRegister(endpoint.body);
        case 'createApplication':
          return staticStore.demoCreateApplication(endpoint.body);
        case 'lookupApplication':
          return staticStore.demoLookupApplication(endpoint.trackingId);
        case 'contactInfo': {
          const res = staticStore.demoContactInfo();
          if (res.data.slow_mode_active) {
            await new Promise((r) => setTimeout(r, 2550));
          }
          return res;
        }
        case 'submitContact':
          return staticStore.demoSubmitContact(endpoint.body);
        case 'payFee':
          return staticStore.demoPayFee(endpoint.body);
      }
    }

    let url = '';
    let init: RequestInit | undefined;
    switch (endpoint.action) {
      case 'legacyLink':
        url = '/api/demo-portal/services/birth-certificate-legacy';
        break;
      case 'register':
        url = '/api/demo-portal/register';
        init = { method: 'POST', body: JSON.stringify(endpoint.body) };
        break;
      case 'createApplication':
        url = '/api/demo-portal/applications';
        init = { method: 'POST', body: JSON.stringify(endpoint.body) };
        break;
      case 'lookupApplication':
        url = `/api/demo-portal/applications/${encodeURIComponent(endpoint.trackingId)}`;
        break;
      case 'contactInfo':
        url = '/api/demo-portal/contact-info';
        break;
      case 'submitContact':
        url = '/api/demo-portal/contact';
        init = { method: 'POST', body: JSON.stringify(endpoint.body) };
        break;
      case 'payFee':
        url = '/api/demo-portal/payments/charge';
        init = { method: 'POST', body: JSON.stringify(endpoint.body) };
        break;
    }

    const { ok, status, data } = await rawFetchJson(url, init);
    const normalized =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};
    return { ok, status, data: normalized };
  },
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
