import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Response } from 'express';
import { db } from './db.ts';
import { sanitizeCsvCell } from './security.ts';

export async function sendExcelReport(res: Response): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GovTest AI';
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet('Executive Summary');
  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 28 },
  ];

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0) AS warning,
      COALESCE(AVG(response_ms), 0) AS avg_ms
    FROM test_results
  `).get() as { total: number; passed: number; failed: number; warning: number; avg_ms: number };

  const openDefects = db
    .prepare(`SELECT COUNT(*) AS c FROM defects WHERE status IN ('Open', 'Investigating')`)
    .get() as { c: number };
  const criticalDefects = db
    .prepare(`SELECT COUNT(*) AS c FROM defects WHERE severity = 'Critical' AND status IN ('Open', 'Investigating')`)
    .get() as { c: number };

  const passRate = totals.total > 0 ? ((totals.passed / totals.total) * 100).toFixed(1) + '%' : '0.0%';
  summarySheet.addRows([
    { metric: 'Report Generated', value: new Date().toISOString() },
    { metric: 'Total Tests Executed', value: totals.total ?? 0 },
    { metric: 'Passed Tests', value: totals.passed ?? 0 },
    { metric: 'Failed Tests', value: totals.failed ?? 0 },
    { metric: 'Warning Checks', value: totals.warning ?? 0 },
    { metric: 'Test Success Percentage', value: passRate },
    { metric: 'Open Defects', value: openDefects.c ?? 0 },
    { metric: 'Critical Open Defects', value: criticalDefects.c ?? 0 },
    { metric: 'Average Response Latency (ms)', value: Math.round(totals.avg_ms ?? 0) },
  ]);
  summarySheet.getRow(1).font = { bold: true };

  const defectsSheet = workbook.addWorksheet('Defects');
  defectsSheet.columns = [
    { header: 'Defect ID', key: 'id', width: 14 },
    { header: 'Portal', key: 'portal_name', width: 26 },
    { header: 'Title', key: 'title', width: 42 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Module', key: 'module', width: 16 },
    { header: 'Affected URL', key: 'affected_url', width: 32 },
    { header: 'Expected Result', key: 'expected_result', width: 36 },
    { header: 'Actual Result', key: 'actual_result', width: 36 },
    { header: 'Possible Cause', key: 'possible_cause', width: 36 },
    { header: 'Recommended Action', key: 'recommended_action', width: 38 },
    { header: 'AI Summary', key: 'ai_summary', width: 40 },
    { header: 'Last Seen', key: 'last_seen_at', width: 24 },
  ];

  const defects = db.prepare(`
    SELECT d.*, p.name AS portal_name
    FROM defects d
    LEFT JOIN portals p ON p.id = d.portal_id
    ORDER BY d.last_seen_at DESC
  `).all() as Array<Record<string, unknown>>;

  for (const row of defects) {
    defectsSheet.addRow({
      id: sanitizeCsvCell(row.id),
      portal_name: sanitizeCsvCell(row.portal_name),
      title: sanitizeCsvCell(row.title),
      severity: sanitizeCsvCell(row.severity),
      status: sanitizeCsvCell(row.status),
      module: sanitizeCsvCell(row.module),
      affected_url: sanitizeCsvCell(row.affected_url),
      expected_result: sanitizeCsvCell(row.expected_result),
      actual_result: sanitizeCsvCell(row.actual_result),
      possible_cause: sanitizeCsvCell(row.possible_cause),
      recommended_action: sanitizeCsvCell(row.recommended_action),
      ai_summary: sanitizeCsvCell(row.ai_summary || 'Not yet analyzed'),
      last_seen_at: sanitizeCsvCell(row.last_seen_at),
    });
  }
  defectsSheet.getRow(1).font = { bold: true };

  const resultsSheet = workbook.addWorksheet('Test Execution Log');
  resultsSheet.columns = [
    { header: 'Run ID', key: 'run_id', width: 10 },
    { header: 'Module', key: 'module', width: 15 },
    { header: 'Test Name', key: 'test_name', width: 36 },
    { header: 'Target URL', key: 'target_url', width: 30 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'HTTP', key: 'http_status', width: 10 },
    { header: 'Latency (ms)', key: 'response_ms', width: 14 },
    { header: 'Viewport', key: 'viewport', width: 12 },
    { header: 'Defect ID', key: 'defect_id', width: 14 },
    { header: 'Executed At', key: 'executed_at', width: 24 },
  ];

  const results = db
    .prepare('SELECT * FROM test_results ORDER BY id DESC LIMIT 300')
    .all() as Array<Record<string, unknown>>;

  for (const r of results) {
    resultsSheet.addRow({
      run_id: r.run_id,
      module: sanitizeCsvCell(r.module),
      test_name: sanitizeCsvCell(r.test_name),
      target_url: sanitizeCsvCell(r.target_url),
      status: sanitizeCsvCell(r.status),
      http_status: r.http_status ?? '',
      response_ms: r.response_ms,
      viewport: sanitizeCsvCell(r.viewport),
      defect_id: sanitizeCsvCell(r.defect_id ?? ''),
      executed_at: sanitizeCsvCell(r.executed_at),
    });
  }
  resultsSheet.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="govtest-ai-report.xlsx"');
  res.setHeader('Content-Length', String(buffer.byteLength));
  res.send(Buffer.from(buffer));
}

function pdfSafeText(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

export function sendPdfReport(res: Response): void {
  const doc = new PDFDocument({ margin: 44, size: 'A4' });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  doc.on('error', (err) => {
    console.error('[reports] PDF stream error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'PDF generation failed.' });
    }
  });
  doc.on('end', () => {
    const pdfBuffer = Buffer.concat(chunks);
    if (res.headersSent) return;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="govtest-ai-defect-report.pdf"');
    res.setHeader('Content-Length', String(pdfBuffer.byteLength));
    res.send(pdfBuffer);
  });

  doc.fontSize(20).fillColor('#0F172A').text('GovTest AI - Automated Testing Report');
  doc.moveDown(0.3);
  doc
    .fontSize(10)
    .fillColor('#475569')
    .text(`Generated: ${pdfSafeText(new Date().toLocaleString())} - Continuous Government Portal Monitoring`);
  doc.moveDown(1);

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0) AS warning
    FROM test_results
  `).get() as { total: number; passed: number; failed: number; warning: number };

  const defects = db.prepare(`
    SELECT d.*, p.name AS portal_name
    FROM defects d
    LEFT JOIN portals p ON p.id = d.portal_id
    ORDER BY
      CASE d.severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
      d.last_seen_at DESC
  `).all() as Array<Record<string, unknown>>;

  const passPct = totals.total > 0 ? ((totals.passed / totals.total) * 100).toFixed(1) : '0.0';

  doc.fontSize(12).fillColor('#0F172A').text('Summary Metrics');
  doc.moveDown(0.3);
  doc
    .fontSize(10)
    .fillColor('#334155')
    .text(
      `Total Tests Executed: ${totals.total ?? 0}   |   Passed: ${totals.passed ?? 0}   |   Failed: ${totals.failed ?? 0}   |   Warnings: ${totals.warning ?? 0}   |   Success Rate: ${passPct}%`
    );
  doc.moveDown(1);

  doc.fontSize(12).fillColor('#0F172A').text(`Recorded Defects (${defects.length})`);
  doc.moveDown(0.5);

  if (defects.length === 0) {
    doc.fontSize(10).fillColor('#475569').text('No defects recorded yet. Run a test suite to generate findings.');
  } else {
    for (const d of defects) {
      if (doc.y > 680) {
        doc.addPage();
      }
      const sev = pdfSafeText(d.severity);
      const sevColor = sev === 'Critical' ? '#B91C1C' : sev === 'High' ? '#C2410C' : sev === 'Medium' ? '#B45309' : '#334155';
      doc.fontSize(11).fillColor(sevColor).text(`${pdfSafeText(d.id)} [${sev}] - ${pdfSafeText(d.title)}`);
      doc
        .fontSize(9)
        .fillColor('#475569')
        .text(
          `Status: ${pdfSafeText(d.status)} | Module: ${pdfSafeText(d.module)} | URL: ${pdfSafeText(d.affected_url)} | Seen: ${pdfSafeText(String(d.last_seen_at ?? '').slice(0, 19).replace('T', ' '))}`
        );
      doc.fontSize(9.5).fillColor('#0F172A').text(`Expected: ${pdfSafeText(d.expected_result)}`);
      doc.fontSize(9.5).fillColor('#7F1D1D').text(`Actual: ${pdfSafeText(d.actual_result)}`);
      doc.fontSize(9.5).fillColor('#334155').text(`Possible Cause: ${pdfSafeText(d.possible_cause)}`);
      doc.fontSize(9.5).fillColor('#1E3A8A').text(`Recommended Action: ${pdfSafeText(d.recommended_action)}`);
      if (d.ai_summary) {
        doc.fontSize(9).fillColor('#0F172A').text(`AI Summary: ${pdfSafeText(d.ai_summary)}`);
      }
      doc.moveDown(0.75);
      doc.strokeColor('#E2E8F0').lineWidth(0.75).moveTo(44, doc.y).lineTo(551, doc.y).stroke();
      doc.moveDown(0.5);
    }
  }

  doc.end();
}
