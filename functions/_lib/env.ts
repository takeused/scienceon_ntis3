/**
 * Cloudflare Pages Functions environment bindings.
 * Values are injected from `.dev.vars` (local) or Cloudflare dashboard env vars (deployed).
 */
export interface Env {
  // ScienceON
  SCIENCEON_CLIENT_ID: string;
  SCIENCEON_API_KEY: string;
  SCIENCEON_MAC_ADDRESS: string;
  /** Optional manually-issued access token (fallback when AES auto-token is unavailable). */
  SCIENCEON_ACCESS_TOKEN?: string;
  /** Optional proxy URL for ScienceON calls (e.g. http://localhost:9090). Required when workerd HTTP/2 causes KISTI gateway to hang. */
  SCIENCEON_PROXY_URL?: string;
  /** Shared secret for the proxy server — must match PROXY_SECRET env var on the proxy. */
  SCIENCEON_PROXY_SECRET?: string;

  // NTIS
  NTIS_API_KEY: string;
  /** Optional proxy URL for NTIS calls (e.g. http://1.252.84.41:8080). Required when NTIS restricts by IP. */
  NTIS_PROXY_URL?: string;
  /** Shared secret for the proxy server — must match PROXY_SECRET env var on the proxy. */
  NTIS_PROXY_SECRET?: string;
}

export interface ApiError {
  source: string;
  message: string;
  status?: number;
}

export class HttpError extends Error {
  status: number;
  source: string;

  constructor(source: string, status: number, message: string) {
    super(`[${source}] ${status} ${message}`);
    this.source = source;
    this.status = status;
    this.name = "HttpError";
  }
}

/**
 * Asserts a binding is present and returns it. Throws a clear error otherwise so
 * the caller can return a 500 with an actionable message.
 */
export function requireEnv<K extends keyof Env>(env: Env, key: K): NonNullable<Env[K]> {
  const value = env[key];
  if (value === undefined || value === null || value === "") {
    throw new HttpError(
      "config",
      500,
      `Missing required environment variable: ${String(key)}. Set it in .dev.vars (local) or the Cloudflare Pages dashboard (deployed).`,
    );
  }
  return value as NonNullable<Env[K]>;
}
