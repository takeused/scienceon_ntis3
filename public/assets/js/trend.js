import { apiGet, fmt, toast, showSkeleton } from "/assets/js/common.js";

const form = document.getElementById("trend-form");
const kwEl = document.getElementById("keyword");
const fromEl = document.getElementById("from");
const toEl = document.getElementById("to");

const kpiPapers = document.getElementById("kpi-papers");
const kpiPatents = document.getElementById("kpi-patents");
const kpiCagr = document.getElementById("kpi-cagr");
const errorsEl = document.getElementById("errors");
const chartEl = document.getElementById("chart");
const tableEl = document.getElementById("table");

const cy = new Date().getFullYear();
fromEl.value = cy - 10;
toEl.value = cy - 1;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const keyword = kwEl.value.trim();
  if (!keyword) {
    kwEl.focus();
    return;
  }
  const from = Number(fromEl.value) || cy - 10;
  const to = Number(toEl.value) || cy - 1;

  if (to < from) {
    toast("종료 연도는 시작 연도 이상이어야 합니다.", "error");
    return;
  }
  if (to - from + 1 > 11) {
    toast("연도 범위는 최대 11년까지입니다.", "error");
    return;
  }

  // Loading state
  kpiPapers.textContent = "—";
  kpiPatents.textContent = "—";
  kpiCagr.textContent = "—";
  chartEl.innerHTML = `<div id="skel-c"></div>`;
  tableEl.innerHTML = `<div id="skel-t"></div>`;
  showSkeleton("#skel-c", 8);
  showSkeleton("#skel-t", 4);
  errorsEl.classList.add("hidden");
  errorsEl.innerHTML = "";

  try {
    const data = await apiGet("/api/trend", { keyword, from, to });
    renderKpis(data.papers, data.patents);
    renderChart(data.papers, data.patents);
    renderTable(data.papers, data.patents);
    renderErrors(data.errors || []);
  } catch (err) {
    console.error(err);
    chartEl.innerHTML = errorBlock(err.message);
    tableEl.innerHTML = "";
    toast(err.message || "조회 실패", "error");
  }
});

function renderKpis(papers, patents) {
  const totalP = sum(papers);
  const totalT = sum(patents);
  kpiPapers.textContent = fmt(totalP);
  kpiPatents.textContent = fmt(totalT);
  kpiCagr.textContent = computeCagr(papers);
}

function sum(arr) {
  return (arr || []).reduce((a, b) => a + (b.count || 0), 0);
}

function computeCagr(series) {
  if (!series?.length) return "—";
  const first = series[0]?.count ?? 0;
  const last = series[series.length - 1]?.count ?? 0;
  const years = series.length - 1;
  if (first <= 0 || last <= 0 || years <= 0) return "—";
  const cagr = Math.pow(last / first, 1 / years) - 1;
  const sign = cagr >= 0 ? "+" : "";
  return `${sign}${(cagr * 100).toFixed(1)}%`;
}

function renderChart(papers, patents) {
  const series = papers || [];
  if (!series.length) {
    chartEl.innerHTML = emptyBlock("연도별 데이터가 없습니다.");
    return;
  }
  const max = Math.max(
    ...series.map((b) => b.count),
    ...(patents || []).map((b) => b.count),
    1,
  );

  const w = 880;
  const h = 320;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 36;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const n = series.length;
  const stepX = n > 1 ? innerW / (n - 1) : innerW;

  const xy = (arr) =>
    arr.map((b, i) => {
      const x = padL + stepX * i;
      const y = padT + innerH - (b.count / max) * innerH;
      return [x, y, b];
    });

  const ptsP = xy(series);
  const ptsT = xy(patents || []);

  const linePath = (pts) =>
    pts.length
      ? "M " + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L ")
      : "";

  const areaPath = (pts) => {
    if (!pts.length) return "";
    const top = "M " + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L ");
    const baseY = padT + innerH;
    return `${top} L ${pts[pts.length - 1][0].toFixed(1)},${baseY} L ${pts[0][0].toFixed(1)},${baseY} Z`;
  };

  // y ticks
  const ticks = 5;
  const grid = Array.from({ length: ticks + 1 }, (_, i) => {
    const y = padT + innerH - (i / ticks) * innerH;
    const v = Math.round((max * i) / ticks);
    return `
      <line x1="${padL}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"
            stroke="rgba(255,255,255,0.06)" stroke-width="1" />
      <text x="${(padL - 8).toFixed(1)}" y="${(y + 4).toFixed(1)}"
            text-anchor="end" font-size="10" fill="#9b9b95" font-family="inherit">${fmt(v)}</text>`;
  }).join("");

  const xLabels = ptsP
    .map(([x, , b]) =>
      `<text x="${x.toFixed(1)}" y="${(padT + innerH + 18).toFixed(1)}"
             text-anchor="middle" font-size="11" fill="#9b9b95" font-family="inherit">${b.year}</text>`,
    )
    .join("");

  const dotsP = ptsP
    .map(
      ([x, y, b]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="#c8b377" stroke="#0a0a0a" stroke-width="1.5">
           <title>${b.year} · 논문 ${fmt(b.count)}건</title>
         </circle>`,
    )
    .join("");
  const dotsT = ptsT
    .map(
      ([x, y, b]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#e9e9e5" stroke="#0a0a0a" stroke-width="1.5">
           <title>${b.year} · 특허 ${fmt(b.count)}건</title>
         </circle>`,
    )
    .join("");

  chartEl.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-auto" role="img" aria-label="연도별 논문·특허 추이">
      <defs>
        <linearGradient id="paperArea" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#c8b377" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#c8b377" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaPath(ptsP)}" fill="url(#paperArea)" />
      <path d="${linePath(ptsP)}" fill="none" stroke="#c8b377" stroke-width="2.25"
            stroke-linecap="round" stroke-linejoin="round" />
      <path d="${linePath(ptsT)}" fill="none" stroke="#e9e9e5" stroke-width="1.75"
            stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 4" />
      ${dotsP}
      ${dotsT}
      ${xLabels}
    </svg>`;
}

function renderTable(papers, patents) {
  const series = papers || [];
  if (!series.length) {
    tableEl.innerHTML = emptyBlock("표시할 데이터가 없습니다.");
    return;
  }
  const patentByYear = new Map((patents || []).map((b) => [b.year, b.count]));
  tableEl.innerHTML = `
    <table class="min-w-full text-sm">
      <thead class="text-xs uppercase tracking-wider text-bone-300 border-b border-white/[0.06]">
        <tr>
          <th class="text-left py-3 pr-4 font-medium">연도</th>
          <th class="text-right py-3 px-4 font-medium">논문</th>
          <th class="text-right py-3 px-4 font-medium">특허</th>
          <th class="text-right py-3 pl-4 font-medium">합계</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-white/[0.04]">
        ${series
          .map((b) => {
            const tCount = patentByYear.get(b.year) ?? 0;
            return `
          <tr class="hover:bg-white/[0.02] transition-colors">
            <td class="py-3 pr-4 font-mono text-bone-100">${b.year}</td>
            <td class="py-3 px-4 text-right num-tabular text-accent">${fmt(b.count)}</td>
            <td class="py-3 px-4 text-right num-tabular text-bone-100">${fmt(tCount)}</td>
            <td class="py-3 pl-4 text-right num-tabular text-bone-200">${fmt(b.count + tCount)}</td>
          </tr>`;
          })
          .join("")}
      </tbody>
    </table>`;
}

function renderErrors(errors) {
  if (!errors.length) {
    errorsEl.classList.add("hidden");
    errorsEl.innerHTML = "";
    return;
  }
  errorsEl.classList.remove("hidden");
  errorsEl.innerHTML = `
    <div class="card-glass border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <div class="flex items-center gap-2 font-semibold">
        <span class="iconify" data-icon="solar:danger-circle-bold" data-width="18"></span>
        일부 데이터 소스에서 오류가 발생했습니다 (${errors.length}건)
      </div>
      <ul class="mt-2 ml-6 list-disc text-xs text-amber-200/80 space-y-1">
        ${errors.map((e) => `<li><span class="font-mono">${escapeHtml(e.source)}</span> — ${escapeHtml(e.message)}</li>`).join("")}
      </ul>
    </div>`;
}

function emptyBlock(msg) {
  return `<div class="text-center text-bone-300 text-sm py-16"><span class="iconify text-bone-300/60 block mx-auto mb-3" data-icon="solar:inbox-line-bold" data-width="36"></span>${escapeHtml(msg)}</div>`;
}
function errorBlock(msg) {
  return `<div class="text-center text-red-300 text-sm py-16"><span class="iconify block mx-auto mb-3" data-icon="solar:danger-triangle-bold" data-width="36"></span>${escapeHtml(msg || "오류")}</div>`;
}

function escapeHtml(s) {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
