import { db } from './db.ts';
import { executeTestRun } from './engine.ts';
import type { Schedule, TestModule, ViewportMode } from '../src/shared/types.ts';

let timer: NodeJS.Timeout | null = null;
let isTickRunning = false;

export function startScheduler(serverPort: number): void {
  if (timer) return;

  timer = setInterval(async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      const nowIso = new Date().toISOString();
      const dueSchedules = db
        .prepare('SELECT * FROM schedules WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?')
        .all(nowIso) as unknown as Schedule[];

      for (const s of dueSchedules) {
        const modules: TestModule[] = ['availability'];
        if (s.check_links) modules.push('links');
        if (s.check_forms) modules.push('forms');
        if (s.check_submissions) modules.push('submission');
        if (s.check_payments) modules.push('payment');
        if (s.check_performance) modules.push('performance');
        if (s.check_compatibility) modules.push('compatibility');

        const nextRunAt = new Date(Date.now() + Math.max(1, s.interval_minutes) * 60_000).toISOString();
        db.prepare('UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?').run(
          nowIso,
          nextRunAt,
          s.id
        );

        try {
          await executeTestRun({
            portalId: s.portal_id,
            triggerType: 'scheduled',
            viewport: (s.viewport || 'both') as ViewportMode,
            modules,
            serverPort,
          });
        } catch (err) {
          console.error(`[scheduler] Run failed for schedule ${s.id}:`, err);
        }
      }
    } finally {
      isTickRunning = false;
    }
  }, 30_000);
}
