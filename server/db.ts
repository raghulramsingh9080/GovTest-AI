import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { DemoDefectConfig } from '../src/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'govtest.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');
try {
  db.exec('PRAGMA wal_checkpoint(PASSIVE);');
} catch {
  // Safe to ignore if database is freshly created
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS portals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'Digital Services',
      base_url TEXT NOT NULL,
      portal_type TEXT NOT NULL CHECK (portal_type IN ('demo', 'external')),
      environment TEXT NOT NULL DEFAULT 'Sandbox',
      check_interval_min INTEGER NOT NULL DEFAULT 15,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_checked_at TEXT,
      last_status_code INTEGER,
      availability_pct REAL NOT NULL DEFAULT 100,
      avg_load_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portal_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      interval_minutes INTEGER NOT NULL DEFAULT 15,
      enabled INTEGER NOT NULL DEFAULT 1,
      viewport TEXT NOT NULL DEFAULT 'both',
      check_links INTEGER NOT NULL DEFAULT 1,
      check_forms INTEGER NOT NULL DEFAULT 1,
      check_submissions INTEGER NOT NULL DEFAULT 1,
      check_payments INTEGER NOT NULL DEFAULT 1,
      check_performance INTEGER NOT NULL DEFAULT 1,
      check_compatibility INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      next_run_at TEXT,
      FOREIGN KEY (portal_id) REFERENCES portals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      portal_id INTEGER NOT NULL,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('manual', 'scheduled', 'retest')),
      viewport TEXT NOT NULL DEFAULT 'both',
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
      total_checks INTEGER NOT NULL DEFAULT 0,
      passed_checks INTEGER NOT NULL DEFAULT 0,
      failed_checks INTEGER NOT NULL DEFAULT 0,
      warning_checks INTEGER NOT NULL DEFAULT 0,
      avg_load_ms INTEGER NOT NULL DEFAULT 0,
      summary TEXT,
      FOREIGN KEY (portal_id) REFERENCES portals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      portal_id INTEGER NOT NULL,
      module TEXT NOT NULL,
      test_name TEXT NOT NULL,
      target_url TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('passed', 'failed', 'warning')),
      http_status INTEGER,
      response_ms INTEGER NOT NULL DEFAULT 0,
      viewport TEXT NOT NULL DEFAULT 'desktop',
      expected_result TEXT NOT NULL,
      actual_result TEXT NOT NULL,
      defect_id TEXT,
      executed_at TEXT NOT NULL,
      FOREIGN KEY (run_id) REFERENCES test_runs(id) ON DELETE CASCADE,
      FOREIGN KEY (portal_id) REFERENCES portals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS defects (
      id TEXT PRIMARY KEY,
      fingerprint TEXT UNIQUE NOT NULL,
      portal_id INTEGER NOT NULL,
      run_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      module TEXT NOT NULL,
      affected_url TEXT NOT NULL,
      expected_result TEXT NOT NULL,
      actual_result TEXT NOT NULL,
      severity TEXT NOT NULL CHECK (severity IN ('Critical', 'High', 'Medium', 'Low')),
      status TEXT NOT NULL CHECK (status IN ('Open', 'Investigating', 'Resolved', 'Retest Passed')),
      screenshot_svg TEXT NOT NULL,
      technical_log TEXT NOT NULL,
      possible_cause TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      ai_summary TEXT,
      ai_category TEXT,
      ai_root_cause TEXT,
      ai_fix_steps TEXT,
      ai_analyzed_at TEXT,
      occurrence_count INTEGER NOT NULL DEFAULT 1,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      FOREIGN KEY (portal_id) REFERENCES portals(id) ON DELETE CASCADE,
      FOREIGN KEY (run_id) REFERENCES test_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      defect_id TEXT,
      portal_id INTEGER NOT NULL,
      severity TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('email', 'dashboard')),
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('sent', 'acknowledged')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (portal_id) REFERENCES portals(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS demo_portal_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      broken_nav_link INTEGER NOT NULL DEFAULT 1,
      invalid_email_accepted INTEGER NOT NULL DEFAULT 1,
      missing_mandatory_validation INTEGER NOT NULL DEFAULT 1,
      failed_submission_500 INTEGER NOT NULL DEFAULT 1,
      simulated_payment_failure INTEGER NOT NULL DEFAULT 1,
      slow_contact_page INTEGER NOT NULL DEFAULT 1,
      mobile_overflow_defect INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_citizens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      national_id TEXT NOT NULL,
      address TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_id TEXT UNIQUE NOT NULL,
      citizen_name TEXT NOT NULL,
      email TEXT NOT NULL,
      certificate_type TEXT NOT NULL,
      purpose TEXT NOT NULL,
      status TEXT NOT NULL,
      fee_amount REAL NOT NULL DEFAULT 25,
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id TEXT UNIQUE NOT NULL,
      tracking_id TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS batch_ai_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const now = new Date().toISOString();

  // Ensure default demo portal config exists
  const existingConfig = db.prepare('SELECT id FROM demo_portal_config WHERE id = 1').get();
  if (!existingConfig) {
    db.prepare(`
      INSERT INTO demo_portal_config (
        id, broken_nav_link, invalid_email_accepted, missing_mandatory_validation,
        failed_submission_500, simulated_payment_failure, slow_contact_page, mobile_overflow_defect, updated_at
      ) VALUES (1, 1, 1, 1, 1, 1, 1, 1, ?)
    `).run(now);
  }

  // Ensure demo government portal record exists
  const portalCount = db.prepare('SELECT COUNT(*) AS count FROM portals').get() as { count: number };
  if (portalCount.count === 0) {
    const insertPortal = db.prepare(`
      INSERT INTO portals (name, department, base_url, portal_type, environment, check_interval_min, is_active, last_checked_at, last_status_code, availability_pct, avg_load_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, NULL, 200, 100, 0, ?)
    `);
    const p1 = insertPortal.run(
      'CivicServices Demo Portal',
      'Citizen Digital Services Dept.',
      'internal://demo-portal',
      'demo',
      'Sandbox Demo',
      15,
      now
    );

    const nextRun = new Date(Date.now() + 15 * 60_000).toISOString();
    db.prepare(`
      INSERT INTO schedules (portal_id, name, interval_minutes, enabled, viewport, check_links, check_forms, check_submissions, check_payments, check_performance, check_compatibility, last_run_at, next_run_at)
      VALUES (?, ?, 15, 1, 'both', 1, 1, 1, 1, 1, 1, NULL, ?)
    `).run(Number(p1.lastInsertRowid), 'Continuous Citizen Service Suite', nextRun);
  }

  // Seed realistic sample citizen applications for the Demo Portal status checker
  const appCount = db.prepare('SELECT COUNT(*) AS count FROM demo_applications').get() as { count: number };
  if (appCount.count === 0) {
    const insertApp = db.prepare(`
      INSERT INTO demo_applications (tracking_id, citizen_name, email, certificate_type, purpose, status, fee_amount, payment_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertApp.run(
      'APP-2026-1041',
      'Priya Nair',
      'priya.nair@example.org',
      'Birth Certificate',
      'Passport renewal verification',
      'Under Review',
      25,
      'Paid',
      new Date(Date.now() - 86400000 * 3).toISOString()
    );
    insertApp.run(
      'APP-2026-1042',
      'Daniel Morales',
      'd.morales@example.org',
      'Residency Certificate',
      'School district enrollment',
      'Approved',
      15,
      'Paid',
      new Date(Date.now() - 86400000 * 2).toISOString()
    );
    insertApp.run(
      'APP-2026-1043',
      'Hannah Okafor',
      'hannah.o@example.org',
      'Income Certificate',
      'Municipal housing subsidy',
      'Payment Pending',
      25,
      'Pending',
      new Date(Date.now() - 86400000).toISOString()
    );

    db.prepare(`
      INSERT INTO demo_payments (receipt_id, tracking_id, amount, method, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      'RCP-88401',
      'APP-2026-1041',
      25,
      'Sandbox Card',
      'Completed',
      new Date(Date.now() - 86400000 * 3).toISOString()
    );
  }
}

export function getDemoConfig(): DemoDefectConfig {
  const row = db.prepare('SELECT * FROM demo_portal_config WHERE id = 1').get() as Record<string, unknown>;
  return {
    broken_nav_link: Boolean(row.broken_nav_link),
    invalid_email_accepted: Boolean(row.invalid_email_accepted),
    missing_mandatory_validation: Boolean(row.missing_mandatory_validation),
    failed_submission_500: Boolean(row.failed_submission_500),
    simulated_payment_failure: Boolean(row.simulated_payment_failure),
    slow_contact_page: Boolean(row.slow_contact_page),
    mobile_overflow_defect: Boolean(row.mobile_overflow_defect),
    updated_at: String(row.updated_at),
  };
}

export function nextDefectId(): string {
  const rows = db.prepare('SELECT id FROM defects').all() as Array<{ id: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const match = /^DEF-(\d+)$/.exec(r.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `DEF-${String(maxNum + 1).padStart(3, '0')}`;
}
