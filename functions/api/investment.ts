/**
 * GET /api/investment?from=YYYY&to=YYYY&keyword=...&ministry=...
 *
 * Per planning.md §4 module 2: 투자추이.
 *
 * Strategy: NTIS exposes per-year project search; we fan out year-by-year and
 * aggregate locally. To stay within Workers CPU/IO limits, the year span is
 * capped and the per-year row count is bounded.
 */

import type { Env, ApiError } from "../_lib/env";
import { jsonResponse } from "../_lib/http";
import { NTISClient } from "../_lib/ntis";
import { aggregateInvestment } from "../_lib/aggregate";
import type { InvestmentResponse, RDProject } from "../_lib/types";

const MAX_YEAR_SPAN = 11;
const PER_YEAR_ROWS = 50;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const currentYear = new Date().getUTCFullYear();
  const from = clampInt(url.searchParams.get("from"), 2000, currentYear, currentYear - 9);
  const toRaw = clampInt(url.searchParams.get("to"), 2000, currentYear, currentYear - 1);
  const to = Math.max(from, toRaw);
  const keyword = (url.searchParams.get("keyword") ?? "").trim();
  const ministry = (url.searchParams.get("ministry") ?? "").trim() || undefined;

  if (to - from + 1 > MAX_YEAR_SPAN) {
    return jsonResponse(
      { error: { message: `year span too wide; max ${MAX_YEAR_SPAN} years` } },
      { status: 400 },
    );
  }

  const ntis = new NTISClient(env);
  const errors: ApiError[] = [];

  const yearResults = await Promise.allSettled(
    Array.from({ length: to - from + 1 }, (_, i) => from + i).map((y) =>
      ntis.searchProjects({
        keyword,
        searchYear: y,
        ministryName: ministry,
        pageNo: 1,
        numOfRows: PER_YEAR_ROWS,
      }),
    ),
  );

  const projects: RDProject[] = [];
  yearResults.forEach((r, idx) => {
    const year = from + idx;
    if (r.status === "fulfilled") {
      // Tag each project with the requested year if the API didn't return one
      for (const p of r.value.items) {
        projects.push({ ...p, year: p.year ?? year });
      }
    } else {
      errors.push({
        source: `NTIS.${year}`,
        message: r.reason instanceof Error ? r.reason.message : String(r.reason),
      });
    }
  });

  const buckets = aggregateInvestment(projects, from, to);

  const response: InvestmentResponse = {
    query: { from, to, ministry },
    byYear: buckets.byYear,
    byMinistry: buckets.byMinistry,
    totals: buckets.totals,
    errors,
  };

  return jsonResponse(response);
};

function clampInt(v: string | null, min: number, max: number, fallback: number): number {
  if (v == null) return fallback;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
