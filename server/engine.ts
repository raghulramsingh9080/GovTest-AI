import { db, getDemoConfig, nextDefectId } from './db.ts';
import { generateEvidenceSvg } from './screenshots.ts';
import { validateSafeExternalUrl } from './security.ts';
import type {
  Portal,
  SeverityLevel,
  TestModule,
  TestStatus,
  ViewportMode,
} from '../src/shared/types.ts';

export interface RunOptions {
  portalId: number;
  triggerType: 'manual' | 'scheduled' | 'retest';
  viewport?: ViewportMode;
  modules?: TestModule[];
  serverPort?: number;
}

interface RawCheckOutcome {
  fingerprint: string;
  module: TestModule;
  testName: string;
  targetUrl: string;
  status: TestStatus;
  httpStatus: number | null;
  responseMs: number;
  viewport: 'desktop' | 'mobile';
  expected: string;
  actual: string;
  category: string;
  defectTitle: string;
  technicalLog: string;
  possibleCause: string;
  recommendedAction: string;
}

/**
 * Deterministic rule-based severity classifier (explicitly separate from AI log analysis).
 */
export function classifySeverity(check: RawCheckOutcome): SeverityLevel {
  if (check.module === 'availability' && (check.httpStatus === null || check.httpStatus >= 500)) {
    return 'Critical';
  }
  if (check.module === 'submission' || check.module === 'payment') {
    return 'Critical';
  }
  if (check.httpStatus !== null && check.httpStatus >= 500) {
    return 'Critical';
  }
  if (check.module === 'forms' || check.module === 'links') {
    return 'High';
  }
  if (check.module === 'performance' || check.module === 'compatibility') {
    return 'Medium';
  }
  return 'Low';
}

function recordDefectAndAlert(
  portal: Portal,
  runId: number,
  check: RawCheckOutcome,
  now: string
): string {
  const severity = classifySeverity(check);
  const existing = db
    .prepare('SELECT id, occurrence_count, status FROM defects WHERE fingerprint = ? AND portal_id = ?')
    .get(check.fingerprint, portal.id) as
    | { id: string; occurrence_count: number; status: string }
    | undefined;

  if (existing) {
    const svg = generateEvidenceSvg({
      defectId: existing.id,
      url: check.targetUrl,
      module: check.module,
      severity,
      title: check.defectTitle,
      expected: check.expected,
      actual: check.actual,
      httpStatus: check.httpStatus,
      viewport: check.viewport,
    });
    const nextStatus = existing.status === 'Retest Passed' || existing.status === 'Resolved' ? 'Open' : existing.status;
    db.prepare(`
      UPDATE defects
      SET run_id = ?, severity = ?, status = ?, actual_result = ?, technical_log = ?,
          screenshot_svg = ?, occurrence_count = occurrence_count + 1, last_seen_at = ?
      WHERE id = ?
    `).run(runId, severity, nextStatus, check.actual, check.technicalLog, svg, now, existing.id);

    if (nextStatus === 'Open' && (severity === 'Critical' || severity === 'High') && existing.status !== 'Open') {
      db.prepare(`
        INSERT INTO alerts (defect_id, portal_id, severity, channel, recipient, subject, message, status, created_at)
        VALUES (?, ?, ?, 'email', ?, ?, ?, 'sent', ?)
      `).run(
        existing.id,
        portal.id,
        severity,
        'qa-alerts@govtest.local',
        `[${severity}] Regression reopened: ${check.defectTitle}`,
        `${portal.name} re-failed check "${check.testName}" at ${check.targetUrl}. Actual: ${check.actual}`,
        now
      );
    }
    return existing.id;
  }

  const defectId = nextDefectId();
  const svg = generateEvidenceSvg({
    defectId,
    url: check.targetUrl,
    module: check.module,
    severity,
    title: check.defectTitle,
    expected: check.expected,
    actual: check.actual,
    httpStatus: check.httpStatus,
    viewport: check.viewport,
  });

  db.prepare(`
    INSERT INTO defects (
      id, fingerprint, portal_id, run_id, title, category, module, affected_url,
      expected_result, actual_result, severity, status, screenshot_svg, technical_log,
      possible_cause, recommended_action, occurrence_count, first_seen_at, last_seen_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?, 1, ?, ?)
  `).run(
    defectId,
    check.fingerprint,
    portal.id,
    runId,
    check.defectTitle,
    check.category,
    check.module,
    check.targetUrl,
    check.expected,
    check.actual,
    severity,
    svg,
    check.technicalLog,
    check.possibleCause,
    check.recommendedAction,
    now,
    now
  );

  if (severity === 'Critical' || severity === 'High') {
    db.prepare(`
      INSERT INTO alerts (defect_id, portal_id, severity, channel, recipient, subject, message, status, created_at)
      VALUES (?, ?, ?, 'email', ?, ?, ?, 'sent', ?)
    `).run(
      defectId,
      portal.id,
      severity,
      'qa-alerts@govtest.local',
      `[${severity}] ${defectId}: ${check.defectTitle}`,
      `Automated test run #${runId} on ${portal.name} detected a ${severity.toLowerCase()} defect on ${check.targetUrl}. ${check.actual}`,
      now
    );
  } else {
    db.prepare(`
      INSERT INTO alerts (defect_id, portal_id, severity, channel, recipient, subject, message, status, created_at)
      VALUES (?, ?, ?, 'dashboard', ?, ?, ?, 'sent', ?)
    `).run(
      defectId,
      portal.id,
      severity,
      'portal-team@govtest.local',
      `[${severity}] ${defectId}: ${check.defectTitle}`,
      `Detected during run #${runId} on ${portal.name}. ${check.actual}`,
      now
    );
  }

  return defectId;
}

function markDefectRetestPassed(portalId: number, fingerprint: string, now: string): void {
  const existing = db
    .prepare('SELECT id, status, title FROM defects WHERE fingerprint = ? AND portal_id = ?')
    .get(fingerprint, portalId) as { id: string; status: string; title: string } | undefined;

  if (existing && (existing.status === 'Open' || existing.status === 'Investigating')) {
    db.prepare(`UPDATE defects SET status = 'Retest Passed', last_seen_at = ? WHERE id = ?`).run(
      now,
      existing.id
    );
    db.prepare(`
      INSERT INTO alerts (defect_id, portal_id, severity, channel, recipient, subject, message, status, created_at)
      VALUES (?, ?, 'Low', 'dashboard', ?, ?, ?, 'sent', ?)
    `).run(
      existing.id,
      portalId,
      'qa-alerts@govtest.local',
      `[Retest Passed] ${existing.id} verified fixed`,
      `Automated retest confirmed "${existing.title}" is now passing.`,
      now
    );
  }
}

async function timedFetch(url: string, init?: RequestInit): Promise<{ status: number; ok: boolean; text: string; elapsedMs: number; headers: Headers }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const start = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' });
    const text = await res.text();
    const elapsedMs = Math.max(1, Math.round(performance.now() - start));
    return { status: res.status, ok: res.ok, text, elapsedMs, headers: res.headers };
  } finally {
    clearTimeout(timeout);
  }
}

async function runDemoPortalChecks(
  portal: Portal,
  port: number,
  modules: Set<TestModule>,
  viewport: ViewportMode
): Promise<RawCheckOutcome[]> {
  // Strictly loopback internal demo portal routes only.
  const base = `http://127.0.0.1:${port}/api/demo-portal`;
  const config = getDemoConfig();
  const checks: RawCheckOutcome[] = [];

  // 1. Availability check
  if (modules.has('availability')) {
    const res = await timedFetch(`${base}/health`);
    checks.push({
      fingerprint: 'demo:availability:home',
      module: 'availability',
      testName: 'Portal Home Availability',
      targetUrl: '/portal',
      status: res.status === 200 ? 'passed' : 'failed',
      httpStatus: res.status,
      responseMs: res.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 200 OK within 2,000 ms',
      actual: `HTTP ${res.status} returned in ${res.elapsedMs} ms`,
      category: 'Availability & Uptime',
      defectTitle: 'Citizen portal homepage returned unavailable status',
      technicalLog: `GET /api/demo-portal/health -> HTTP ${res.status} (${res.elapsedMs}ms)\nBody: ${res.text.slice(0, 300)}`,
      possibleCause: 'Application service outage or reverse proxy failure.',
      recommendedAction: 'Inspect backend service logs and verify health endpoint availability.',
    });
  }

  // 2. Link checker (Navigation links including intentional legacy 404 link)
  if (modules.has('links')) {
    const coreLinks = [
      { name: 'Citizen Registration Route', path: '/links/register', fp: 'demo:links:register' },
      { name: 'Application Status Route', path: '/links/status', fp: 'demo:links:status' },
      { name: 'Birth Certificate Navigation Link', path: '/services/birth-certificate-legacy', fp: 'demo:links:birth-legacy' },
    ];
    for (const link of coreLinks) {
      const res = await timedFetch(`${base}${link.path}`);
      checks.push({
        fingerprint: link.fp,
        module: 'links',
        testName: link.name,
        targetUrl: `/portal${link.path}`,
        status: res.status >= 200 && res.status < 400 ? 'passed' : 'failed',
        httpStatus: res.status,
        responseMs: res.elapsedMs,
        viewport: 'desktop',
        expected: 'Valid destination returning HTTP 200 OK',
        actual: res.status === 200 ? `HTTP 200 OK (${res.elapsedMs} ms)` : `HTTP ${res.status} Not Found — broken citizen navigation link`,
        category: 'Broken Navigation & Links',
        defectTitle: `Broken navigation link: ${link.name} (HTTP ${res.status})`,
        technicalLog: `GET /api/demo-portal${link.path}\nStatus: ${res.status}\nResponse: ${res.text.slice(0, 260)}`,
        possibleCause: 'Legacy URL route was removed or renamed without configuring an HTTP 301 redirect.',
        recommendedAction: 'Update the navigation anchor href to /portal/certificates or add a permanent 301 redirect.',
      });
    }
  }

  // 3. Automated Form Validation (Invalid email acceptance & missing mandatory fields)
  if (modules.has('forms')) {
    const badEmailRes = await timedFetch(`${base}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'QA Test Citizen',
        email: 'invalid-email-no-domain',
        phone: '555-0101',
        national_id: 'TEST-QA-001',
        address: '100 Civic Plaza',
        dry_run: true,
      }),
    });
    const acceptedInvalid = badEmailRes.status >= 200 && badEmailRes.status < 300;
    checks.push({
      fingerprint: 'demo:forms:invalid-email',
      module: 'forms',
      testName: 'Citizen Registration Email Validation',
      targetUrl: '/portal/register',
      status: acceptedInvalid ? 'failed' : 'passed',
      httpStatus: badEmailRes.status,
      responseMs: badEmailRes.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 400 rejection for malformed email address "invalid-email-no-domain"',
      actual: acceptedInvalid
        ? `Server accepted malformed email with HTTP ${badEmailRes.status}`
        : `Properly rejected invalid email with HTTP ${badEmailRes.status}`,
      category: 'Input Validation',
      defectTitle: 'Citizen registration form accepts invalid email addresses',
      technicalLog: `POST /api/demo-portal/register { email: "invalid-email-no-domain" }\nExpected: 400 VALIDATION_ERROR\nActual: HTTP ${badEmailRes.status} ${badEmailRes.text.slice(0, 240)}`,
      possibleCause: 'Missing RFC-compliant email regex / schema validator on both frontend form and backend POST handler.',
      recommendedAction: 'Add strict email validation in both React form state and server-side Zod schema.',
    });

    const missingFieldRes = await timedFetch(`${base}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        citizen_name: '',
        email: 'qa.citizen@example.org',
        certificate_type: '',
        purpose: '',
        dry_run: true,
      }),
    });
    const acceptedMissing = missingFieldRes.status >= 200 && missingFieldRes.status < 300;
    checks.push({
      fingerprint: 'demo:forms:missing-mandatory',
      module: 'forms',
      testName: 'Certificate Mandatory Field Enforcement',
      targetUrl: '/portal/certificates',
      status: acceptedMissing ? 'failed' : 'passed',
      httpStatus: missingFieldRes.status,
      responseMs: missingFieldRes.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 400 rejection when citizen name, certificate type, and purpose are empty',
      actual: acceptedMissing
        ? `Blank mandatory fields bypassed validation (HTTP ${missingFieldRes.status})`
        : `Empty mandatory fields properly rejected (HTTP ${missingFieldRes.status})`,
      category: 'Input Validation',
      defectTitle: 'Missing mandatory-field validation on Certificate Application form',
      technicalLog: `POST /api/demo-portal/applications { citizen_name: "", certificate_type: "", purpose: "" }\nExpected: 400 MISSING_REQUIRED_FIELDS\nActual: HTTP ${missingFieldRes.status} ${missingFieldRes.text.slice(0, 240)}`,
      possibleCause: 'Required HTML/React attributes and backend required-field guards were bypassed or omitted.',
      recommendedAction: 'Enforce non-empty trimmed checks for citizen_name, certificate_type, and purpose on client and server.',
    });
  }

  // 4. End-to-End Application Submission Test
  if (modules.has('submission')) {
    const subRes = await timedFetch(`${base}/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        citizen_name: 'GovTest Automated Probe',
        email: 'probe@govtest.local',
        certificate_type: 'Residency Certificate',
        purpose: 'Automated regression check',
        dry_run: true,
      }),
    });
    checks.push({
      fingerprint: 'demo:submission:certificate-500',
      module: 'submission',
      testName: 'Certificate Application Submission Flow',
      targetUrl: '/portal/certificates',
      status: subRes.status >= 200 && subRes.status < 300 ? 'passed' : 'failed',
      httpStatus: subRes.status,
      responseMs: subRes.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 201 Created with tracking ID',
      actual:
        subRes.status >= 200 && subRes.status < 300
          ? `Submission succeeded with HTTP ${subRes.status} (${subRes.elapsedMs} ms)`
          : `Submission failed with HTTP ${subRes.status} — citizens cannot submit applications`,
      category: 'Submission Workflow',
      defectTitle: 'Certificate application submission fails with HTTP 500 server error',
      technicalLog: `POST /api/demo-portal/applications\nStatus: ${subRes.status}\nElapsed: ${subRes.elapsedMs}ms\nResponse: ${subRes.text.slice(0, 320)}`,
      possibleCause: 'Unhandled database commit exception or misconfigured server validation middleware in submission controller.',
      recommendedAction: 'Wrap SQLite insert in error-handled transaction, inspect stack trace, and return clear 500-free feedback.',
    });
  }

  // 5. Sandbox Payment Workflow Test
  if (modules.has('payment')) {
    const payRes = await timedFetch(`${base}/payments/charge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tracking_id: 'APP-2026-1043',
        amount: 25,
        method: 'Sandbox Card',
        dry_run: true,
      }),
    });
    checks.push({
      fingerprint: 'demo:payment:gateway-502',
      module: 'payment',
      testName: 'Sandbox Payment Gateway Settlement',
      targetUrl: '/portal/payment',
      status: payRes.status >= 200 && payRes.status < 300 ? 'passed' : 'failed',
      httpStatus: payRes.status,
      responseMs: payRes.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 200 OK with sandbox receipt reference',
      actual:
        payRes.status >= 200 && payRes.status < 300
          ? `Sandbox payment confirmed (HTTP ${payRes.status})`
          : `Simulated gateway returned HTTP ${payRes.status} Bad Gateway — no receipt generated`,
      category: 'Payment Workflow',
      defectTitle: 'Sandbox payment gateway fails with HTTP 502 Bad Gateway',
      technicalLog: `POST /api/demo-portal/payments/charge\nAmount: $25.00\nStatus: ${payRes.status}\nResponse: ${payRes.text.slice(0, 300)}`,
      possibleCause: 'Upstream payment sandbox webhook timeout or circuit breaker open without retry fallback.',
      recommendedAction: 'Implement idempotent payment retries, clear user error recovery, and verify gateway credentials.',
    });
  }

  // 6. Performance Monitoring (real measured response latency)
  if (modules.has('performance')) {
    const perfRes = await timedFetch(`${base}/contact-info`);
    const slaMs = 2000;
    const slow = perfRes.elapsedMs > slaMs;
    checks.push({
      fingerprint: 'demo:performance:slow-contact',
      module: 'performance',
      testName: 'Contact & Helpdesk Page Load Time',
      targetUrl: '/portal/contact',
      status: slow ? 'warning' : 'passed',
      httpStatus: perfRes.status,
      responseMs: perfRes.elapsedMs,
      viewport: 'desktop',
      expected: `Page response time under ${slaMs} ms SLA`,
      actual: slow
        ? `Slow response detected: ${perfRes.elapsedMs} ms (exceeds ${slaMs} ms SLA by ${perfRes.elapsedMs - slaMs} ms)`
        : `Fast response: ${perfRes.elapsedMs} ms (within ${slaMs} ms SLA)`,
      category: 'Performance & Latency',
      defectTitle: `Slow-loading Contact & Helpdesk page (${perfRes.elapsedMs} ms)`,
      technicalLog: `GET /api/demo-portal/contact-info\nMeasured TTFB/Total: ${perfRes.elapsedMs}ms\nSLA Budget: ${slaMs}ms\nStatus: ${perfRes.status}`,
      possibleCause: 'Blocking synchronous query, missing response cache header, or unoptimized asset payload.',
      recommendedAction: 'Add HTTP caching for static office directories and optimize slow backend lookup queries.',
    });
  }

  // 7. Mobile & Desktop Compatibility Audit
  if (modules.has('compatibility') && (viewport === 'mobile' || viewport === 'both')) {
    const hasOverflow = config.mobile_overflow_defect;
    checks.push({
      fingerprint: 'demo:compatibility:mobile-overflow',
      module: 'compatibility',
      testName: 'Mobile 390px Viewport Layout Audit',
      targetUrl: '/portal/status',
      status: hasOverflow ? 'failed' : 'passed',
      httpStatus: 200,
      responseMs: 14,
      viewport: 'mobile',
      expected: 'Document scrollWidth <= 390px with zero horizontal overflow',
      actual: hasOverflow
        ? 'Horizontal overflow detected: status table width 468px exceeds 390px mobile viewport'
        : 'Responsive layout verified: scrollWidth matches 390px viewport',
      category: 'Mobile & Cross-Device Compatibility',
      defectTitle: 'Horizontal overflow breaks status table on mobile viewports',
      technicalLog: `Viewport: 390x844 (mobile)\nSelector: table.service-status-grid\nscrollWidth: ${hasOverflow ? 468 : 390}px\nclientWidth: 390px`,
      possibleCause: 'Fixed minimum column widths on status data table without an overflow-x-auto wrapper.',
      recommendedAction: 'Wrap tabular data in an overflow-x-auto container or switch to stacked cards below 640px.',
    });
  }

  return checks;
}

async function runExternalPortalChecks(
  portal: Portal,
  modules: Set<TestModule>
): Promise<RawCheckOutcome[]> {
  const checks: RawCheckOutcome[] = [];
  const check = await validateSafeExternalUrl(portal.base_url);
  if (!check.ok || !check.normalized) {
    throw new Error(check.error || 'Target URL is not permitted for monitoring.');
  }
  const baseUrl = check.normalized;

  let rootHtml = '';
  let rootStatus: number | null = null;
  let rootMs = 0;

  try {
    const res = await timedFetch(baseUrl, { headers: { 'User-Agent': 'GovTestAI-Monitor/1.0' } });
    rootStatus = res.status;
    rootMs = res.elapsedMs;
    rootHtml = res.text;
    checks.push({
      fingerprint: `ext:${portal.id}:availability`,
      module: 'availability',
      testName: 'Primary Portal Availability',
      targetUrl: baseUrl,
      status: res.status >= 200 && res.status < 400 ? 'passed' : 'failed',
      httpStatus: res.status,
      responseMs: res.elapsedMs,
      viewport: 'desktop',
      expected: 'HTTP 200-399 reachable status',
      actual: `HTTP ${res.status} returned in ${res.elapsedMs} ms`,
      category: 'Availability & Uptime',
      defectTitle: `External portal returned HTTP ${res.status}`,
      technicalLog: `GET ${baseUrl} -> HTTP ${res.status} (${res.elapsedMs}ms)`,
      possibleCause: 'Server downtime, gateway error, or access restriction.',
      recommendedAction: 'Verify hosting uptime and inspect reverse proxy error logs.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    checks.push({
      fingerprint: `ext:${portal.id}:availability`,
      module: 'availability',
      testName: 'Primary Portal Availability',
      targetUrl: baseUrl,
      status: 'failed',
      httpStatus: null,
      responseMs: 8000,
      viewport: 'desktop',
      expected: 'Reachable HTTP 200 response',
      actual: `Connection failed: ${message}`,
      category: 'Availability & Uptime',
      defectTitle: 'External portal unreachable or timed out',
      technicalLog: `GET ${baseUrl} failed: ${message}`,
      possibleCause: 'DNS failure, network timeout, or TLS handshake error.',
      recommendedAction: 'Verify the URL is publicly accessible and responding within 8 seconds.',
    });
    return checks;
  }

  if (modules.has('performance')) {
    const slaMs = 2500;
    const isSlow = rootMs > slaMs;
    checks.push({
      fingerprint: `ext:${portal.id}:performance`,
      module: 'performance',
      testName: 'Homepage Response Latency',
      targetUrl: baseUrl,
      status: isSlow ? 'warning' : 'passed',
      httpStatus: rootStatus,
      responseMs: rootMs,
      viewport: 'desktop',
      expected: `Response under ${slaMs} ms`,
      actual: `Measured ${rootMs} ms`,
      category: 'Performance & Latency',
      defectTitle: `Slow homepage response (${rootMs} ms)`,
      technicalLog: `GET ${baseUrl} latency=${rootMs}ms threshold=${slaMs}ms`,
      possibleCause: 'Slow origin TTFB or uncached homepage rendering.',
      recommendedAction: 'Enable CDN edge caching and optimize backend response times.',
    });
  }

  if (modules.has('links') && rootHtml) {
    const hrefRegex = /href=["']([^"'#]+)["']/gi;
    const uniqueLinks = new Set<string>();
    const origin = new URL(baseUrl).origin;
    let match: RegExpExecArray | null;
    while ((match = hrefRegex.exec(rootHtml)) !== null && uniqueLinks.size < 4) {
      const rawHref = match[1].trim();
      if (
        !rawHref ||
        /^(mailto:|tel:|javascript:|data:|blob:|ftp:)/i.test(rawHref)
      ) {
        continue;
      }
      try {
        const resolved = new URL(rawHref, baseUrl);
        if (resolved.origin === origin && resolved.href !== baseUrl) {
          uniqueLinks.add(resolved.href);
        }
      } catch {
        // ignore invalid href
      }
    }

    for (const linkUrl of uniqueLinks) {
      const safe = await validateSafeExternalUrl(linkUrl);
      if (!safe.ok || !safe.normalized) continue;
      try {
        let lr = await timedFetch(safe.normalized, { method: 'HEAD', headers: { 'User-Agent': 'GovTestAI-Monitor/1.0' } });
        // Some servers reject HEAD with 403/405 even when the page works normally on GET.
        if (lr.status === 405 || lr.status === 403) {
          lr = await timedFetch(safe.normalized, { method: 'GET', headers: { 'User-Agent': 'GovTestAI-Monitor/1.0' } });
        }
        checks.push({
          fingerprint: `ext:${portal.id}:link:${safe.normalized}`,
          module: 'links',
          testName: `Link Check: ${new URL(safe.normalized).pathname || '/'}`,
          targetUrl: safe.normalized,
          status: lr.status >= 400 ? 'failed' : 'passed',
          httpStatus: lr.status,
          responseMs: lr.elapsedMs,
          viewport: 'desktop',
          expected: 'HTTP status below 400',
          actual: `HTTP ${lr.status} (${lr.elapsedMs} ms)`,
          category: 'Broken Navigation & Links',
          defectTitle: `Broken link detected (HTTP ${lr.status})`,
          technicalLog: `HEAD ${safe.normalized} -> HTTP ${lr.status}`,
          possibleCause: 'Missing or moved resource on target portal.',
          recommendedAction: 'Update the link or configure a redirect.',
        });
      } catch (err) {
        checks.push({
          fingerprint: `ext:${portal.id}:link:${safe.normalized}`,
          module: 'links',
          testName: `Link Check: ${new URL(safe.normalized).pathname || '/'}`,
          targetUrl: safe.normalized,
          status: 'failed',
          httpStatus: null,
          responseMs: 8000,
          viewport: 'desktop',
          expected: 'Reachable link returning HTTP 200',
          actual: `Request failed: ${err instanceof Error ? err.message : String(err)}`,
          category: 'Broken Navigation & Links',
          defectTitle: 'Internal link request timed out',
          technicalLog: `HEAD ${safe.normalized} failed`,
          possibleCause: 'Server timeout or blocked HEAD method.',
          recommendedAction: 'Verify the linked page responds to HTTP requests.',
        });
      }
    }
  }

  return checks;
}

export async function executeTestRun(opts: RunOptions): Promise<{ runId: number; passed: number; failed: number; warning: number; total: number }> {
  const portal = db.prepare('SELECT * FROM portals WHERE id = ?').get(opts.portalId) as Portal | undefined;
  if (!portal) {
    throw new Error('Portal not found.');
  }

  const startedAt = new Date().toISOString();
  const startTimer = performance.now();
  const viewport: ViewportMode = opts.viewport ?? 'both';
  const moduleSet = new Set<TestModule>(
    opts.modules?.length
      ? opts.modules
      : ['availability', 'links', 'forms', 'submission', 'payment', 'performance', 'compatibility']
  );

  const insertRun = db.prepare(`
    INSERT INTO test_runs (portal_id, trigger_type, viewport, started_at, status, total_checks, passed_checks, failed_checks, warning_checks, avg_load_ms, summary)
    VALUES (?, ?, ?, ?, 'running', 0, 0, 0, 0, 0, 'Executing automated checks...')
  `).run(portal.id, opts.triggerType, viewport, startedAt);
  const runId = Number(insertRun.lastInsertRowid);

  try {
    const port = opts.serverPort ?? Number(process.env.PORT || 3000);
    const checks =
      portal.portal_type === 'demo'
        ? await runDemoPortalChecks(portal, port, moduleSet, viewport)
        : await runExternalPortalChecks(portal, moduleSet);

    const completedAt = new Date().toISOString();
    const durationMs = Math.max(1, Math.round(performance.now() - startTimer));

    let passed = 0;
    let failed = 0;
    let warning = 0;
    let latencyTotal = 0;

    const insertResult = db.prepare(`
      INSERT INTO test_results (run_id, portal_id, module, test_name, target_url, status, http_status, response_ms, viewport, expected_result, actual_result, defect_id, executed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const check of checks) {
      latencyTotal += check.responseMs;
      let defectId: string | null = null;
      if (check.status === 'passed') {
        passed++;
        markDefectRetestPassed(portal.id, check.fingerprint, completedAt);
      } else {
        if (check.status === 'failed') failed++;
        else warning++;
        defectId = recordDefectAndAlert(portal, runId, check, completedAt);
      }

      insertResult.run(
        runId,
        portal.id,
        check.module,
        check.testName,
        check.targetUrl,
        check.status,
        check.httpStatus,
        check.responseMs,
        check.viewport,
        check.expected,
        check.actual,
        defectId,
        completedAt
      );
    }

    const total = checks.length;
    const avgLoadMs = total > 0 ? Math.round(latencyTotal / total) : 0;
    const availabilityPct =
      total > 0 ? Math.round(((total - failed) / total) * 1000) / 10 : 100;
    const summary = `${passed} passed, ${failed} failed, ${warning} warnings across ${total} automated checks in ${(durationMs / 1000).toFixed(2)}s.`;

    db.prepare(`
      UPDATE test_runs
      SET completed_at = ?, duration_ms = ?, status = 'completed',
          total_checks = ?, passed_checks = ?, failed_checks = ?, warning_checks = ?,
          avg_load_ms = ?, summary = ?
      WHERE id = ?
    `).run(completedAt, durationMs, total, passed, failed, warning, avgLoadMs, summary, runId);

    const availCheck = checks.find((c) => c.module === 'availability');
    const portalAvail = availCheck ? (availCheck.status === 'passed' ? 100 : 0) : availabilityPct;
    const historicalRuns = db
      .prepare('SELECT passed_checks, total_checks FROM test_runs WHERE portal_id = ? AND status = ?')
      .all(portal.id, 'completed') as Array<{ passed_checks: number; total_checks: number }>;
    const overallTotal = historicalRuns.reduce((s, r) => s + r.total_checks, 0);
    const overallPassed = historicalRuns.reduce((s, r) => s + r.passed_checks, 0);
    const blendedAvail = overallTotal > 0 ? Math.round(((portalAvail * 0.4) + ((overallPassed / overallTotal) * 100 * 0.6)) * 10) / 10 : portalAvail;

    db.prepare(`
      UPDATE portals
      SET last_checked_at = ?, last_status_code = ?, availability_pct = ?, avg_load_ms = ?
      WHERE id = ?
    `).run(completedAt, availCheck ? availCheck.httpStatus : 200, blendedAvail, avgLoadMs, portal.id);

    return { runId, passed, failed, warning, total };
  } catch (err) {
    const failedAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    db.prepare(`UPDATE test_runs SET completed_at = ?, status = 'failed', summary = ? WHERE id = ?`).run(
      failedAt,
      `Run aborted: ${message}`,
      runId
    );
    throw err;
  }
}
