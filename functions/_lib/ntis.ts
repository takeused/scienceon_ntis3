/**
 * NTIS (국가과학기술지식정보서비스) API client.
 *
 * Public-citizen "국가R&D 과제검색 서비스" REST endpoint. The exact path is
 * documented at https://www.ntis.go.kr/rndopen/api/mng/apiMain.do — the most
 * commonly used base for the public project search is:
 *   https://www.ntis.go.kr/rndopen/openApi/public_project
 *
 * Request style: GET, query params, ServiceKey required. Response is XML by
 * default. Field names below match the planning.md §2 spec table.
 *
 * If the gateway URL or the response field names ever drift, only the
 * adapters in this file need to change — the rest of the codebase is decoupled
 * via the RDProject domain type in _lib/types.ts.
 */

import { HttpError, type Env } from "./env";
import { fetchWithRetry, buildQuery } from "./http";
import { parseXml, asArray, asString, asNumber, pluck } from "./xml";
import type { RDProject, RelatedItem } from "./types";

const PROJECT_SEARCH_URL = "https://www.ntis.go.kr/rndopen/openApi/public_project";
const RELATED_CONTENT_URL = "https://www.ntis.go.kr/rndopen/openApi/relContents";

/**
 * If NTIS_PROXY_URL is set, route the request through the local proxy server
 * (needed when NTIS API requires a specific outbound IP).
 * Returns the final URL and any extra headers to include.
 */
function via(env: Env, ntisUrl: string): { url: string; headers?: Record<string, string> } {
  if (!env.NTIS_PROXY_URL) return { url: ntisUrl };
  const proxyBase = env.NTIS_PROXY_URL.replace(/\/$/, "");
  const url = `${proxyBase}/proxy?url=${encodeURIComponent(ntisUrl)}`;
  const headers: Record<string, string> = {};
  if (env.NTIS_PROXY_SECRET) headers["X-Proxy-Secret"] = env.NTIS_PROXY_SECRET;
  return { url, headers };
}

interface NtisSearchParams {
  keyword?: string;
  /** 과제수행연도 (단일년도 또는 시작년도) */
  searchYear?: number | string;
  /** 부처명 키워드 */
  ministryName?: string;
  pageNo?: number;
  numOfRows?: number;
}

export class NTISClient {
  constructor(private env: Env) {}

  /**
   * NTIS 연관콘텐츠 추천 서비스 (AI-based related content).
   * Takes a project ID or keyword and returns related projects/papers/patents/reports.
   * Endpoint: POST https://www.ntis.go.kr/rndopen/openApi/relContents
   */
  async relatedContent(params: {
    projectId?: string;
    keyword?: string;
    numOfRows?: number;
  }): Promise<RelatedItem[]> {
    if (!this.env.NTIS_API_KEY) {
      throw new HttpError("NTIS.relContents", 500, "Missing NTIS_API_KEY env var");
    }
    const ntisUrl = buildQuery(RELATED_CONTENT_URL, {
      ServiceKey: this.env.NTIS_API_KEY,
      projectNumber: params.projectId ?? "",
      keyword: params.keyword ?? "",
      numOfRows: params.numOfRows ?? 20,
    });
    const { url: query, headers } = via(this.env, ntisUrl);

    const res = await fetchWithRetry(query, {
      source: "NTIS.relContents",
      timeoutMs: 12000,
      attempts: 2,
      headers,
    });
    const text = await res.text();
    const parsed = parseXml(text);
    return extractRelated(parsed);
  }

  async searchProjects(params: NtisSearchParams): Promise<{ items: RDProject[]; total?: number }> {
    if (!this.env.NTIS_API_KEY) {
      throw new HttpError("NTIS", 500, "Missing NTIS_API_KEY env var");
    }

    // NTIS expects ServiceKey already URL-encoded; we hand it to URLSearchParams which
    // re-encodes by default. To avoid double-encoding for keys that already contain
    // %-escapes, we hand-build the URL.
    const ntisUrl = buildQuery(PROJECT_SEARCH_URL, {
      ServiceKey: this.env.NTIS_API_KEY,
      query: params.keyword ?? "",
      searchYear: params.searchYear ?? "",
      ministryName: params.ministryName ?? "",
      pageNo: params.pageNo ?? 1,
      numOfRows: params.numOfRows ?? 20,
      addQuery: "",
    });
    const { url: query, headers } = via(this.env, ntisUrl);

    const res = await fetchWithRetry(query, { source: "NTIS.project", timeoutMs: 12000, attempts: 2, headers });
    const text = await res.text();
    const parsed = parseXml(text);

    const records = extractRecords(parsed);
    const items = records.map(recordToProject);
    const total = extractTotal(parsed);

    return { items, total };
  }
}

function extractRecords(parsed: unknown): unknown[] {
  // NTIS public project responses commonly nest under one of these paths.
  const candidates = [
    "response.body.items.item",
    "response.body.items",
    "response.items.item",
    "result.items.item",
    "items.item",
    "rss.channel.item",
    "row",
  ];
  for (const path of candidates) {
    const v = pluck(parsed, path);
    if (v != null) return asArray(v);
  }
  // Walk the tree as a last resort.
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

function extractTotal(parsed: unknown): number | undefined {
  const candidates = [
    "response.body.totalCount",
    "response.totalCount",
    "result.totalCount",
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

function pickFirst(rec: any, ...keys: string[]): unknown {
  for (const k of keys) if (rec && rec[k] != null) return rec[k];
  return undefined;
}

function splitKeywords(v: unknown): string[] {
  const s = asString(v);
  if (!s) return [];
  return s
    .split(/[,;|·]/g)
    .map((x) => x.trim())
    .filter(Boolean);
}

function extractRelated(parsed: unknown): RelatedItem[] {
  const records = extractRecords(parsed);
  return records.map((rec: any): RelatedItem => {
    const type = (() => {
      const t = asString(pickFirst(rec, "contentType", "type", "콘텐츠유형"))?.toLowerCase() ?? "";
      if (t.includes("paper") || t.includes("논문")) return "paper";
      if (t.includes("patent") || t.includes("특허")) return "patent";
      if (t.includes("report") || t.includes("보고서")) return "report";
      return "project";
    })();
    return {
      id: asString(pickFirst(rec, "projectNumber", "contentId", "id")) || crypto.randomUUID(),
      type,
      title: asString(pickFirst(rec, "projectName", "title", "제목", "과제명")) || "(제목 없음)",
      ministry: asString(pickFirst(rec, "ministryName", "부처명")) || undefined,
      agency: asString(pickFirst(rec, "researchAgencyName", "agencyName", "수행기관")) || undefined,
      year: asNumber(pickFirst(rec, "researchYear", "year", "연도")),
      similarity: asNumber(pickFirst(rec, "similarityScore", "score", "유사도")),
      url: asString(pickFirst(rec, "url", "contentUrl")) || undefined,
    };
  });
}

function recordToProject(rec: any): RDProject {
  const govFund = asNumber(
    pickFirst(rec, "governmentFunds", "GovernmentFunds", "govFund", "GovFund", "정부연구비"),
  );
  const totalFund = asNumber(
    pickFirst(rec, "totalProjectCost", "totalCost", "TotalProjectCost", "총연구비"),
  );

  return {
    id:
      asString(pickFirst(rec, "projectNumber", "ProjectNumber", "projectId", "id", "과제고유번호")) ||
      crypto.randomUUID(),
    title: asString(
      pickFirst(rec, "projectName", "ProjectName", "title", "Title", "과제명"),
    ),
    ministry: asString(pickFirst(rec, "ministryName", "MinistryName", "부처명")) || undefined,
    agency: asString(
      pickFirst(rec, "researchAgencyName", "ResearchAgencyName", "agencyName", "수행기관"),
    ) || undefined,
    pi: asString(pickFirst(rec, "researcherName", "ResearcherName", "연구책임자", "pi")) || undefined,
    year: asNumber(pickFirst(rec, "researchYear", "year", "과제수행연도")),
    startDate: asString(pickFirst(rec, "researchStartDate", "startDate", "과제시작일")) || undefined,
    endDate: asString(pickFirst(rec, "researchEndDate", "endDate", "과제종료일")) || undefined,
    govFund,
    totalFund,
    abstract: asString(pickFirst(rec, "researchAbstract", "abstract", "연구초록", "summary")) || undefined,
    keywords: splitKeywords(pickFirst(rec, "researchKeyword", "keywords", "키워드")),
  };
}
