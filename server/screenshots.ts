import { escapeXml } from './security.ts';

interface EvidenceOptions {
  defectId: string;
  url: string;
  module: string;
  severity: string;
  title: string;
  expected: string;
  actual: string;
  httpStatus?: number | null;
  viewport?: string;
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = candidate.length > maxChars ? `${candidate.slice(0, maxChars - 1)}…` : candidate;
      break;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function generateEvidenceSvg(opts: EvidenceOptions): string {
  const isMobile = opts.viewport === 'mobile';
  const severityColor =
    opts.severity === 'Critical'
      ? '#B91C1C'
      : opts.severity === 'High'
        ? '#C2410C'
        : opts.severity === 'Medium'
          ? '#B45309'
          : '#334155';
  const severityBg =
    opts.severity === 'Critical'
      ? '#FEF2F2'
      : opts.severity === 'High'
        ? '#FFF7ED'
        : opts.severity === 'Medium'
          ? '#FFFBEB'
          : '#F1F5F9';

  const statusText = opts.httpStatus ? `HTTP ${opts.httpStatus}` : 'CLIENT CHECK';
  const titleLines = wrapLines(opts.title, 58, 2);
  const actualSnippet = escapeXml(String(opts.actual ?? '').slice(0, 88));
  const expectedSnippet = escapeXml(String(opts.expected ?? '').slice(0, 88));
  const urlSnippet = escapeXml(String(opts.url ?? '').slice(0, isMobile ? 26 : 74));

  const frameX = isMobile ? 255 : 28;
  const frameW = isMobile ? 290 : 744;

  let bodyIllustration = '';
  if (opts.module === 'links') {
    bodyIllustration = `
      <rect x="${frameX + 20}" y="124" width="${frameW - 40}" height="28" rx="4" fill="#F1F5F9"/>
      <text x="${frameX + 34}" y="142" font-family="JetBrains Mono, monospace" font-size="11" fill="#475569">${escapeXml(isMobile ? '[BROKEN LINK]' : 'Home  |  Services  |  [BROKEN LINK]  |  Contact')}</text>
      <rect x="${frameX + 20}" y="176" width="${frameW - 40}" height="106" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 40}" y="216" font-family="Plus Jakarta Sans, sans-serif" font-size="22" font-weight="700" fill="${severityColor}">${escapeXml(statusText)}</text>
      <text x="${frameX + 40}" y="244" font-family="Public Sans, sans-serif" font-size="11.5" fill="#475569">Target: ${escapeXml(String(opts.url ?? '').slice(0, isMobile ? 30 : 72))}</text>
    `;
  } else if (opts.module === 'forms') {
    const isMissingField = /mandatory|blank|required/i.test(`${opts.title} ${opts.actual}`);
    const fieldValue = isMissingField ? '(empty required field accepted)' : 'invalid-email-no-domain';
    bodyIllustration = `
      <rect x="${frameX + 24}" y="124" width="${frameW - 48}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 42}" y="150" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#0F172A">Citizen Service Form — Validation Snapshot</text>
      <rect x="${frameX + 42}" y="166" width="${Math.min(340, frameW - 84)}" height="32" rx="4" fill="${severityBg}" stroke="${severityColor}" stroke-width="2"/>
      <text x="${frameX + 52}" y="186" font-family="JetBrains Mono, monospace" font-size="11" fill="${severityColor}">${escapeXml(fieldValue)}</text>
      <text x="${frameX + 42}" y="216" font-family="Public Sans, sans-serif" font-size="11" fill="${severityColor}">Validation rule failed to reject invalid submission</text>
      <rect x="${frameX + 42}" y="232" width="128" height="30" rx="4" fill="#1D4ED8"/>
      <text x="${frameX + 70}" y="251" font-family="Public Sans, sans-serif" font-size="11" font-weight="600" fill="#FFFFFF">Submit Form</text>
    `;
  } else if (opts.module === 'payment') {
    bodyIllustration = `
      <rect x="${frameX + 24}" y="124" width="${frameW - 48}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 42}" y="150" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#0F172A">Sandbox Payment Gateway Response</text>
      <rect x="${frameX + 42}" y="168" width="${frameW - 84}" height="82" rx="5" fill="${severityBg}" stroke="${severityColor}" stroke-width="1.5"/>
      <text x="${frameX + 58}" y="196" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="${severityColor}">${escapeXml(statusText)} — TRANSACTION_TIMEOUT</text>
      <text x="${frameX + 58}" y="219" font-family="Public Sans, sans-serif" font-size="11.5" fill="#7F1D1D">Mock payment gateway failed to settle fee. No receipt issued.</text>
      <text x="${frameX + 58}" y="237" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#991B1B">ref: SANDBOX-TXN-ERR · retry_exhausted: true</text>
    `;
  } else if (opts.module === 'performance') {
    const slaLabel = String(opts.url ?? '').startsWith('/portal')
      ? 'SLA Threshold (2,000 ms)'
      : 'SLA Threshold (2,500 ms)';
    bodyIllustration = `
      <rect x="${frameX + 24}" y="124" width="${frameW - 48}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 42}" y="150" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#0F172A">Page Load Latency Budget Exceeded</text>
      <text x="${frameX + 42}" y="182" font-family="JetBrains Mono, monospace" font-size="11" fill="#475569">${escapeXml(slaLabel)}</text>
      <rect x="${frameX + 42}" y="190" width="260" height="16" rx="3" fill="#CBD5E1"/>
      <text x="${frameX + 42}" y="226" font-family="JetBrains Mono, monospace" font-size="11" fill="${severityColor}">Measured Load Time</text>
      <rect x="${frameX + 42}" y="234" width="${Math.min(480, frameW - 100)}" height="18" rx="3" fill="${severityColor}"/>
      <line x1="${frameX + 302}" y1="184" x2="${frameX + 302}" y2="262" stroke="#0F172A" stroke-width="1.5" stroke-dasharray="4 3"/>
    `;
  } else if (opts.module === 'compatibility') {
    bodyIllustration = `
      <rect x="${frameX + 16}" y="124" width="${frameW - 32}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 32}" y="148" font-family="Plus Jakarta Sans, sans-serif" font-size="12.5" font-weight="700" fill="#0F172A">390px Mobile Viewport Overflow</text>
      <rect x="${frameX + 20}" y="164" width="${frameW + 46}" height="80" rx="4" fill="${severityBg}" stroke="${severityColor}" stroke-width="2" stroke-dasharray="5 3"/>
      <text x="${frameX + 34}" y="198" font-family="JetBrains Mono, monospace" font-size="11" fill="${severityColor}">scrollWidth: 468px &gt; viewport: 390px</text>
      <text x="${frameX + 34}" y="220" font-family="Public Sans, sans-serif" font-size="11" fill="#7C2D12">Horizontal clipping detected on service table</text>
    `;
  } else if (opts.module === 'availability') {
    bodyIllustration = `
      <rect x="${frameX + 24}" y="124" width="${frameW - 48}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 42}" y="150" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#0F172A">Portal Availability Check Failed</text>
      <rect x="${frameX + 42}" y="168" width="${frameW - 84}" height="82" rx="5" fill="${severityBg}" stroke="${severityColor}" stroke-width="1.5"/>
      <text x="${frameX + 58}" y="198" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="${severityColor}">${escapeXml(statusText)} — Endpoint Unreachable</text>
      <text x="${frameX + 58}" y="224" font-family="Public Sans, sans-serif" font-size="11.5" fill="#7F1D1D">${escapeXml(String(opts.actual ?? '').slice(0, 74))}</text>
    `;
  } else {
    bodyIllustration = `
      <rect x="${frameX + 24}" y="124" width="${frameW - 48}" height="158" rx="6" fill="#FFFFFF" stroke="#E2E8F0"/>
      <text x="${frameX + 42}" y="150" font-family="Plus Jakarta Sans, sans-serif" font-size="13" font-weight="700" fill="#0F172A">Submission Handler Failure Capture</text>
      <rect x="${frameX + 42}" y="168" width="${frameW - 84}" height="82" rx="5" fill="${severityBg}" stroke="${severityColor}" stroke-width="1.5"/>
      <text x="${frameX + 58}" y="196" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600" fill="${severityColor}">${escapeXml(statusText)} — Submission Rejected</text>
      <text x="${frameX + 58}" y="219" font-family="Public Sans, sans-serif" font-size="11.5" fill="#7F1D1D">POST certificate application returned unexpected server error.</text>
      <text x="${frameX + 58}" y="237" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#991B1B">exception: DB_COMMIT_ABORTED_SIMULATED</text>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">
  <rect width="800" height="450" fill="#F1F5F9"/>
  <rect x="${frameX}" y="24" width="${frameW}" height="278" rx="8" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
  <rect x="${frameX}" y="24" width="${frameW}" height="38" rx="8" fill="#E2E8F0"/>
  <circle cx="${frameX + 18}" cy="43" r="4.5" fill="#94A3B8"/>
  <circle cx="${frameX + 34}" cy="43" r="4.5" fill="#94A3B8"/>
  <circle cx="${frameX + 50}" cy="43" r="4.5" fill="#94A3B8"/>
  <rect x="${frameX + 70}" y="31" width="${frameW - 90}" height="24" rx="4" fill="#FFFFFF" stroke="#CBD5E1"/>
  <text x="${frameX + 82}" y="47" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#334155">${urlSnippet}</text>
  <rect x="${frameX + 16}" y="76" width="${frameW - 32}" height="32" rx="4" fill="${severityBg}" stroke="${severityColor}" stroke-width="1"/>
  <text x="${frameX + 28}" y="96" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="${severityColor}">${escapeXml(opts.defectId)} · ${escapeXml(opts.severity.toUpperCase())} · ${escapeXml(statusText)}</text>
  ${bodyIllustration}
  <rect x="28" y="318" width="744" height="108" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>
  <text x="46" y="343" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="700" fill="#0F172A">${escapeXml(titleLines[0] ?? '')}</text>
  ${titleLines[1] ? `<text x="46" y="361" font-family="Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="700" fill="#0F172A">${escapeXml(titleLines[1])}</text>` : ''}
  <text x="46" y="${titleLines[1] ? 384 : 374}" font-family="Public Sans, sans-serif" font-size="11" fill="#15803D">Expected: ${expectedSnippet}</text>
  <text x="46" y="${titleLines[1] ? 406 : 398}" font-family="Public Sans, sans-serif" font-size="11" fill="${severityColor}">Actual: ${actualSnippet}</text>
  <text x="642" y="408" font-family="JetBrains Mono, monospace" font-size="10" fill="#64748B">GovTest AI Evidence</text>
</svg>`;
}
