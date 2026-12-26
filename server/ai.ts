import { GoogleGenAI } from '@google/genai';
import type { BatchAiAnalysisResult, Defect } from '../src/shared/types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please check Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonResponse<T>(rawText: string | undefined, context: string): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error(`Gemini API returned an empty ${context} response.`);
  }
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    throw new Error(`Gemini API returned malformed JSON for ${context}. Please retry.`);
  }
}

function normalizeAiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b|\b401\b/i.test(msg)) {
    return new Error('Please check your GEMINI_API_KEY in Settings > Secrets.');
  }
  if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(msg)) {
    return new Error('Gemini API quota limit reached. Please retry shortly or check Settings > Secrets.');
  }
  return new Error(msg || 'AI analysis request failed.');
}

async function callWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Retry once on transient errors only
    if (/429|500|502|503|504|fetch failed|timeout|ECONNRESET/i.test(msg)) {
      await new Promise((r) => setTimeout(r, 800));
      return await fn();
    }
    throw err;
  }
}

export async function analyzeSingleDefect(defect: Defect): Promise<{
  ai_summary: string;
  ai_category: string;
  ai_root_cause: string;
  ai_fix_steps: string;
}> {
  const ai = getAiClient();
  const prompt = `You are a senior government web reliability and QA engineer.
Analyze this automated test defect report and provide concise, practical guidance for developers.

Defect ID: ${defect.id}
Title: ${defect.title}
Module: ${defect.module}
Rule-Based Severity: ${defect.severity}
Affected URL: ${defect.affected_url}
Expected Result: ${defect.expected_result}
Actual Result: ${defect.actual_result}
Technical Log:
${defect.technical_log}

Return a concise JSON analysis focusing on citizen impact, likely technical root cause, and concrete code-level investigation steps.`;

  try {
    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        system_instruction:
          'Respond only in valid JSON matching the requested schema. Keep summaries factual and actionable without claiming certainty beyond the provided log.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              ai_summary: {
                type: 'string',
                description: 'Plain-language summary of the defect and citizen impact (2-3 sentences).',
              },
              ai_category: {
                type: 'string',
                description:
                  'Suggested technical defect category (e.g. Form Validation Bypass, Dead Route / 404, Payment Gateway Fault).',
              },
              ai_root_cause: {
                type: 'string',
                description: 'Most probable technical root cause based on the log.',
              },
              ai_fix_steps: {
                type: 'string',
                description: 'Actionable numbered remediation steps (3-4 steps separated by newlines).',
              },
            },
            required: ['ai_summary', 'ai_category', 'ai_root_cause', 'ai_fix_steps'],
          },
        },
      })
    );

    const parsed = parseJsonResponse<{
      ai_summary?: string;
      ai_category?: string;
      ai_root_cause?: string;
      ai_fix_steps?: string;
    }>(interaction.output_text, 'defect analysis');

    return {
      ai_summary: String(parsed.ai_summary || 'Summary unavailable.'),
      ai_category: String(parsed.ai_category || defect.category),
      ai_root_cause: String(parsed.ai_root_cause || defect.possible_cause),
      ai_fix_steps: String(parsed.ai_fix_steps || defect.recommended_action),
    };
  } catch (err) {
    throw normalizeAiError(err);
  }
}

export async function analyzeDefectBatch(defects: Defect[]): Promise<BatchAiAnalysisResult> {
  const ai = getAiClient();
  const compactDefects = defects.map((d) => ({
    id: d.id,
    title: d.title,
    module: d.module,
    severity: d.severity,
    status: d.status,
    url: d.affected_url,
    actual: d.actual_result,
    log: d.technical_log.slice(0, 260),
  }));

  try {
    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: `Group and triage these government portal defects detected by GovTest AI:\n${JSON.stringify(compactDefects, null, 2)}`,
        system_instruction:
          'You are an engineering lead triaging automated test failures for a citizen-facing government website. Group related defects into clear root-cause clusters and recommend prioritized developer investigations. Return valid JSON only.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executive_summary: { type: 'string' },
              citizen_impact: { type: 'string' },
              clusters: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cluster_name: { type: 'string' },
                    defect_ids: { type: 'array', items: { type: 'string' } },
                    shared_cause: { type: 'string' },
                    priority: { type: 'string', enum: ['Immediate', 'High', 'Standard'] },
                    recommended_investigation: { type: 'string' },
                  },
                  required: [
                    'cluster_name',
                    'defect_ids',
                    'shared_cause',
                    'priority',
                    'recommended_investigation',
                  ],
                },
              },
              top_next_actions: { type: 'array', items: { type: 'string' } },
            },
            required: ['executive_summary', 'citizen_impact', 'clusters', 'top_next_actions'],
          },
        },
      })
    );

    const parsed = parseJsonResponse<Partial<BatchAiAnalysisResult>>(
      interaction.output_text,
      'batch defect clustering'
    );

    return {
      executive_summary: String(parsed.executive_summary || 'AI triage completed.'),
      citizen_impact: String(parsed.citizen_impact || ''),
      clusters: Array.isArray(parsed.clusters)
        ? parsed.clusters.map((c) => ({
            cluster_name: String(c.cluster_name || 'Related Defects'),
            defect_ids: Array.isArray(c.defect_ids) ? c.defect_ids.map(String) : [],
            shared_cause: String(c.shared_cause || ''),
            priority:
              c.priority === 'Immediate' || c.priority === 'High' || c.priority === 'Standard'
                ? c.priority
                : 'Standard',
            recommended_investigation: String(c.recommended_investigation || ''),
          }))
        : [],
      top_next_actions: Array.isArray(parsed.top_next_actions)
        ? parsed.top_next_actions.map(String)
        : [],
      analyzed_at: new Date().toISOString(),
    };
  } catch (err) {
    throw normalizeAiError(err);
  }
}
