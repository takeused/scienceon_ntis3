/**
 * ScienceON API client for Cloudflare Workers / Pages Functions.
 *
 * Endpoint family:
 *   - Token:    GET https://apigateway.kisti.re.kr/tokenrequest.do
 *   - Data:     GET https://apigateway.kisti.re.kr/openapicall.do
 *
 * Token issuance ports the AES-128-CBC scheme used by the official KISTI MCP
 * reference (github.com/ansua79/kisti-mcp, AESTestClass) to Web Crypto API.
 *
 * IMPORTANT — porting gotchas:
 *   1. The IV is FIXED ASCII "jvHJ1EFA0IXBrxxz" (16 bytes). Do not randomise.
 *   2. The AES key is the API key string used as raw UTF-8 bytes (16 chars → AES-128).
 *   3. Web Crypto applies PKCS#7 automatically for AES-CBC. Do NOT pre-pad the
 *      plaintext — that would double-pad and KISTI would reject the token.
 *   4. The plaintext is a compact JSON with `datetime` first, `mac_address` second.
 *      Reordering or pretty-printing changes the ciphertext.
 *   5. Output is base64url (keep `=` padding), then URL-encoded (`=` → `%3D`).
 */

import { HttpError, type Env } from "./env";
import { fetchWithRetry } from "./http";
import { parseXml, asArray, asString, asNumber, pluck } from "./xml";
import type { Paper, Patent, Report } from "./types";

const BASE_URL = "https://apigateway.kisti.re.kr";
const TOKEN_PATH = "/tokenrequest.do";
const DATA_PATH = "/openapicall.do";
const FIXED_IV = "jvHJ1EFA0IXBrxxz";

/** KISTI 게이트웨이는 workerd의 HTTP/2에서 body를 전송하지 않음. 로컬 프록시(Node.js)를 통해 우회한다. */
const KISTI_HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; ScienceON-Client/1.0)" };

function viaProxy(env: Env, kistiUrl: string): { url: string; headers: Record<string, string> } {
  if (!env.SCIENCEON_PROXY_URL) return { url: kistiUrl, headers: KISTI_HEADERS };
  const base = env.SCIENCEON_PROXY_URL.replace(/\/$/, "");
  const url = `${base}/proxy?url=${encodeURIComponent(kistiUrl)}`;
  const headers: Record<string, string> = { ...KISTI_HEADERS };
  if (env.SCIENCEON_PROXY_SECRET) headers["X-Proxy-Secret"] = env.SCIENCEON_PROXY_SECRET;
  return { url, headers };
}

/** Per-instance token cache. Workers may reuse the module between invocations. */
let cachedToken: { value: string; issuedAt: number } | null = null;
const TOKEN_TTL_MS = 20 * 60 * 60 * 1000; // 20h, KISTI tokens are ~24h

// ─────────────────────────────────────────────────────────────────────────────
// Crypto helpers
// ─────────────────────────────────────────────────────────────────────────────

function nowDigits(): string {
  // YYYYMMDDHHMMSS in UTC. The reference uses naive local time but KISTI tolerates skew.
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds())
  );
}

/** base64 (standard) → base64url, keeping `=` padding (matches Python urlsafe_b64encode). */
function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  return b64.replace(/\+/g, "-").replace(/\//g, "_");
}

async function encryptAccountsBlob(apiKey: string, macAddress: string): Promise<string> {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(apiKey);
  if (keyBytes.length !== 16 && keyBytes.length !== 24 && keyBytes.length !== 32) {
    throw new HttpError(
      "ScienceON",
      500,
      `API key must be 16/24/32 bytes for AES (got ${keyBytes.length}). KISTI typically issues 16-char keys.`,
    );
  }
  const ivBytes = enc.encode(FIXED_IV);

  // Compact JSON, key order: datetime then mac_address.
  const plaintext = `{"datetime":"${nowDigits()}","mac_address":"${macAddress}"}`;
  const ptBytes = enc.encode(plaintext);

  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["encrypt"]);
  // Web Crypto applies PKCS#7 padding automatically — do NOT pre-pad.
  const ctBuf = await crypto.subtle.encrypt({ name: "AES-CBC", iv: ivBytes }, key, ptBytes);
  return toBase64Url(ctBuf);
}

// ─────────────────────────────────────────────────────────────────────────────
// Token issuance
// ─────────────────────────────────────────────────────────────────────────────

async function issueToken(env: Env): Promise<string> {
  // Manual override (fallback if AES auto-flow ever breaks)
  if (env.SCIENCEON_ACCESS_TOKEN) return env.SCIENCEON_ACCESS_TOKEN;

  if (!env.SCIENCEON_CLIENT_ID || !env.SCIENCEON_API_KEY || !env.SCIENCEON_MAC_ADDRESS) {
    throw new HttpError(
      "ScienceON",
      500,
      "Missing SCIENCEON_CLIENT_ID / SCIENCEON_API_KEY / SCIENCEON_MAC_ADDRESS env vars",
    );
  }

  const accounts = await encryptAccountsBlob(env.SCIENCEON_API_KEY, env.SCIENCEON_MAC_ADDRESS);
  // URL-encode the base64url string so `=` becomes %3D, matching Python's quote().
  const url = `${BASE_URL}${TOKEN_PATH}?client_id=${encodeURIComponent(env.SCIENCEON_CLIENT_ID)}&accounts=${encodeURIComponent(accounts)}`;

  const { url: tokenUrl, headers: tokenHeaders } = viaProxy(env, url);
  const res = await fetchWithRetry(tokenUrl, { source: "ScienceON.token", timeoutMs: 12000, attempts: 2, headers: tokenHeaders });
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    const text = await res.text().catch(() => "");
    throw new HttpError("ScienceON.token", 502, `Non-JSON token response: ${text.slice(0, 200)}`);
  }
  const accessToken = (body as { access_token?: string }).access_token;
  if (!accessToken) {
    throw new HttpError(
      "ScienceON.token",
      502,
      `Token response missing access_token: ${JSON.stringify(body).slice(0, 200)}`,
    );
  }
  return accessToken;
}

async function getToken(env: Env): Promise<string> {
  const now = Date.now();
  if (cachedToken && now - cachedToken.issuedAt < TOKEN_TTL_MS) {
    return cachedToken.value;
  }
  const value = await issueToken(env);
  cachedToken = { value, issuedAt: now };
  return value;
}

/** Force token re-issue on auth failure. */
function clearTokenCache(): void {
  cachedToken = null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Data calls
// ─────────────────────────────────────────────────────────────────────────────

interface SearchParams {
  target: "ARTI" | "PATENT" | "REPORT";
  keyword: string;
  page: number;
  rows: number;
  /** Optional override for the searchQuery field code. Defaults to "BI" (전체). */
  field?: string;
}

interface RawSearchResponse {
  papers?: any;
  outdataset?: any;
  resultset?: any;
  records?: any;
  // Fallback bag for unknown shapes
  [k: string]: any;
}

async function callOpenApi(env: Env, params: SearchParams): Promise<unknown> {
  const token = await getToken(env);
  const searchQuery = JSON.stringify({ [params.field ?? "BI"]: params.keyword });
  const url =
    `${BASE_URL}${DATA_PATH}` +
    `?client_id=${encodeURIComponent(env.SCIENCEON_CLIENT_ID)}` +
    `&token=${encodeURIComponent(token)}` +
    `&version=1.0` +
    `&action=search` +
    `&target=${params.target}` +
    `&searchQuery=${encodeURIComponent(searchQuery)}` +
    `&curPage=${params.page}` +
    `&rowCount=${params.rows}` +
    `&sortField=pyear`;

  let res: Response;
  try {
    const { url: proxyUrl, headers: proxyHeaders } = viaProxy(env, url);
    res = await fetchWithRetry(proxyUrl, { source: `ScienceON.${params.target}`, timeoutMs: 12000, attempts: 2, headers: proxyHeaders });
  } catch (e) {
    // On auth failure, drop the cached token so the next call retries fresh.
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) clearTokenCache();
    throw e;
  }

  const xml = await res.text();
  return parseXml<RawSearchResponse>(xml);
}

/**
 * KISTI returns nested XML whose exact path varies between targets. We try
 * several common paths and return the first non-empty record array.
 */
function extractRecords(parsed: unknown): unknown[] {
  const candidates = [
    "MetaData.recordList.record",   // actual KISTI openapicall.do format
    "SearchResultInfo.records.record",
    "searchResult.records.record",
    "SearchResultInfo.recordList.record",
    "outdataset.record",
    "records.record",
    "result.records.record",
    "rss.channel.item",
  ];
  for (const path of candidates) {
    const v = pluck(parsed, path);
    if (v != null) return asArray(v);
  }
  // Last-ditch: walk one level looking for an array of plain objects.
  if (parsed && typeof parsed === "object") {
    for (const top of Object.values(parsed as Record<string, unknown>)) {
      if (top && typeof top === "object") {
        for (const v of Object.values(top as Record<string, unknown>)) {
          if (Array.isArray(v) && v.length && typeof v[0] === "object") return v;
        }
      }
    }
  }
  return [];
}

/**
 * KISTI openapicall.do 응답의 record는 `<item metaCode="XX">값</item>` 배열.
 * fast-xml-parser가 { item: [{ "@_metaCode": "XX", "#text": "값" }] } 로 파싱하므로
 * metaCode를 키로 하는 플랫 객체로 변환한다.
 */
function normalizeKistiRecord(rec: any): Record<string, string> {
  if (!rec || !Array.isArray(rec.item)) return rec ?? {};
  const out: Record<string, string> = {};
  for (const it of rec.item) {
    const code: string = it["@_metaCode"] ?? "";
    if (code) out[code] = asString(it["#text"] ?? it);
  }
  return out;
}

function pickFirst(rec: any, ...keys: string[]): unknown {
  for (const k of keys) {
    if (rec && rec[k] != null) return rec[k];
  }
  return undefined;
}

function splitAuthors(v: unknown): string[] {
  const s = asString(v);
  if (!s) return [];
  return s
    .split(/[;,|·]/g)
    .map((x) => x.trim())
    .filter(Boolean);
}

function recordToPaper(rec: any): Paper {
  rec = normalizeKistiRecord(rec);
  return {
    id: asString(pickFirst(rec, "CN", "cn", "Id", "id", "DocId", "docid")) || crypto.randomUUID(),
    title: asString(pickFirst(rec, "Title", "title", "TI", "ti")),
    authors: splitAuthors(pickFirst(rec, "Author", "author", "AU", "au")),
    journal: asString(pickFirst(rec, "JournalName", "journal", "JN")) || undefined,
    year: asNumber(pickFirst(rec, "Pubyear", "PublYear", "pyear", "PY", "year")),
    abstract: asString(pickFirst(rec, "Abstract", "abstract", "AB")) || undefined,
    doi: asString(pickFirst(rec, "DOI", "doi")) || undefined,
    url: asString(pickFirst(rec, "ContentURL", "url", "URL", "Link")) || undefined,
  };
}

function recordToPatent(rec: any): Patent {
  rec = normalizeKistiRecord(rec);
  return {
    id: asString(pickFirst(rec, "CN", "cn", "AN", "an", "Id", "id")) || crypto.randomUUID(),
    title: asString(pickFirst(rec, "Title", "title", "TI")),
    applicants: splitAuthors(pickFirst(rec, "Applicant", "PA", "applicant")),
    inventors: splitAuthors(pickFirst(rec, "Inventor", "IN", "inventor")),
    applicationNumber: asString(pickFirst(rec, "AN", "ApplicationNumber", "applicationNumber")) || undefined,
    applicationDate: asString(pickFirst(rec, "AD", "ApplicationDate")) || undefined,
    ipc: splitAuthors(pickFirst(rec, "IC", "IPC", "ipc")),
    abstract: asString(pickFirst(rec, "Abstract", "AB")) || undefined,
    url: asString(pickFirst(rec, "ContentURL", "url")) || undefined,
  };
}

function recordToReport(rec: any): Report {
  rec = normalizeKistiRecord(rec);
  return {
    id: asString(pickFirst(rec, "CN", "cn", "Id", "id")) || crypto.randomUUID(),
    title: asString(pickFirst(rec, "Title", "title", "TI")),
    authors: splitAuthors(pickFirst(rec, "Author", "AU", "author")),
    publisher: asString(pickFirst(rec, "Publisher", "PB", "publisher")) || undefined,
    year: asNumber(pickFirst(rec, "Pubyear", "PublYear", "pyear", "PY", "year")),
    abstract: asString(pickFirst(rec, "Abstract", "AB", "abstract")) || undefined,
    url: asString(pickFirst(rec, "ContentURL", "url")) || undefined,
  };
}

function extractTotal(parsed: unknown): number | undefined {
  const candidates = [
    "MetaData.resultSummary.TotalCount",  // actual KISTI openapicall.do format
    "SearchResultInfo.TotalCount",
    "SearchResultInfo.totalCount",
    "searchResult.totalCount",
    "outdataset.totalCount",
    "totalCount",
  ];
  for (const path of candidates) {
    const v = pluck(parsed, path);
    if (v != null) {
      const n = asNumber(v);
      if (n != null) return n;
    }
  }
  return undefined;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public client
// ─────────────────────────────────────────────────────────────────────────────

export class ScienceONClient {
  constructor(private env: Env) {}

  async searchPapers(keyword: string, page = 1, rows = 20): Promise<{ items: Paper[]; total?: number }> {
    const parsed = await callOpenApi(this.env, { target: "ARTI", keyword, page, rows });
    const records = extractRecords(parsed);
    return { items: records.map(recordToPaper), total: extractTotal(parsed) };
  }

  async searchPatents(keyword: string, page = 1, rows = 20): Promise<{ items: Patent[]; total?: number }> {
    const parsed = await callOpenApi(this.env, { target: "PATENT", keyword, page, rows });
    const records = extractRecords(parsed);
    return { items: records.map(recordToPatent), total: extractTotal(parsed) };
  }

  async searchReports(keyword: string, page = 1, rows = 20): Promise<{ items: Report[]; total?: number }> {
    const parsed = await callOpenApi(this.env, { target: "REPORT", keyword, page, rows });
    const records = extractRecords(parsed);
    return { items: records.map(recordToReport), total: extractTotal(parsed) };
  }

  /** Year-range count for the trend module. Uses curPage=1&rowCount=1 and reads totalCount only. */
  async countByYear(
    target: "ARTI" | "PATENT",
    keyword: string,
    fromYear: number,
    toYear: number,
  ): Promise<Array<{ year: number; count: number }>> {
    const out: Array<{ year: number; count: number }> = [];
    for (let y = fromYear; y <= toYear; y++) {
      // Use the searchQuery field combo "BI" + year filter via "PY"
      // KISTI's searchQuery accepts only one field per JSON value in this client; we approximate
      // by encoding "{\"BI\":\"keyword\",\"PY\":\"YYYY\"}". If the gateway rejects multi-field queries,
      // we'll get a non-2xx and surface a clear error to the caller.
      const token = await getToken(this.env);
      const searchQuery = JSON.stringify({ BI: keyword, PY: String(y) });
      const url =
        `${BASE_URL}${DATA_PATH}` +
        `?client_id=${encodeURIComponent(this.env.SCIENCEON_CLIENT_ID)}` +
        `&token=${encodeURIComponent(token)}` +
        `&version=1.0` +
        `&action=search` +
        `&target=${target}` +
        `&searchQuery=${encodeURIComponent(searchQuery)}` +
        `&curPage=1&rowCount=1`;
      let res: Response;
      try {
        const { url: pyUrl, headers: pyHeaders } = viaProxy(this.env, url);
        res = await fetchWithRetry(pyUrl, { source: `ScienceON.${target}.${y}`, timeoutMs: 12000, attempts: 2, headers: pyHeaders });
      } catch (e) {
        if (e instanceof HttpError && (e.status === 401 || e.status === 403)) clearTokenCache();
        throw e;
      }
      const parsed = parseXml(await res.text());
      const total = extractTotal(parsed) ?? 0;
      out.push({ year: y, count: total });
    }
    return out;
  }
}
