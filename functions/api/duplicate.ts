/**
 * GET /api/duplicate?projectId=...&keyword=...&rows=20
 *
 * Per planning.md §4 module 5: 중복과제 탐색.
 *
 * Strategy:
 * 1. Call NTIS 연관콘텐츠 추천 서비스 with the given projectId / keyword
 *    to get AI-based similar content.
 * 2. In parallel, run a keyword-based NTIS project search to surface
 *    additional similar projects as a supplement/fallback.
 * Errors from either source are isolated — the other still comes through.
 */

import type { Env, ApiError } from "../_lib/env";
import { jsonResponse } from "../_lib/http";
import { NTISClient } from "../_lib/ntis";
import type { DuplicateResponse } from "../_lib/types";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const projectId = (url.searchParams.get("projectId") ?? "").trim() || undefined;
  const keyword = (url.searchParams.get("keyword") ?? "").trim() || undefined;
  const rows = Math.min(Math.max(Number(url.searchParams.get("rows") ?? "20"), 1), 50);

  if (!projectId && !keyword) {
    return jsonResponse(
      { error: { message: "`projectId` or `keyword` is required" } },
      { status: 400 },
    );
  }

  const ntis = new NTISClient(env);
  const errors: ApiError[] = [];

  const [relatedR, similarR] = await Promise.allSettled([
    ntis.relatedContent({ projectId, keyword, numOfRows: rows }),
    ntis.searchProjects({ keyword: keyword ?? projectId, pageNo: 1, numOfRows: rows }),
  ]);

  const related = relatedR.status === "fulfilled" ? relatedR.value : [];
  const similar = similarR.status === "fulfilled" ? similarR.value.items : [];

  if (relatedR.status === "rejected") {
    errors.push({
      source: "NTIS.relContents",
      message: relatedR.reason instanceof Error ? relatedR.reason.message : String(relatedR.reason),
    });
  }
  if (similarR.status === "rejected") {
    errors.push({
      source: "NTIS.search",
      message: similarR.reason instanceof Error ? similarR.reason.message : String(similarR.reason),
    });
  }

  const response: DuplicateResponse = {
    query: { projectId, keyword },
    related,
    similar,
    errors,
  };

  return jsonResponse(response);
};
