import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db, getDemoConfig, initDatabase } from './server/db.ts';
import { executeTestRun } from './server/engine.ts';
import { analyzeDefectBatch, analyzeSingleDefect } from './server/ai.ts';
import { sendExcelReport, sendPdfReport } from './server/reports.ts';
import { startScheduler } from './server/scheduler.ts';
import { validateSafeExternalUrl } from './server/security.ts';
import type {
  AlertItem,
  Defect,
  DemoDefectConfig,
  Portal,
  SeverityLevel,
  TestModule,
  ViewportMode,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

initDatabase();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.set('etag', false);

// Prevent stale/304 empty JSON responses and nosniff issues on API responses
app.use('/api', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

function formatDefectRow(row: Record<string, unknown>): Defect {
  return {
    id: String(row.id),
    fingerprint: String(row.fingerprint),
    portal_id: Number(row.portal_id),
    portal_name: row.portal_name ? String(row.portal_name) : undefined,
    run_id: Number(row.run_id),
    title: String(row.title),
    category: String(row.category),
    module: String(row.module) as TestModule,
    affected_url: String(row.affected_url),
    expected_result: String(row.expected_result),
    actual_result: String(row.actual_result),
    severity: String(row.severity) as SeverityLevel,
    status: String(row.status) as Defect['status'],
    screenshot_url: `/api/defects/${encodeURIComponent(String(row.id))}/screenshot?v=${encodeURIComponent(String(row.last_seen_at))}`,
    technical_log: String(row.technical_log),
    possible_cause: String(row.possible_cause),
    recommended_action: String(row.recommended_action),
    ai_summary: row.ai_summary ? String(row.ai_summary) : null,
    ai_category: row.ai_category ? String(row.ai_category) : null,
    ai_root_cause: row.ai_root_cause ? String(row.ai_root_cause) : null,
    ai_fix_steps: row.ai_fix_steps ? String(row.ai_fix_steps) : null,
    ai_analyzed_at: row.ai_analyzed_at ? String(row.ai_analyzed_at) : null,
    occurrence_count: Number(row.occurrence_count),
    first_seen_at: String(row.first_seen_at),
    last_seen_at: String(row.last_seen_at),
  };
}

// ============================================================
// LIVE DEMO GOVERNMENT PORTAL BACKEND (/api/demo-portal/*)
// Intentionally fault-injectable sandbox portal for GovTest AI
// ============================================================

app.get('/api/demo-portal/health', (_req, res) => {
  res.json({ status: 'ok', portal: 'CivicServices Demo Portal', timestamp: new Date().toISOString() });
});

app.get('/api/demo-portal/config', (_req, res) => {
  res.json(getDemoConfig());
});

const DemoConfigSchema = z.object({
  broken_nav_link: z.boolean().optional(),
  invalid_email_accepted: z.boolean().optional(),
  missing_mandatory_validation: z.boolean().optional(),
  failed_submission_500: z.boolean().optional(),
  simulated_payment_failure: z.boolean().optional(),
  slow_contact_page: z.boolean().optional(),
  mobile_overflow_defect: z.boolean().optional(),
});

app.patch('/api/demo-portal/config', (req, res) => {
  const parsed = DemoConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid configuration payload.' });
    return;
  }
  const current = getDemoConfig();
  const next: DemoDefectConfig = {
    broken_nav_link: parsed.data.broken_nav_link ?? current.broken_nav_link,
    invalid_email_accepted: parsed.data.invalid_email_accepted ?? current.invalid_email_accepted,
    missing_mandatory_validation:
      parsed.data.missing_mandatory_validation ?? current.missing_mandatory_validation,
    failed_submission_500: parsed.data.failed_submission_500 ?? current.failed_submission_500,
    simulated_payment_failure:
      parsed.data.simulated_payment_failure ?? current.simulated_payment_failure,
    slow_contact_page: parsed.data.slow_contact_page ?? current.slow_contact_page,
    mobile_overflow_defect: parsed.data.mobile_overflow_defect ?? current.mobile_overflow_defect,
    updated_at: new Date().toISOString(),
  };

  db.prepare(`
    UPDATE demo_portal_config
    SET broken_nav_link = ?, invalid_email_accepted = ?, missing_mandatory_validation = ?,
        failed_submission_500 = ?, simulated_payment_failure = ?, slow_contact_page = ?,
        mobile_overflow_defect = ?, updated_at = ?
    WHERE id = 1
  `).run(
    next.broken_nav_link ? 1 : 0,
    next.invalid_email_accepted ? 1 : 0,
    next.missing_mandatory_validation ? 1 : 0,
    next.failed_submission_500 ? 1 : 0,
    next.simulated_payment_failure ? 1 : 0,
    next.slow_contact_page ? 1 : 0,
    next.mobile_overflow_defect ? 1 : 0,
    next.updated_at
  );

  res.json(next);
});

app.get('/api/demo-portal/links/register', (_req, res) => {
  res.json({ ok: true, page: 'Citizen Registration' });
});

app.get('/api/demo-portal/links/status', (_req, res) => {
  res.json({ ok: true, page: 'Application Status Tracker' });
});

app.get('/api/demo-portal/services/birth-certificate-legacy', (_req, res) => {
  const cfg = getDemoConfig();
  if (cfg.broken_nav_link) {
    res.status(404).json({
      error: 'PAGE_NOT_FOUND',
      message: 'The legacy Birth Certificate route has moved or no longer exists.',
    });
    return;
  }
  res.json({
    ok: true,
    redirected_to: '/portal/certificates',
    message: 'Birth Certificate online application route resolved cleanly.',
  });
});

app.post('/api/demo-portal/register', (req, res) => {
  const cfg = getDemoConfig();
  const body = req.body ?? {};
  const fullName = String(body.full_name ?? '').trim();
  const email = String(body.email ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const nationalId = String(body.national_id ?? '').trim();
  const address = String(body.address ?? '').trim();
  const dryRun = Boolean(body.dry_run);

  if (!fullName || !phone) {
    res.status(400).json({ error: 'Full name and phone number are required.' });
    return;
  }

  if (!cfg.invalid_email_accepted && !EMAIL_REGEX.test(email)) {
    res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: 'Please enter a valid email address (for example, name@domain.gov).',
    });
    return;
  }

  if (dryRun) {
    res.status(201).json({
      ok: true,
      dry_run: true,
      warning: !EMAIL_REGEX.test(email) ? 'Invalid email was accepted because validation is disabled.' : null,
    });
    return;
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(`
      INSERT INTO demo_citizens (full_name, email, phone, national_id, address, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(fullName, email, phone, nationalId || 'DEMO-ID', address || 'Not provided', now);

  res.status(201).json({
    ok: true,
    citizen_id: `CIT-${String(Number(info.lastInsertRowid)).padStart(4, '0')}`,
    email,
    validation_notice:
      !EMAIL_REGEX.test(email)
        ? 'Notice: This sandbox defect allowed an invalid email address to be submitted.'
        : null,
  });
});

app.get('/api/demo-portal/citizens', (_req, res) => {
  const rows = db.prepare('SELECT * FROM demo_citizens ORDER BY id DESC LIMIT 20').all();
  res.json(rows);
});

app.post('/api/demo-portal/applications', (req, res) => {
  const cfg = getDemoConfig();
  const body = req.body ?? {};
  const citizenName = String(body.citizen_name ?? '').trim();
  const email = String(body.email ?? '').trim();
  const certificateType = String(body.certificate_type ?? '').trim();
  const purpose = String(body.purpose ?? '').trim();
  const dryRun = Boolean(body.dry_run);

  if (!cfg.missing_mandatory_validation) {
    if (!citizenName || !email || !certificateType || !purpose) {
      res.status(400).json({
        error: 'MISSING_REQUIRED_FIELDS',
        message: 'Citizen name, email, certificate type, and purpose are mandatory.',
      });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      res.status(400).json({
        error: 'INVALID_EMAIL',
        message: 'Please provide a valid email address.',
      });
      return;
    }
  }

  if (cfg.failed_submission_500 && !(dryRun && (!citizenName || !certificateType || !purpose))) {
    res.status(500).json({
      error: 'DB_COMMIT_ABORTED_SIMULATED',
      message: 'Unexpected server error while storing the certificate application.',
    });
    return;
  }

  if (dryRun) {
    res.status(201).json({ ok: true, dry_run: true, tracking_id: 'APP-DRY-RUN' });
    return;
  }

  const now = new Date().toISOString();
  let trackingId = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `APP-2026-${Math.floor(1050 + Math.random() * 8900)}`;
    const exists = db
      .prepare('SELECT 1 FROM demo_applications WHERE tracking_id = ?')
      .get(candidate);
    if (!exists) {
      trackingId = candidate;
      break;
    }
  }
  if (!trackingId) {
    trackingId = `APP-2026-${Date.now().toString().slice(-6)}`;
  }

  db.prepare(`
    INSERT INTO demo_applications (tracking_id, citizen_name, email, certificate_type, purpose, status, fee_amount, payment_status, created_at)
    VALUES (?, ?, ?, ?, ?, 'Submitted', 25, 'Pending', ?)
  `).run(
    trackingId,
    citizenName || '(blank name accepted)',
    email || '(blank email)',
    certificateType || '(unspecified)',
    purpose || '(unspecified)',
    now
  );

  res.status(201).json({
    ok: true,
    tracking_id: trackingId,
    fee_amount: 25,
    status: 'Submitted',
  });
});

app.get('/api/demo-portal/applications', (_req, res) => {
  const rows = db.prepare('SELECT * FROM demo_applications ORDER BY id DESC LIMIT 50').all();
  res.json(rows);
});

app.get('/api/demo-portal/applications/:trackingId', (req, res) => {
  const trackingId = String(req.params.trackingId).trim().toUpperCase();
  if (!trackingId) {
    res.status(400).json({ error: 'Please enter an application tracking ID.' });
    return;
  }
  const row = db
    .prepare('SELECT * FROM demo_applications WHERE UPPER(tracking_id) = ?')
    .get(trackingId);
  if (!row) {
    res.status(404).json({ error: 'Application ID not found.' });
    return;
  }
  res.json(row);
});

app.post('/api/demo-portal/payments/charge', (req, res) => {
  const cfg = getDemoConfig();
  const body = req.body ?? {};
  const trackingId = String(body.tracking_id ?? '').trim().toUpperCase();
  const rawAmount = body.amount === undefined || body.amount === '' ? 25 : Number(body.amount);
  const method = String(body.method ?? 'Sandbox Card').trim() || 'Sandbox Card';
  const dryRun = Boolean(body.dry_run);

  if (!trackingId) {
    res.status(400).json({ error: 'Tracking ID is required for sandbox payment.' });
    return;
  }
  if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 100000) {
    res.status(400).json({ error: 'Please enter a valid payment amount greater than $0.' });
    return;
  }
  const safeAmount = Math.round(rawAmount * 100) / 100;

  if (cfg.simulated_payment_failure) {
    res.status(502).json({
      error: 'TRANSACTION_TIMEOUT',
      message: 'Simulated sandbox payment gateway failure (HTTP 502). No charge was made.',
    });
    return;
  }

  if (dryRun) {
    res.json({ ok: true, dry_run: true, receipt_id: 'RCP-DRY-RUN', amount: safeAmount, status: 'Completed' });
    return;
  }

  const now = new Date().toISOString();
  let receiptId = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `RCP-${Math.floor(90000 + Math.random() * 9000)}`;
    const exists = db
      .prepare('SELECT 1 FROM demo_payments WHERE receipt_id = ?')
      .get(candidate);
    if (!exists) {
      receiptId = candidate;
      break;
    }
  }
  if (!receiptId) {
    receiptId = `RCP-${Date.now().toString().slice(-6)}`;
  }

  db.prepare(`
    INSERT INTO demo_payments (receipt_id, tracking_id, amount, method, status, created_at)
    VALUES (?, ?, ?, ?, 'Completed', ?)
  `).run(receiptId, trackingId, safeAmount, method, now);

  db.prepare(`
    UPDATE demo_applications SET payment_status = 'Paid', status = 'Under Review' WHERE UPPER(tracking_id) = ?
  `).run(trackingId);

  res.json({ ok: true, receipt_id: receiptId, tracking_id: trackingId, amount: safeAmount, status: 'Completed' });
});

app.get('/api/demo-portal/payments', (_req, res) => {
  const rows = db.prepare('SELECT * FROM demo_payments ORDER BY id DESC LIMIT 30').all();
  res.json(rows);
});

app.get('/api/demo-portal/contact-info', async (_req, res) => {
  const cfg = getDemoConfig();
  if (cfg.slow_contact_page) {
    // Real backend delay so the performance monitor accurately detects >2000ms SLA violations.
    await new Promise((resolve) => setTimeout(resolve, 2550));
  }
  res.json({
    office: 'CivicServices Public Helpdesk',
    email: 'helpdesk@civicservices-demo.local',
    phone: '+1 (800) 555-0194',
    hours: 'Monday – Friday, 08:30 – 17:30',
    address: '420 Municipal Plaza, Suite 100',
    slow_mode_active: cfg.slow_contact_page,
  });
});

app.post('/api/demo-portal/contact', (req, res) => {
  const body = req.body ?? {};
  const fullName = String(body.full_name ?? '').trim();
  const email = String(body.email ?? '').trim();
  const topic = String(body.topic ?? '').trim() || 'General Inquiry';
  const message = String(body.message ?? '').trim();
  if (!fullName || !email || !message) {
    res.status(400).json({ error: 'Name, email, and message are required.' });
    return;
  }
  if (!EMAIL_REGEX.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  db.prepare(`
    INSERT INTO demo_contacts (full_name, email, topic, message, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(fullName, email, topic, message, new Date().toISOString());
  res.status(201).json({ ok: true, message: 'Inquiry recorded in sandbox helpdesk queue.' });
});

// ============================================================
// GOVTEST AI MONITORING & ADMIN API (/api/*)
// ============================================================

app.get('/api/dashboard', (_req, res) => {
  try {
    const totals = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0) AS warning,
      COALESCE(AVG(response_ms), 0) AS avg_ms
    FROM test_results
  `).get() as { total: number; passed: number; failed: number; warning: number; avg_ms: number };

  const openDefects = (
    db.prepare(`SELECT COUNT(*) AS c FROM defects WHERE status IN ('Open', 'Investigating')`).get() as { c: number }
  ).c;
  const criticalDefects = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM defects WHERE severity = 'Critical' AND status IN ('Open', 'Investigating')`)
      .get() as { c: number }
  ).c;
  const highDefects = (
    db
      .prepare(`SELECT COUNT(*) AS c FROM defects WHERE severity = 'High' AND status IN ('Open', 'Investigating')`)
      .get() as { c: number }
  ).c;
  const resolvedDefects = (
    db.prepare(`SELECT COUNT(*) AS c FROM defects WHERE status IN ('Resolved', 'Retest Passed')`).get() as { c: number }
  ).c;

  const portalStats = db.prepare(`
    SELECT COUNT(*) AS cnt, COALESCE(AVG(availability_pct), 100) AS avg_avail
    FROM portals WHERE is_active = 1
  `).get() as { cnt: number; avg_avail: number };

  const unackAlerts = (
    db.prepare(`SELECT COUNT(*) AS c FROM alerts WHERE status = 'sent'`).get() as { c: number }
  ).c;

  const runsRows = db.prepare(`
    SELECT id, passed_checks, failed_checks, warning_checks, avg_load_ms, started_at
    FROM test_runs
    WHERE status = 'completed'
    ORDER BY id DESC LIMIT 12
  `).all() as Array<{
    id: number;
    passed_checks: number;
    failed_checks: number;
    warning_checks: number;
    avg_load_ms: number;
    started_at: string;
  }>;

  const runsHistory = runsRows.reverse().map((r) => ({
    run_id: r.id,
    label: `Run #${r.id}`,
    passed: r.passed_checks,
    failed: r.failed_checks,
    warning: r.warning_checks,
    avg_load_ms: r.avg_load_ms,
    started_at: r.started_at,
  }));

  const sevOrder: SeverityLevel[] = ['Critical', 'High', 'Medium', 'Low'];
  const sevCounts = db.prepare(`
    SELECT severity, COUNT(*) AS c
    FROM defects
    WHERE status IN ('Open', 'Investigating')
    GROUP BY severity
  `).all() as Array<{ severity: string; c: number }>;
  const sevMap = new Map(sevCounts.map((s) => [s.severity, s.c]));
  const severityBreakdown = sevOrder.map((severity) => ({
    severity,
    count: sevMap.get(severity) ?? 0,
  }));

  const modRows = db.prepare(`
    SELECT
      module,
      COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN status != 'passed' THEN 1 ELSE 0 END), 0) AS failed
    FROM test_results
    GROUP BY module
    ORDER BY module ASC
  `).all() as Array<{ module: TestModule; passed: number; failed: number }>;

  const recentAlerts = db.prepare(`
    SELECT a.*, p.name AS portal_name
    FROM alerts a
    LEFT JOIN portals p ON p.id = a.portal_id
    ORDER BY a.id DESC LIMIT 6
  `).all() as unknown as AlertItem[];

  const recentDefectsRaw = db.prepare(`
    SELECT d.*, p.name AS portal_name
    FROM defects d
    LEFT JOIN portals p ON p.id = d.portal_id
    ORDER BY
      CASE d.severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
      d.last_seen_at DESC
    LIMIT 6
  `).all() as Array<Record<string, unknown>>;

  res.json({
    total_tests_executed: totals.total,
    passed_tests: totals.passed,
    failed_tests: totals.failed,
    warning_tests: totals.warning,
    success_rate_pct:
      totals.total > 0 ? Math.round((totals.passed / totals.total) * 1000) / 10 : 100,
    open_defects: openDefects,
    critical_defects: criticalDefects,
    high_defects: highDefects,
    resolved_defects: resolvedDefects,
    avg_availability_pct: Math.round(portalStats.avg_avail * 10) / 10,
    avg_load_ms: Math.round(totals.avg_ms),
    monitored_portals: portalStats.cnt,
    unacknowledged_alerts: unackAlerts,
    runs_history: runsHistory,
    severity_breakdown: severityBreakdown,
    module_breakdown: modRows,
    recent_alerts: recentAlerts,
      recent_defects: recentDefectsRaw.map(formatDefectRow),
    });
  } catch (err) {
    console.error('[api] /api/dashboard error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to query dashboard metrics from SQLite.',
    });
  }
});

// Portals CRUD
app.get('/api/portals', (_req, res) => {
  const rows = db.prepare('SELECT * FROM portals ORDER BY id ASC').all();
  res.json(rows);
});

const CreatePortalSchema = z.object({
  name: z.string().trim().min(2).max(120),
  department: z.string().trim().min(2).max(120).default('Digital Services'),
  base_url: z.string().trim().min(8).max(400),
  environment: z.string().trim().min(2).max(40).default('Authorized Staging'),
  check_interval_min: z.coerce.number().int().min(1).max(1440).default(30),
});

app.post('/api/portals', async (req, res) => {
  const parsed = CreatePortalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid portal name, department, and URL.' });
    return;
  }

  const urlCheck = await validateSafeExternalUrl(parsed.data.base_url);
  if (!urlCheck.ok || !urlCheck.normalized) {
    res.status(400).json({ error: urlCheck.error || 'URL is not allowed for automated monitoring.' });
    return;
  }

  const now = new Date().toISOString();
  const info = db.prepare(`
    INSERT INTO portals (name, department, base_url, portal_type, environment, check_interval_min, is_active, availability_pct, avg_load_ms, created_at)
    VALUES (?, ?, ?, 'external', ?, ?, 1, 100, 0, ?)
  `).run(
    parsed.data.name,
    parsed.data.department,
    urlCheck.normalized,
    parsed.data.environment,
    parsed.data.check_interval_min,
    now
  );

  const portalId = Number(info.lastInsertRowid);
  const nextRun = new Date(Date.now() + parsed.data.check_interval_min * 60_000).toISOString();
  db.prepare(`
    INSERT INTO schedules (portal_id, name, interval_minutes, enabled, viewport, check_links, check_forms, check_submissions, check_payments, check_performance, check_compatibility, next_run_at)
    VALUES (?, ?, ?, 1, 'desktop', 1, 0, 0, 0, 1, 0, ?)
  `).run(portalId, `${parsed.data.name} Monitor`, parsed.data.check_interval_min, nextRun);

  const created = db.prepare('SELECT * FROM portals WHERE id = ?').get(portalId);
  res.status(201).json(created);
});

app.delete('/api/portals/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid portal ID.' });
    return;
  }
  const portal = db.prepare('SELECT * FROM portals WHERE id = ?').get(id) as Portal | undefined;
  if (!portal) {
    res.status(404).json({ error: 'Portal not found.' });
    return;
  }
  if (portal.portal_type === 'demo') {
    res.status(400).json({ error: 'The built-in Demo Government Portal cannot be deleted.' });
    return;
  }
  db.prepare('DELETE FROM portals WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Schedules
app.get('/api/schedules', (_req, res) => {
  const rows = db.prepare(`
    SELECT s.*, p.name AS portal_name
    FROM schedules s
    JOIN portals p ON p.id = s.portal_id
    ORDER BY s.id ASC
  `).all();
  res.json(rows);
});

const UpdateScheduleSchema = z.object({
  interval_minutes: z.coerce.number().int().min(1).max(1440).optional(),
  enabled: z.boolean().optional(),
  viewport: z.enum(['desktop', 'mobile', 'both']).optional(),
  check_links: z.boolean().optional(),
  check_forms: z.boolean().optional(),
  check_submissions: z.boolean().optional(),
  check_payments: z.boolean().optional(),
  check_performance: z.boolean().optional(),
  check_compatibility: z.boolean().optional(),
});

app.patch('/api/schedules/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid schedule ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Schedule not found.' });
    return;
  }
  const parsed = UpdateScheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule parameters.' });
    return;
  }
  const d = parsed.data;
  const interval = d.interval_minutes ?? Number(existing.interval_minutes);
  const enabled = d.enabled !== undefined ? (d.enabled ? 1 : 0) : Number(existing.enabled);
  const nextRunAt = enabled ? new Date(Date.now() + interval * 60_000).toISOString() : null;

  db.prepare(`
    UPDATE schedules
    SET interval_minutes = ?, enabled = ?, viewport = ?,
        check_links = ?, check_forms = ?, check_submissions = ?,
        check_payments = ?, check_performance = ?, check_compatibility = ?, next_run_at = ?
    WHERE id = ?
  `).run(
    interval,
    enabled,
    d.viewport ?? String(existing.viewport),
    d.check_links !== undefined ? (d.check_links ? 1 : 0) : Number(existing.check_links),
    d.check_forms !== undefined ? (d.check_forms ? 1 : 0) : Number(existing.check_forms),
    d.check_submissions !== undefined ? (d.check_submissions ? 1 : 0) : Number(existing.check_submissions),
    d.check_payments !== undefined ? (d.check_payments ? 1 : 0) : Number(existing.check_payments),
    d.check_performance !== undefined ? (d.check_performance ? 1 : 0) : Number(existing.check_performance),
    d.check_compatibility !== undefined ? (d.check_compatibility ? 1 : 0) : Number(existing.check_compatibility),
    nextRunAt,
    id
  );
  res.json(db.prepare('SELECT s.*, p.name AS portal_name FROM schedules s JOIN portals p ON p.id = s.portal_id WHERE s.id = ?').get(id));
});

// Test Runs
app.get('/api/runs', (_req, res) => {
  const rows = db.prepare(`
    SELECT r.*, p.name AS portal_name
    FROM test_runs r
    LEFT JOIN portals p ON p.id = r.portal_id
    ORDER BY r.id DESC LIMIT 30
  `).all();
  res.json(rows);
});

app.get('/api/runs/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid test run ID.' });
    return;
  }
  const run = db.prepare(`
    SELECT r.*, p.name AS portal_name
    FROM test_runs r
    LEFT JOIN portals p ON p.id = r.portal_id
    WHERE r.id = ?
  `).get(id);
  if (!run) {
    res.status(404).json({ error: 'Test run not found.' });
    return;
  }
  const results = db.prepare('SELECT * FROM test_results WHERE run_id = ? ORDER BY id ASC').all(id);
  res.json({ run, results });
});

const ExecuteRunSchema = z.object({
  portal_id: z.coerce.number().int().positive(),
  viewport: z.enum(['desktop', 'mobile', 'both']).default('both'),
  trigger_type: z.enum(['manual', 'retest']).default('manual'),
  modules: z
    .array(
      z.enum([
        'availability',
        'links',
        'forms',
        'submission',
        'payment',
        'performance',
        'compatibility',
      ])
    )
    .optional(),
});

app.post('/api/runs/execute', async (req, res) => {
  const parsed = ExecuteRunSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid test run options.' });
    return;
  }
  try {
    const outcome = await executeTestRun({
      portalId: parsed.data.portal_id,
      triggerType: parsed.data.trigger_type,
      viewport: parsed.data.viewport as ViewportMode,
      modules: parsed.data.modules,
      serverPort: PORT,
    });
    res.status(201).json(outcome);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Test run failed.';
    res.status(msg === 'Portal not found.' ? 404 : 400).json({ error: msg });
  }
});

// Defects
app.get('/api/defects', (req, res) => {
  const status = req.query.status ? String(req.query.status) : '';
  const severity = req.query.severity ? String(req.query.severity) : '';
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (status && status !== 'all') {
    conditions.push('d.status = ?');
    params.push(status);
  }
  if (severity && severity !== 'all') {
    conditions.push('d.severity = ?');
    params.push(severity);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT d.*, p.name AS portal_name
      FROM defects d
      LEFT JOIN portals p ON p.id = d.portal_id
      ${where}
      ORDER BY
        CASE d.severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
        d.last_seen_at DESC
    `)
    .all(...params) as Array<Record<string, unknown>>;

  res.json(rows.map(formatDefectRow));
});

app.get('/api/defects/:id', (req, res) => {
  const row = db
    .prepare(`
      SELECT d.*, p.name AS portal_name
      FROM defects d
      LEFT JOIN portals p ON p.id = d.portal_id
      WHERE d.id = ?
    `)
    .get(String(req.params.id)) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Defect not found.' });
    return;
  }
  res.json(formatDefectRow(row));
});

app.get('/api/defects/:id/screenshot', (req, res) => {
  const row = db
    .prepare('SELECT screenshot_svg FROM defects WHERE id = ?')
    .get(String(req.params.id)) as { screenshot_svg: string } | undefined;
  if (!row) {
    res.status(404).send('Screenshot not found.');
    return;
  }
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline';");
  res.send(row.screenshot_svg);
});

const PatchDefectSchema = z.object({
  status: z.enum(['Open', 'Investigating', 'Resolved', 'Retest Passed']),
});

app.patch('/api/defects/:id', (req, res) => {
  const parsed = PatchDefectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }
  const id = String(req.params.id);
  const existing = db.prepare('SELECT id FROM defects WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Defect not found.' });
    return;
  }
  db.prepare('UPDATE defects SET status = ? WHERE id = ?').run(parsed.data.status, id);
  const updated = db
    .prepare('SELECT d.*, p.name AS portal_name FROM defects d LEFT JOIN portals p ON p.id = d.portal_id WHERE d.id = ?')
    .get(id) as Record<string, unknown>;
  res.json(formatDefectRow(updated));
});

app.post('/api/defects/:id/retest', async (req, res) => {
  const row = db.prepare('SELECT id, portal_id, module FROM defects WHERE id = ?').get(String(req.params.id)) as
    | { id: string; portal_id: number; module: TestModule }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Defect not found.' });
    return;
  }
  try {
    const outcome = await executeTestRun({
      portalId: row.portal_id,
      triggerType: 'retest',
      viewport: 'both',
      modules: [row.module],
      serverPort: PORT,
    });
    const updated = db
      .prepare('SELECT d.*, p.name AS portal_name FROM defects d LEFT JOIN portals p ON p.id = d.portal_id WHERE d.id = ?')
      .get(row.id) as Record<string, unknown>;
    res.json({ run: outcome, defect: formatDefectRow(updated) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Retest failed.' });
  }
});

// AI Defect Analysis (Server-side Gemini API)
app.post('/api/defects/:id/analyze', async (req, res) => {
  const row = db
    .prepare('SELECT d.*, p.name AS portal_name FROM defects d LEFT JOIN portals p ON p.id = d.portal_id WHERE d.id = ?')
    .get(String(req.params.id)) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Defect not found.' });
    return;
  }
  try {
    const defect = formatDefectRow(row);
    const analysis = await analyzeSingleDefect(defect);
    const analyzedAt = new Date().toISOString();
    db.prepare(`
      UPDATE defects
      SET ai_summary = ?, ai_category = ?, ai_root_cause = ?, ai_fix_steps = ?, ai_analyzed_at = ?
      WHERE id = ?
    `).run(
      analysis.ai_summary,
      analysis.ai_category,
      analysis.ai_root_cause,
      analysis.ai_fix_steps,
      analyzedAt,
      defect.id
    );
    const refreshed = db
      .prepare('SELECT d.*, p.name AS portal_name FROM defects d LEFT JOIN portals p ON p.id = d.portal_id WHERE d.id = ?')
      .get(defect.id) as Record<string, unknown>;
    res.json(formatDefectRow(refreshed));
  } catch (err) {
    console.error('[ai] Defect analysis error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gemini AI analysis failed. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
  }
});

app.get('/api/ai/batch-latest', (_req, res) => {
  const row = db
    .prepare('SELECT report_json FROM batch_ai_reports ORDER BY id DESC LIMIT 1')
    .get() as { report_json: string } | undefined;
  if (!row) {
    res.json(null);
    return;
  }
  try {
    res.json(JSON.parse(row.report_json));
  } catch {
    res.json(null);
  }
});

app.post('/api/ai/analyze-batch', async (_req, res) => {
  const rows = db
    .prepare(`
      SELECT d.*, p.name AS portal_name
      FROM defects d
      LEFT JOIN portals p ON p.id = d.portal_id
      WHERE d.status IN ('Open', 'Investigating')
      ORDER BY d.last_seen_at DESC LIMIT 20
    `)
    .all() as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    res.status(400).json({ error: 'No open defects available for AI clustering.' });
    return;
  }

  try {
    const report = await analyzeDefectBatch(rows.map(formatDefectRow));
    db.prepare('INSERT INTO batch_ai_reports (report_json, created_at) VALUES (?, ?)').run(
      JSON.stringify(report),
      report.analyzed_at
    );
    res.json(report);
  } catch (err) {
    console.error('[ai] Batch analysis error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gemini batch analysis failed. Verify GEMINI_API_KEY in Settings > Secrets.',
    });
  }
});

// Alerts
app.get('/api/alerts', (_req, res) => {
  const rows = db.prepare(`
    SELECT a.*, p.name AS portal_name
    FROM alerts a
    LEFT JOIN portals p ON p.id = a.portal_id
    ORDER BY a.id DESC LIMIT 50
  `).all();
  res.json(rows);
});

app.patch('/api/alerts/:id/acknowledge', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid alert ID.' });
    return;
  }
  const info = db.prepare(`UPDATE alerts SET status = 'acknowledged' WHERE id = ?`).run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/alerts/acknowledge-all', (_req, res) => {
  db.prepare(`UPDATE alerts SET status = 'acknowledged' WHERE status = 'sent'`).run();
  res.json({ ok: true });
});

// Reports Export
app.get('/api/reports/excel', async (_req, res) => {
  try {
    await sendExcelReport(res);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Excel generation failed.' });
  }
});

app.get('/api/reports/pdf', (_req, res) => {
  try {
    sendPdfReport(res);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'PDF generation failed.' });
  }
});

// Serve shield icon for direct /favicon.ico requests (prevents browser 404 logs)
app.get('/favicon.ico', (_req, res) => {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#1D4ED8"/><path d="M16 6l8 3.5v6.2c0 5-3.4 9.5-8 10.8-4.6-1.3-8-5.8-8-10.8V9.5L16 6z" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 16.2l2.4 2.4 4.8-5" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  );
});

// Return clean JSON 404 for unmatched /api/* endpoints instead of HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Ensure API routes always return clean JSON error payloads
app.use('/api', (err: Error & { status?: number; statusCode?: number; type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[api] Unhandled error:', err);
  if (res.headersSent) return;
  const status = err.type === 'entity.parse.failed' || err.status === 400 || err.statusCode === 400 ? 400 : 500;
  res.status(status).json({
    error: status === 400 ? 'Invalid JSON request payload.' : err.message || 'Internal server error.',
  });
});

// ============================================================
// BOOTSTRAP VITE / STATIC FRONTEND & INITIAL REAL BASELINE RUN
// ============================================================

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndex = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`GovTest AI server listening on http://localhost:${PORT}`);
    startScheduler(PORT);

    // Run one real initial baseline automated test suite on first launch so SQLite starts populated with genuine findings
    const runCount = (db.prepare('SELECT COUNT(*) AS c FROM test_runs').get() as { c: number }).c;
    if (runCount === 0) {
      const demoPortal = db.prepare(`SELECT id FROM portals WHERE portal_type = 'demo' LIMIT 1`).get() as
        | { id: number }
        | undefined;
      if (demoPortal) {
        try {
          await executeTestRun({
            portalId: demoPortal.id,
            triggerType: 'scheduled',
            viewport: 'both',
            serverPort: PORT,
          });
          console.log('Initial baseline automated test suite completed against CivicServices Demo Portal.');
        } catch (err) {
          console.error('Baseline run error:', err);
        }
      }
    }
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start GovTest AI server:', err);
  process.exit(1);
});
