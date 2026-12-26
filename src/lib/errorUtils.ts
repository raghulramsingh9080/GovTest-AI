/**
 * Converts unknown API error payloads, nested objects (e.g. Vercel NOT_FOUND
 * `{ error: { code, message } }`), or thrown values into a readable string.
 */
export function extractErrorMessage(value: unknown, fallback = 'An unexpected error occurred.'): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || fallback;
  }

  if (value instanceof Error) {
    const msg = value.message.trim();
    return msg && msg !== '[object Object]' ? msg : fallback;
  }

  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error.trim();
    }
    if (obj.error && typeof obj.error === 'object') {
      const nested = extractErrorMessage(obj.error, '');
      if (nested) return nested;
    }
    if (typeof obj.code === 'string' && obj.code.trim()) {
      return obj.code.trim();
    }
    try {
      const json = JSON.stringify(value);
      if (json && json !== '{}') {
        return json.length > 220 ? `${json.slice(0, 220)}…` : json;
      }
    } catch {
      // fall through
    }
  }

  return fallback;
}
