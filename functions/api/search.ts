/**
 * POST /api/search
 *
 * Body: { keyword: string, page?: number, rows?: number }
 *
 * Calls ScienceON (papers/patents/reports) and NTIS (projects) in parallel.
 * Per planning.md §4 module 1: 통합검색.
 *
 * Failures from individual sources are isolated — partial results come back
 * with an `errors[]` array so the UI can render what it has.
 */

import type { Env, ApiError } from "../_lib/env";
import { jsonResponse, errorResponse } from "../_lib/http";
import { ScienceONClient } from "../_lib/scienceon";
import { NTISClient } from "../_lib/ntis";
import type { SearchResponse } from "../_lib/types";

interface SearchRequestBody {
  keyword?: unknown;
  page?: unknown;
  rows?: unknown;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: SearchRequestBody;
  try {
    body = (await request.json()) as SearchRequestBody;
  } catch {
    return jsonResponse({ error: { message: "Invalid JSON body" } }, { status: 400 });
  }

  const keyword = typeof body.keyword === "string" ? body.keyword.trim() : "";
  if (!keyword) {
    return jsonResponse({ error: { message: "`keyword` is required" } }, { status: 400 });
  }
  const page = clampInt(body.page, 1, 100, 1);
  const rows = clampInt(body.rows, 1, 50, 20);

  const sci = new ScienceONClient(env);
  const ntis = new NTISClient(env);

  const [papersR, patentsR, reportsR, projectsR] = await Promise.allSettled([
    sci.searchPapers(keyword, page, rows),
    sci.searchPatents(keyword, page, rows),
    sci.searchReports(keyword, page, rows),
    ntis.searchProjects({ keyword, pageNo: page, numOfRows: rows }),
  ]);

  const errors: ApiError[] = [];
  const empty = { items: [] };

  const response: SearchResponse = {
    query: { keyword, page, rows },
    papers: unwrap(papersR, "ScienceON.papers", errors) ?? empty,
    patents: unwrap(patentsR, "ScienceON.patents", errors) ?? empty,
    reports: unwrap(reportsR, "ScienceON.reports", errors) ?? empty,
    projects: unwrap(projectsR, "NTIS.projects", errors) ?? empty,
    errors,
  };

  return jsonResponse(response);
};

function unwrap<T>(
  result: PromiseSettledResult<T>,
  source: string,
  errors: ApiError[],
): T | undefined {
  if (result.status === "fulfilled") return result.value;
  const err = result.reason;
  errors.push({
    source,
    message: err instanceof Error ? err.message : String(err),
    status: (err as { status?: number })?.status,
  });
  return undefined;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== "number" && typeof v !== "string") return fallback;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
