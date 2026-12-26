import type {
  AlertItem,
  DashboardMetrics,
  Defect,
  DefectStatus,
  DemoApplication,
  DemoDefectConfig,
  DemoPayment,
  Portal,
  Schedule,
  SeverityLevel,
  TestModule,
  TestResult,
  TestRun,
  ViewportMode,
} from '../shared/types';

const STORAGE_KEY = 'govtest_static_sandbox_v1';

interface StaticState {
  portals: Portal[];
  schedules: Schedule[];
  runs: TestRun[];
  results: TestResult[];
  defects: Defect[];
  alerts: AlertItem[];
  demoConfig: DemoDefectConfig;
  demoApplications: DemoApplication[];
  demoPayments: DemoPayment[];
  demoCitizens: Array<{ id: number; citizen_id: string; full_name: string; email: string; phone: string; address: string; created_at: string }>;
  demoContacts: Array<{ id: number; full_name: string; email: string; message: string; created_at: string }>;
  nextIds: {
    portal: number;
    schedule: number;
    run: number;
    result: number;
    alert: number;
    app: number;
    payment: number;
    citizen: number;
    contact: number;
  };
}

function buildEvidenceDataUrl(params: {
  id: string;
  severity: SeverityLevel;
  title: string;
  url: string;
  expected: string;
  actual: string;
}): string {
  const color =
    params.severity === 'Critical'
      ? '#B91C1C'
      : params.severity === 'High'
        ? '#C2410C'
        : params.severity === 'Medium'
          ? '#B45309'
          : '#334155';
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 360" width="800" height="360">
    <rect width="800" height="360" fill="#F1F5F9"/>
    <rect x="28" y="24" width="744" height="312" rx="8" fill="#FFFFFF" stroke="#CBD5E1"/>
    <rect x="28" y="24" width="744" height="44" rx="8" fill="#E2E8F0"/>
    <text x="48" y="51" font-family="monospace" font-size="13" fill="#334155">${esc(params.id)} · ${esc(params.severity.toUpperCase())} · ${esc(params.url)}</text>
    <text x="48" y="108" font-family="sans-serif" font-size="18" font-weight="700" fill="#0F172A">${esc(params.title.slice(0, 68))}</text>
    <rect x="48" y="136" width="704" height="68" rx="6" fill="#ECFDF5" stroke="#A7F3D0"/>
    <text x="64" y="162" font-family="sans-serif" font-size="12" font-weight="700" fill="#047857">EXPECTED</text>
    <text x="64" y="185" font-family="sans-serif" font-size="13" fill="#065F46">${esc(params.expected.slice(0, 86))}</text>
    <rect x="48" y="220" width="704" height="72" rx="6" fill="#FEF2F2" stroke="${color}"/>
    <text x="64" y="246" font-family="sans-serif" font-size="12" font-weight="700" fill="${color}">ACTUAL</text>
    <text x="64" y="270" font-family="sans-serif" font-size="13" fill="#7F1D1D">${esc(params.actual.slice(0, 86))}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createInitialState(): StaticState {
  const now = new Date().toISOString();
  const state: StaticState = {
    portals: [
      {
        id: 1,
        name: 'CivicServices Demo Portal',
        department: 'Citizen Digital Services Dept.',
        base_url: 'internal://demo-portal',
        portal_type: 'demo',
        environment: 'Sandbox Demo',
        check_interval_min: 15,
        is_active: 1,
        last_checked_at: now,
        last_status_code: 200,
        availability_pct: 100,
        avg_load_ms: 420,
        created_at: now,
      },
    ],
    schedules: [
      {
        id: 1,
        portal_id: 1,
        portal_name: 'CivicServices Demo Portal',
        name: 'Continuous Citizen Service Suite',
        interval_minutes: 15,
        enabled: 1,
        viewport: 'both',
        check_links: 1,
        check_forms: 1,
        check_submissions: 1,
        check_payments: 1,
        check_performance: 1,
        check_compatibility: 1,
        last_run_at: now,
        next_run_at: new Date(Date.now() + 15 * 60_000).toISOString(),
      },
    ],
    runs: [],
    results: [],
    defects: [],
    alerts: [],
    demoConfig: {
      broken_nav_link: false,
      invalid_email_accepted: true,
      missing_mandatory_validation: true,
      failed_submission_500: true,
      simulated_payment_failure: true,
      slow_contact_page: true,
      mobile_overflow_defect: true,
      updated_at: now,
    },
    demoApplications: [
      {
        id: 3,
        tracking_id: 'APP-2026-1043',
        citizen_name: 'Hannah Okafor',
        email: 'hannah.o@example.org',
        certificate_type: 'Income Certificate',
        purpose: 'Municipal housing subsidy',
        status: 'Payment Pending',
        fee_amount: 25,
        payment_status: 'Pending',
        created_at: new Date(Date.now() - 86_400_000).toISOString(),
      },
      {
        id: 2,
        tracking_id: 'APP-2026-1042',
        citizen_name: 'Daniel Morales',
        email: 'd.morales@example.org',
        certificate_type: 'Residency Certificate',
        purpose: 'School district enrollment',
        status: 'Approved',
        fee_amount: 15,
        payment_status: 'Paid',
        created_at: new Date(Date.now() - 86_400_000 * 2).toISOString(),
      },
      {
        id: 1,
        tracking_id: 'APP-2026-1041',
        citizen_name: 'Priya Nair',
        email: 'priya.nair@example.org',
        certificate_type: 'Birth Certificate',
        purpose: 'Passport renewal verification',
        status: 'Under Review',
        fee_amount: 25,
        payment_status: 'Paid',
        created_at: new Date(Date.now() - 86_400_000 * 3).toISOString(),
      },
    ],
    demoPayments: [
      {
        id: 1,
        receipt_id: 'RCP-88401',
        tracking_id: 'APP-2026-1041',
        amount: 25,
        method: 'Sandbox Card',
        status: 'Completed',
        created_at: new Date(Date.now() - 86_400_000 * 3).toISOString(),
      },
    ],
    demoCitizens: [],
    demoContacts: [],
    nextIds: {
      portal: 2,
      schedule: 2,
      run: 1,
      result: 1,
      alert: 1,
      app: 4,
      payment: 2,
      citizen: 1,
      contact: 1,
    },
  };

  runStaticSuiteInternal(state, 1, 'both', 'scheduled');
  return state;
}

function loadState(): StaticState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StaticState;
      if (parsed && Array.isArray(parsed.portals) && parsed.demoConfig) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: StaticState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function runStaticSuiteInternal(
  state: StaticState,
  portalId: number,
  viewport: ViewportMode,
  triggerType: 'manual' | 'scheduled' | 'retest',
  modules?: TestModule[]
): { runId: number; passed: number; failed: number; warning: number; total: number } {
  const portal = state.portals.find((p) => p.id === portalId) ?? state.portals[0];
  const cfg = state.demoConfig;
  const now = new Date().toISOString();
  const activeModules = new Set<TestModule>(
    modules?.length
      ? modules
      : ['availability', 'links', 'forms', 'submission', 'payment', 'performance', 'compatibility']
  );

  interface RawCheck {
    fp: string;
    module: TestModule;
    name: string;
    url: string;
    status: 'passed' | 'failed' | 'warning';
    http: number;
    ms: number;
    vp: 'desktop' | 'mobile';
    severity: SeverityLevel;
    expected: string;
    actual: string;
    title: string;
    category: string;
    cause: string;
    action: string;
  }

  const checks: RawCheck[] = [];

  if (activeModules.has('availability')) {
    checks.push({
      fp: 'demo:availability:home',
      module: 'availability',
      name: 'Portal Home Availability',
      url: '/portal',
      status: 'passed',
      http: 200,
      ms: 28,
      vp: 'desktop',
      severity: 'Critical',
      expected: 'HTTP 200 OK within 2,000 ms',
      actual: 'HTTP 200 returned in 28 ms',
      title: 'Citizen portal homepage unavailable',
      category: 'Availability & Uptime',
      cause: 'Service outage.',
      action: 'Check origin logs.',
    });
  }

  if (activeModules.has('links')) {
    checks.push({
      fp: 'demo:links:birth-legacy',
      module: 'links',
      name: 'Birth Certificate Navigation Link',
      url: '/portal/services/birth-certificate-legacy',
      status: cfg.broken_nav_link ? 'failed' : 'passed',
      http: cfg.broken_nav_link ? 404 : 200,
      ms: 35,
      vp: 'desktop',
      severity: 'High',
      expected: 'Valid destination returning HTTP 200 OK',
      actual: cfg.broken_nav_link
        ? 'HTTP 404 Not Found — broken citizen navigation link'
        : 'HTTP 200 OK — resolved cleanly',
      title: 'Broken navigation link: Birth Certificate Navigation Link (HTTP 404)',
      category: 'Broken Navigation & Links',
      cause: 'Legacy URL route was removed or renamed without configuring an HTTP 301 redirect.',
      action: 'Update the navigation link to /portal/certificates or add a 301 redirect.',
    });
  }

  if (activeModules.has('forms')) {
    checks.push({
      fp: 'demo:forms:invalid-email',
      module: 'forms',
      name: 'Citizen Registration Email Validation',
      url: '/portal/register',
      status: cfg.invalid_email_accepted ? 'failed' : 'passed',
      http: cfg.invalid_email_accepted ? 201 : 400,
      ms: 42,
      vp: 'desktop',
      severity: 'High',
      expected: 'HTTP 400 rejection for malformed email address',
      actual: cfg.invalid_email_accepted
        ? 'Server accepted malformed email with HTTP 201'
        : 'Properly rejected invalid email with HTTP 400',
      title: 'Citizen registration form accepts invalid email addresses',
      category: 'Input Validation',
      cause: 'Missing email regex validation on form and API handler.',
      action: 'Enforce strict email format validation before saving citizen records.',
    });

    checks.push({
      fp: 'demo:forms:missing-mandatory',
      module: 'forms',
      name: 'Certificate Mandatory Field Enforcement',
      url: '/portal/certificates',
      status: cfg.missing_mandatory_validation ? 'failed' : 'passed',
      http: cfg.missing_mandatory_validation ? 201 : 400,
      ms: 39,
      vp: 'desktop',
      severity: 'High',
      expected: 'HTTP 400 rejection when required fields are empty',
      actual: cfg.missing_mandatory_validation
        ? 'Blank mandatory fields bypassed validation (HTTP 201)'
        : 'Empty mandatory fields properly rejected (HTTP 400)',
      title: 'Missing mandatory-field validation on Certificate Application form',
      category: 'Input Validation',
      cause: 'Required field checks were omitted or bypassed.',
      action: 'Validate non-empty trimmed name, email, type, and purpose fields.',
    });
  }

  if (activeModules.has('submission')) {
    checks.push({
      fp: 'demo:submission:certificate-500',
      module: 'submission',
      name: 'Certificate Application Submission Flow',
      url: '/portal/certificates',
      status: cfg.failed_submission_500 ? 'failed' : 'passed',
      http: cfg.failed_submission_500 ? 500 : 201,
      ms: 61,
      vp: 'desktop',
      severity: 'Critical',
      expected: 'HTTP 201 Created with tracking ID',
      actual: cfg.failed_submission_500
        ? 'Submission failed with HTTP 500 — citizens cannot submit applications'
        : 'Submission succeeded with HTTP 201',
      title: 'Certificate application submission fails with HTTP 500 server error',
      category: 'Submission Workflow',
      cause: 'Simulated database commit exception in submission controller.',
      action: 'Wrap inserts in error-handled transactions and return clear feedback.',
    });
  }

  if (activeModules.has('payment')) {
    checks.push({
      fp: 'demo:payment:gateway-502',
      module: 'payment',
      name: 'Sandbox Payment Gateway Settlement',
      url: '/portal/payment',
      status: cfg.simulated_payment_failure ? 'failed' : 'passed',
      http: cfg.simulated_payment_failure ? 502 : 200,
      ms: 58,
      vp: 'desktop',
      severity: 'Critical',
      expected: 'HTTP 200 OK with sandbox receipt reference',
      actual: cfg.simulated_payment_failure
        ? 'Simulated gateway returned HTTP 502 Bad Gateway — no receipt generated'
        : 'Sandbox payment confirmed (HTTP 200)',
      title: 'Sandbox payment gateway fails with HTTP 502 Bad Gateway',
      category: 'Payment Workflow',
      cause: 'Upstream payment sandbox webhook timeout or circuit breaker open.',
      action: 'Add idempotent retries and clear recovery guidance.',
    });
  }

  if (activeModules.has('performance')) {
    const ms = cfg.slow_contact_page ? 2555 : 44;
    checks.push({
      fp: 'demo:performance:slow-contact',
      module: 'performance',
      name: 'Contact & Helpdesk Page Load Time',
      url: '/portal/contact',
      status: cfg.slow_contact_page ? 'warning' : 'passed',
      http: 200,
      ms,
      vp: 'desktop',
      severity: 'Medium',
      expected: 'Page response time under 2000 ms SLA',
      actual: cfg.slow_contact_page
        ? `Slow response detected: ${ms} ms (exceeds 2000 ms SLA)`
        : `Fast response: ${ms} ms (within 2000 ms SLA)`,
      title: `Slow-loading Contact & Helpdesk page (${ms} ms)`,
      category: 'Performance & Latency',
      cause: 'Uncached directory query or artificial delay active.',
      action: 'Cache static helpdesk contact info and optimize slow queries.',
    });
  }

  if (activeModules.has('compatibility') && (viewport === 'mobile' || viewport === 'both')) {
    checks.push({
      fp: 'demo:compatibility:mobile-overflow',
      module: 'compatibility',
      name: 'Mobile 390px Viewport Layout Audit',
      url: '/portal/status',
      status: cfg.mobile_overflow_defect ? 'failed' : 'passed',
      http: 200,
      ms: 16,
      vp: 'mobile',
      severity: 'Medium',
      expected: 'Document scrollWidth <= 390px with zero horizontal overflow',
      actual: cfg.mobile_overflow_defect
        ? 'Horizontal overflow detected: status table width 468px exceeds 390px viewport'
        : 'Responsive layout verified: scrollWidth matches 390px viewport',
      title: 'Horizontal overflow breaks status table on mobile viewports',
      category: 'Mobile & Cross-Device Compatibility',
      cause: 'Fixed column widths without an overflow-x-auto wrapper.',
      action: 'Wrap tables in overflow-x-auto or switch to stacked cards on mobile.',
    });
  }

  const runId = state.nextIds.run++;
  let passed = 0;
  let failed = 0;
  let warning = 0;
  let totalMs = 0;

  for (const c of checks) {
    totalMs += c.ms;
    let defectId: string | null = null;
    const existing = state.defects.find((d) => d.fingerprint === c.fp && d.portal_id === portal.id);

    if (c.status === 'passed') {
      passed++;
      if (existing && (existing.status === 'Open' || existing.status === 'Investigating')) {
        existing.status = 'Retest Passed';
        existing.last_seen_at = now;
        state.alerts.unshift({
          id: state.nextIds.alert++,
          defect_id: existing.id,
          portal_id: portal.id,
          portal_name: portal.name,
          severity: 'Low',
          channel: 'dashboard',
          recipient: 'qa-alerts@govtest.local',
          subject: `[Retest Passed] ${existing.id} verified fixed`,
          message: `Automated retest confirmed "${existing.title}" is now passing.`,
          status: 'sent',
          created_at: now,
        });
      }
    } else {
      if (c.status === 'failed') failed++;
      else warning++;

      if (existing) {
        existing.run_id = runId;
        existing.actual_result = c.actual;
        existing.last_seen_at = now;
        existing.occurrence_count += 1;
        if (existing.status === 'Retest Passed' || existing.status === 'Resolved') {
          existing.status = 'Open';
        }
        existing.screenshot_url = buildEvidenceDataUrl({
          id: existing.id,
          severity: c.severity,
          title: c.title,
          url: c.url,
          expected: c.expected,
          actual: c.actual,
        });
        defectId = existing.id;
      } else {
        const nextNum = state.defects.length + 1;
        const newId = `DEF-${String(nextNum).padStart(3, '0')}`;
        state.defects.push({
          id: newId,
          fingerprint: c.fp,
          portal_id: portal.id,
          portal_name: portal.name,
          run_id: runId,
          title: c.title,
          category: c.category,
          module: c.module,
          affected_url: c.url,
          expected_result: c.expected,
          actual_result: c.actual,
          severity: c.severity,
          status: 'Open',
          screenshot_url: buildEvidenceDataUrl({
            id: newId,
            severity: c.severity,
            title: c.title,
            url: c.url,
            expected: c.expected,
            actual: c.actual,
          }),
          technical_log: `${c.name}\nTarget: ${c.url}\nHTTP ${c.http} (${c.ms}ms)\nActual: ${c.actual}`,
          possible_cause: c.cause,
          recommended_action: c.action,
          ai_summary: null,
          ai_category: null,
          ai_root_cause: null,
          ai_fix_steps: null,
          ai_analyzed_at: null,
          occurrence_count: 1,
          first_seen_at: now,
          last_seen_at: now,
        });
        state.alerts.unshift({
          id: state.nextIds.alert++,
          defect_id: newId,
          portal_id: portal.id,
          portal_name: portal.name,
          severity: c.severity,
          channel: c.severity === 'Critical' || c.severity === 'High' ? 'email' : 'dashboard',
          recipient: 'qa-alerts@govtest.local',
          subject: `[${c.severity}] ${newId}: ${c.title}`,
          message: `Test run #${runId} on ${portal.name} detected a ${c.severity.toLowerCase()} issue on ${c.url}.`,
          status: 'sent',
          created_at: now,
        });
        defectId = newId;
      }
    }

    state.results.push({
      id: state.nextIds.result++,
      run_id: runId,
      portal_id: portal.id,
      module: c.module,
      test_name: c.name,
      target_url: c.url,
      status: c.status,
      http_status: c.http,
      response_ms: c.ms,
      viewport: c.vp,
      expected_result: c.expected,
      actual_result: c.actual,
      defect_id: defectId,
      executed_at: now,
    });
  }

  const total = checks.length;
  const avgLoadMs = total > 0 ? Math.round(totalMs / total) : 0;
  state.runs.unshift({
    id: runId,
    portal_id: portal.id,
    portal_name: portal.name,
    trigger_type: triggerType,
    viewport,
    started_at: now,
    completed_at: now,
    duration_ms: Math.max(120, avgLoadMs),
    status: 'completed',
    total_checks: total,
    passed_checks: passed,
    failed_checks: failed,
    warning_checks: warning,
    avg_load_ms: avgLoadMs,
    summary: `${passed} passed, ${failed} failed, ${warning} warnings across ${total} automated checks.`,
  });

  portal.last_checked_at = now;
  portal.avg_load_ms = avgLoadMs;
  portal.availability_pct = total > 0 ? Math.round(((total - failed) / total) * 1000) / 10 : 100;

  return { runId, passed, failed, warning, total };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const staticStore = {
  getDashboard(): DashboardMetrics {
    const s = loadState();
    const total = s.results.length;
    const passed = s.results.filter((r) => r.status === 'passed').length;
    const failed = s.results.filter((r) => r.status === 'failed').length;
    const warning = s.results.filter((r) => r.status === 'warning').length;
    const avgMs = total > 0 ? Math.round(s.results.reduce((sum, r) => sum + r.response_ms, 0) / total) : 0;
    const openDefects = s.defects.filter((d) => d.status === 'Open' || d.status === 'Investigating');
    const sevOrder: SeverityLevel[] = ['Critical', 'High', 'Medium', 'Low'];
    const modMap = new Map<TestModule, { passed: number; failed: number }>();
    for (const r of s.results) {
      const entry = modMap.get(r.module) ?? { passed: 0, failed: 0 };
      if (r.status === 'passed') entry.passed++;
      else entry.failed++;
      modMap.set(r.module, entry);
    }
    const runsHistory = [...s.runs]
      .slice(0, 12)
      .reverse()
      .map((r) => ({
        run_id: r.id,
        label: `Run #${r.id}`,
        passed: r.passed_checks,
        failed: r.failed_checks,
        warning: r.warning_checks,
        avg_load_ms: r.avg_load_ms,
        started_at: r.started_at,
      }));
    const avgAvail =
      s.portals.length > 0
        ? Math.round((s.portals.reduce((sum, p) => sum + p.availability_pct, 0) / s.portals.length) * 10) / 10
        : 100;

    return {
      total_tests_executed: total,
      passed_tests: passed,
      failed_tests: failed,
      warning_tests: warning,
      success_rate_pct: total > 0 ? Math.round((passed / total) * 1000) / 10 : 100,
      open_defects: openDefects.length,
      critical_defects: openDefects.filter((d) => d.severity === 'Critical').length,
      high_defects: openDefects.filter((d) => d.severity === 'High').length,
      resolved_defects: s.defects.filter((d) => d.status === 'Resolved' || d.status === 'Retest Passed').length,
      avg_availability_pct: avgAvail,
      avg_load_ms: avgMs,
      monitored_portals: s.portals.length,
      unacknowledged_alerts: s.alerts.filter((a) => a.status === 'sent').length,
      runs_history: runsHistory,
      severity_breakdown: sevOrder.map((severity) => ({
        severity,
        count: openDefects.filter((d) => d.severity === severity).length,
      })),
      module_breakdown: Array.from(modMap.entries()).map(([module, counts]) => ({
        module,
        passed: counts.passed,
        failed: counts.failed,
      })),
      recent_alerts: s.alerts.slice(0, 6),
      recent_defects: s.defects.slice(0, 6),
    };
  },

  getPortals: () => loadState().portals,

  createPortal(payload: { name: string; department: string; base_url: string; environment: string; check_interval_min: number }): Portal {
    const s = loadState();
    const now = new Date().toISOString();
    const portal: Portal = {
      id: s.nextIds.portal++,
      name: payload.name,
      department: payload.department,
      base_url: payload.base_url,
      portal_type: 'external',
      environment: payload.environment,
      check_interval_min: payload.check_interval_min,
      is_active: 1,
      last_checked_at: null,
      last_status_code: null,
      availability_pct: 100,
      avg_load_ms: 0,
      created_at: now,
    };
    s.portals.push(portal);
    s.schedules.push({
      id: s.nextIds.schedule++,
      portal_id: portal.id,
      portal_name: portal.name,
      name: `${portal.name} Monitor`,
      interval_minutes: portal.check_interval_min,
      enabled: 1,
      viewport: 'desktop',
      check_links: 1,
      check_forms: 0,
      check_submissions: 0,
      check_payments: 0,
      check_performance: 1,
      check_compatibility: 0,
      last_run_at: null,
      next_run_at: new Date(Date.now() + portal.check_interval_min * 60_000).toISOString(),
    });
    saveState(s);
    return portal;
  },

  deletePortal(id: number): { ok: boolean } {
    const s = loadState();
    const p = s.portals.find((x) => x.id === id);
    if (!p) throw new Error('Portal not found.');
    if (p.portal_type === 'demo') throw new Error('The built-in Demo Government Portal cannot be deleted.');
    s.portals = s.portals.filter((x) => x.id !== id);
    s.schedules = s.schedules.filter((x) => x.portal_id !== id);
    saveState(s);
    return { ok: true };
  },

  getSchedules: () => loadState().schedules,

  updateSchedule(id: number, patch: Partial<Record<string, unknown>>): Schedule {
    const s = loadState();
    const sch = s.schedules.find((x) => x.id === id);
    if (!sch) throw new Error('Schedule not found.');
    if (typeof patch.interval_minutes === 'number') sch.interval_minutes = patch.interval_minutes;
    if (typeof patch.enabled === 'boolean') {
      sch.enabled = patch.enabled ? 1 : 0;
      sch.next_run_at = patch.enabled ? new Date(Date.now() + sch.interval_minutes * 60_000).toISOString() : null;
    }
    if (patch.viewport === 'desktop' || patch.viewport === 'mobile' || patch.viewport === 'both') {
      sch.viewport = patch.viewport;
    }
    for (const k of ['check_links', 'check_forms', 'check_submissions', 'check_payments', 'check_performance', 'check_compatibility'] as const) {
      if (typeof patch[k] === 'boolean') sch[k] = patch[k] ? 1 : 0;
    }
    saveState(s);
    return sch;
  },

  getRuns: () => loadState().runs,

  getRunDetail(id: number): { run: TestRun; results: TestResult[] } {
    const s = loadState();
    const run = s.runs.find((r) => r.id === id);
    if (!run) throw new Error('Test run not found.');
    return { run, results: s.results.filter((r) => r.run_id === id) };
  },

  executeRun(payload: { portal_id: number; viewport: ViewportMode; trigger_type?: 'manual' | 'retest'; modules?: TestModule[] }) {
    const s = loadState();
    const outcome = runStaticSuiteInternal(s, payload.portal_id, payload.viewport, payload.trigger_type ?? 'manual', payload.modules);
    saveState(s);
    return outcome;
  },

  getDefects(params?: { status?: string; severity?: string }): Defect[] {
    let list = loadState().defects;
    if (params?.status && params.status !== 'all') list = list.filter((d) => d.status === params.status);
    if (params?.severity && params.severity !== 'all') list = list.filter((d) => d.severity === params.severity);
    return list;
  },

  getDefect(id: string): Defect {
    const found = loadState().defects.find((d) => d.id === id);
    if (!found) throw new Error('Defect not found.');
    return found;
  },

  updateDefectStatus(id: string, status: DefectStatus): Defect {
    const s = loadState();
    const found = s.defects.find((d) => d.id === id);
    if (!found) throw new Error('Defect not found.');
    found.status = status;
    saveState(s);
    return found;
  },

  retestDefect(id: string): { run: { runId: number; passed: number; failed: number }; defect: Defect } {
    const s = loadState();
    const found = s.defects.find((d) => d.id === id);
    if (!found) throw new Error('Defect not found.');
    const outcome = runStaticSuiteInternal(s, found.portal_id, 'both', 'retest', [found.module]);
    saveState(s);
    return { run: { runId: outcome.runId, passed: outcome.passed, failed: outcome.failed }, defect: found };
  },

  getAlerts: () => loadState().alerts,

  acknowledgeAlert(id: number): { ok: boolean } {
    const s = loadState();
    const a = s.alerts.find((x) => x.id === id);
    if (!a) throw new Error('Alert not found.');
    a.status = 'acknowledged';
    saveState(s);
    return { ok: true };
  },

  acknowledgeAllAlerts(): { ok: boolean } {
    const s = loadState();
    for (const a of s.alerts) a.status = 'acknowledged';
    saveState(s);
    return { ok: true };
  },

  getDemoConfig: () => loadState().demoConfig,

  updateDemoConfig(patch: Partial<DemoDefectConfig>): DemoDefectConfig {
    const s = loadState();
    s.demoConfig = { ...s.demoConfig, ...patch, updated_at: new Date().toISOString() };
    saveState(s);
    return s.demoConfig;
  },

  getDemoApplications: () => loadState().demoApplications,
  getDemoPayments: () => loadState().demoPayments,

  demoLegacyLink(): { ok: boolean; status: number; data: Record<string, unknown> } {
    const cfg = loadState().demoConfig;
    if (cfg.broken_nav_link) {
      return {
        ok: false,
        status: 404,
        data: { error: 'PAGE_NOT_FOUND', message: 'The legacy Birth Certificate route has moved or no longer exists.' },
      };
    }
    return {
      ok: true,
      status: 200,
      data: { ok: true, message: 'Birth Certificate online application route resolved cleanly.' },
    };
  },

  demoRegister(body: { full_name: string; email: string; phone: string; address: string }): { ok: boolean; status: number; data: Record<string, unknown> } {
    const s = loadState();
    if (!body.full_name || !body.phone) {
      return { ok: false, status: 400, data: { error: 'Full name and phone number are required.' } };
    }
    const validEmail = EMAIL_REGEX.test(body.email);
    if (!s.demoConfig.invalid_email_accepted && !validEmail) {
      return { ok: false, status: 400, data: { message: 'Please enter a valid email address (for example, name@domain.gov).' } };
    }
    const id = s.nextIds.citizen++;
    const citizenId = `CIT-${String(id).padStart(4, '0')}`;
    s.demoCitizens.unshift({ id, citizen_id: citizenId, ...body, created_at: new Date().toISOString() });
    saveState(s);
    return {
      ok: true,
      status: 201,
      data: {
        ok: true,
        citizen_id: citizenId,
        validation_notice: !validEmail ? 'Notice: This sandbox defect allowed an invalid email address to be submitted.' : null,
      },
    };
  },

  demoCreateApplication(body: { citizen_name: string; email: string; certificate_type: string; purpose: string }): { ok: boolean; status: number; data: Record<string, unknown> } {
    const s = loadState();
    if (!s.demoConfig.missing_mandatory_validation) {
      if (!body.citizen_name || !body.email || !body.certificate_type || !body.purpose) {
        return { ok: false, status: 400, data: { message: 'Citizen name, email, certificate type, and purpose are mandatory.' } };
      }
      if (!EMAIL_REGEX.test(body.email)) {
        return { ok: false, status: 400, data: { message: 'Please provide a valid email address.' } };
      }
    }
    if (s.demoConfig.failed_submission_500) {
      return { ok: false, status: 500, data: { message: 'Unexpected server error while storing the certificate application.' } };
    }
    const trackingId = `APP-2026-${Math.floor(1050 + Math.random() * 8900)}`;
    const app: DemoApplication = {
      id: s.nextIds.app++,
      tracking_id: trackingId,
      citizen_name: body.citizen_name || '(blank name accepted)',
      email: body.email || '(blank email)',
      certificate_type: body.certificate_type || '(unspecified)',
      purpose: body.purpose || '(unspecified)',
      status: 'Submitted',
      fee_amount: 25,
      payment_status: 'Pending',
      created_at: new Date().toISOString(),
    };
    s.demoApplications.unshift(app);
    saveState(s);
    return { ok: true, status: 201, data: { ok: true, tracking_id: trackingId } };
  },

  demoLookupApplication(trackingId: string): { ok: boolean; status: number; data: Record<string, unknown> } {
    const key = trackingId.trim().toUpperCase();
    const row = loadState().demoApplications.find((a) => a.tracking_id.toUpperCase() === key);
    if (!row) return { ok: false, status: 404, data: { error: 'Application ID not found.' } };
    return { ok: true, status: 200, data: row as unknown as Record<string, unknown> };
  },

  demoContactInfo(): { ok: boolean; status: number; data: Record<string, unknown> } {
    return {
      ok: true,
      status: 200,
      data: {
        office: 'CivicServices Public Helpdesk',
        email: 'helpdesk@civicservices-demo.local',
        phone: '+1 (800) 555-0194',
        hours: 'Monday – Friday, 08:30 – 17:30',
        address: '420 Municipal Plaza, Suite 100',
        slow_mode_active: loadState().demoConfig.slow_contact_page,
      },
    };
  },

  demoSubmitContact(body: { full_name: string; email: string; message: string }): { ok: boolean; status: number; data: Record<string, unknown> } {
    if (!body.full_name || !body.email || !body.message) {
      return { ok: false, status: 400, data: { error: 'Name, email, and message are required.' } };
    }
    if (!EMAIL_REGEX.test(body.email)) {
      return { ok: false, status: 400, data: { error: 'Please enter a valid email address.' } };
    }
    const s = loadState();
    s.demoContacts.unshift({ id: s.nextIds.contact++, ...body, created_at: new Date().toISOString() });
    saveState(s);
    return { ok: true, status: 201, data: { ok: true, message: 'Inquiry recorded in sandbox helpdesk queue.' } };
  },

  demoPayFee(body: { tracking_id: string; amount: number; method: string }): { ok: boolean; status: number; data: Record<string, unknown> } {
    const s = loadState();
    const id = body.tracking_id.trim().toUpperCase();
    if (!id) return { ok: false, status: 400, data: { error: 'Tracking ID is required for sandbox payment.' } };
    if (!Number.isFinite(body.amount) || body.amount <= 0) {
      return { ok: false, status: 400, data: { error: 'Please enter a valid payment amount greater than $0.' } };
    }
    if (s.demoConfig.simulated_payment_failure) {
      return { ok: false, status: 502, data: { message: 'Simulated sandbox payment gateway failure (HTTP 502). No charge was made.' } };
    }
    const receiptId = `RCP-${Math.floor(90000 + Math.random() * 9000)}`;
    s.demoPayments.unshift({
      id: s.nextIds.payment++,
      receipt_id: receiptId,
      tracking_id: id,
      amount: Math.round(body.amount * 100) / 100,
      method: body.method || 'Sandbox Card',
      status: 'Completed',
      created_at: new Date().toISOString(),
    });
    const app = s.demoApplications.find((a) => a.tracking_id.toUpperCase() === id);
    if (app) {
      app.payment_status = 'Paid';
      app.status = 'Under Review';
    }
    saveState(s);
    return { ok: true, status: 200, data: { ok: true, receipt_id: receiptId } };
  },
};
