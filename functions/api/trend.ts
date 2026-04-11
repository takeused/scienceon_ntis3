/**
 * GET /api/trend?keyword=...&from=YYYY&to=YYYY
 *
 * Per planning.md §4 module 5: 기술동향.
 *
 * For each year in [from, to], fetches a 1-row search to read totalCount.
 * Runs the year fan-out for papers and patents in parallel via Promise.allSettled.
 */

import type { Env, ApiError } from "../_lib/env";
import { jsonResponse } from "../_lib/http";
import { ScienceONClient } from "../_lib/scienceon";
import type { TrendResponse } from "../_lib/types";

const MAX_YEAR_SPAN = 11;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const keyword = (url.searchParams.get("keyword") ?? "").trim();
  if (!keyword) {
    return jsonResponse({ error: { message: "`keyword` is required" } }, { status: 400 });
  }
  const currentYear = new Date().getUTCFullYear();
  const from = clampInt(url.searchParams.get("from"), 2000, currentYear, currentYear - 9);
  const toRaw = clampInt(url.searchParams.get("to"), 2000, currentYear, currentYear - 1);
  const to = Math.max(from, toRaw);

  if (to - from + 1 > MAX_YEAR_SPAN) {
    return jsonResponse(
      { error: { message: `year span too wide; max ${MAX_YEAR_SPAN} years` } },
      { status: 400 },
    );
  }

  const sci = new ScienceONClient(env);
  const errors: ApiError[] = [];

  const [papersR, patentsR] = await Promise.allSettled([
    sci.countByYear("ARTI", keyword, from, to),
    sci.countByYear("PATENT", keyword, from, to),
  ]);

  const empty = Array.from({ length: to - from + 1 }, (_, i) => ({ year: from + i, count: 0 }));

  const response: TrendResponse = {
    query: { keyword, from, to },
    papers: papersR.status === "fulfilled" ? papersR.value : empty,
    patents: patentsR.status === "fulfilled" ? patentsR.value : empty,
    errors,
  };

  if (papersR.status === "rejected") {
    errors.push({
      source: "ScienceON.papers.trend",
      message: papersR.reason instanceof Error ? papersR.reason.message : String(papersR.reason),
    });
  }
  if (patentsR.status === "rejected") {
    errors.push({
      source: "ScienceON.patents.trend",
      message: patentsR.reason instanceof Error ? patentsR.reason.message : String(patentsR.reason),
    });
  }

  return jsonResponse(response);
};

function clampInt(v: string | null, min: number, max: number, fallback: number): number {
  if (v == null) return fallback;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
