import { HttpError } from "./env";

export interface FetchOptions extends RequestInit {
  /** Source label used for error messages, e.g. "ScienceON". */
  source: string;
  /** Per-attempt timeout in milliseconds. */
  timeoutMs?: number;
  /** Total attempts including the first try. */
  attempts?: number;
}

/**
 * fetch wrapper with timeout, exponential backoff retry on network errors,
 * and consistent HttpError throwing for non-2xx responses.
 *
 * - Network/abort errors: retry up to `attempts` times.
 * - 4xx/5xx responses: thrown immediately as HttpError (no retry — server told us why).
 * - Returns the raw Response on success; caller is responsible for parsing.
 */
export async function fetchWithRetry(url: string, options: FetchOptions): Promise<Response> {
  const { source, timeoutMs = 9000, attempts = 2, ...init } = options;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) {
        const text = await safeReadText(res);
        throw new HttpError(source, res.status, truncate(text, 240) || res.statusText);
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      // Retry only on network/abort errors, not HttpError
      if (err instanceof HttpError) throw err;
      if (attempt < attempts) {
        await sleep(250 * attempt);
        continue;
      }
    }
  }

  const message = lastErr instanceof Error ? lastErr.message : "unknown network error";
  throw new HttpError(options.source, 0, message);
}

async function safeReadText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n) + "…";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Build a URL with query string from a record. Skips null/undefined values.
 */
export function buildQuery(base: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    url.searchParams.set(k, String(v));
  }
  return url.toString();
}

export function jsonResponse(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...(init.headers || {}),
    },
  });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return jsonResponse(
      { error: { source: err.source, status: err.status, message: err.message } },
      { status: err.status >= 400 && err.status < 600 ? err.status : 500 },
    );
  }
  const message = err instanceof Error ? err.message : "Internal Server Error";
  return jsonResponse({ error: { source: "server", status: 500, message } }, { status: 500 });
}
