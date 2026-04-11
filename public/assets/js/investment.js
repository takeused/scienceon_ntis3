import { apiGet, fmt, fmtKrw, toast, showSkeleton } from "/assets/js/common.js";

const form = document.getElementById("inv-form");
const kwEl = document.getElementById("keyword");
const fromEl = document.getElementById("from");
const toEl = document.getElementById("to");
const minEl = document.getElementById("ministry");

const kpiTotal = document.getElementById("kpi-total");
const kpiGov = document.getElementById("kpi-gov");
const kpiCount = document.getElementById("kpi-count");
const errorsEl = document.getElementById("errors");
const yearChartEl = document.getElementById("chart-year");
const ministryChartEl = document.getElementById("chart-ministry");
const tableEl = document.getElementById("table-year");

// Default years: last 10 years up to (currentYear - 1)
const cy = new Date().getFullYear();
fromEl.value = cy - 10;
toEl.value = cy - 1;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const params = {
    keyword: kwEl.value.trim(),
    from: Number(fromEl.value) || cy - 10,
    to: Number(toEl.value) || cy - 1,
    ministry: minEl.value.trim(),
  };
  if (params.to < params.from) {
    toast("종료 연도는 시작 연도 이상이어야 합니다.", "error");
    return;
  }
  if (params.to - params.from + 1 > 11) {
    toast("연도 범위는 최대 11년까지입니다.", "error");
    return;
  }

  // Loading state
  kpiTotal.textContent = "—";
  kpiGov.textContent = "—";
  kpiCount.textContent = "—";
  yearChartEl.innerHTML = `<div id="skel-y"></div>`;
  ministryChartEl.innerHTML = `<div id="skel-m"></div>`;
  tableEl.innerHTML = `<div id="skel-t"></div>`;
  showSkeleton("#skel-y", 8);
  showSkeleton("#skel-m", 8);
  showSkeleton("#skel-t", 4);
  errorsEl.classList.add("hidden");
  errorsEl.innerHTML = "";

  try {
    const data = await apiGet("/api/investment", params);
    renderKpis(data.totals);
    renderYearChart(data.byYear);
    renderMinistryChart(data.byMinistry);
    renderYearTable(data.byYear);
    renderErrors(data.errors || []);
  } catch (err) {
    console.error(err);
    yearChartEl.innerHTML = errorBlock(err.message);
    ministryChartEl.innerHTML = "";
    tableEl.innerHTML = "";
    toast(err.message || "집계 실패", "error");
  }
});

function renderKpis(totals) {
  if (!totals) return;
  kpiTotal.textContent = fmtKrw(totals.totalFund);
  kpiGov.textContent = fmtKrw(totals.govFund);
  kpiCount.textContent = fmt(totals.projectCount);
}

function renderYearChart(byYear) {
  if (!byYear?.length) {
    yearChartEl.innerHTML = emptyBlock("연도별 데이터가 없습니다.");
    return;
  }
  const max = Math.max(...byYear.map((b) => b.govFund), 1);
  const w = 720;
  const h = 280;
  const padL = 60;
  const padR = 16;
  const padT = 16;
  const padB = 36;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const n = byYear.length;
  const barW = (innerW / n) * 0.62;
  const stepX = innerW / n;

  // y-axis ticks (5)
  const ticks = 5;
  const yLabels = Array.from({ length: ticks + 1 }, (_, i) => (max * i) / ticks);

  const bars = byYear
    .map((b, i) => {
      const x = padL + stepX * i + (stepX - barW) / 2;
      const barH = (b.govFund / max) * innerH;
      const y = padT + innerH - barH;
      return `
        <g class="bar-g">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}"
                rx="3" fill="url(#barGrad)" opacity="0.92">
            <title>${b.year} · 정부출연금 ${fmtKrw(b.govFund)} · 총사업비 ${fmtKrw(b.totalFund)} · ${fmt(b.projectCount)}건</title>
          </rect>
          <text x="${(x + barW / 2).toFixed(1)}" y="${(padT + innerH + 18).toFixed(1)}"
                text-anchor="middle" font-size="11" fill="#9b9b95" font-family="inherit">${b.year}</text>
        </g>`;
    })
    .join("");

  const grid = yLabels
    .map((v, i) => {
      const y = padT + innerH - (i / ticks) * innerH;
      return `
        <line x1="${padL}" x2="${w - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"
              stroke="rgba(255,255,255,0.06)" stroke-width="1" />
        <text x="${(padL - 8).toFixed(1)}" y="${(y + 4).toFixed(1)}"
              text-anchor="end" font-size="10" fill="#9b9b95" font-family="inherit">${shortKrw(v)}</text>`;
    })
    .join("");

  yearChartEl.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-auto" role="img" aria-label="연도별 정부출연금 추이">
      <defs>
        <linearGradient id="barGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#d8c89a" />
          <stop offset="100%" stop-color="#a08e5c" />
        </linearGradient>
      </defs>
      ${grid}
      ${bars}
    </svg>`;
}

function renderMinistryChart(byMinistry) {
  if (!byMinistry?.length) {
    ministryChartEl.innerHTML = emptyBlock("부처별 데이터가 없습니다.");
    return;
  }
  const top = byMinistry.slice(0, 10);
  const max = Math.max(...top.map((m) => m.govFund), 1);
  ministryChartEl.innerHTML = `
    <ul class="space-y-3">
      ${top
        .map((m) => {
          const pct = (m.govFund / max) * 100;
          return `
            <li>
              <div class="flex items-baseline justify-between text-xs">
                <span class="text-bone-200 font-medium truncate max-w-[60%]" title="${escapeAttr(m.ministry)}">${escapeHtml(m.ministry)}</span>
                <span class="text-bone-300 num-tabular">${fmtKrw(m.govFund)} · ${fmt(m.projectCount)}건</span>
              </div>
              <div class="mt-1.5 h-2 rounded-full bg-white/[0.04] overflow-hidden">
                <div class="h-full bg-gradient-to-r from-accent-deep to-accent" style="width:${pct.toFixed(2)}%"></div>
              </div>
            </li>`;
        })
        .join("")}
    </ul>`;
}

function renderYearTable(byYear) {
  if (!byYear?.length) {
    tableEl.innerHTML = emptyBlock("표시할 데이터가 없습니다.");
    return;
  }
  tableEl.innerHTML = `
    <table class="min-w-full text-sm">
      <thead class="text-xs uppercase tracking-wider text-bone-300 border-b border-white/[0.06]">
        <tr>
          <th class="text-left py-3 pr-4 font-medium">연도</th>
          <th class="text-right py-3 px-4 font-medium">정부출연금</th>
          <th class="text-right py-3 px-4 font-medium">총사업비</th>
          <th class="text-right py-3 pl-4 font-medium">과제 수</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-white/[0.04]">
        ${byYear
          .map(
            (b) => `
          <tr class="hover:bg-white/[0.02] transition-colors">
            <td class="py-3 pr-4 font-mono text-bone-100">${b.year}</td>
            <td class="py-3 px-4 text-right num-tabular text-accent">${fmtKrw(b.govFund)}</td>
            <td class="py-3 px-4 text-right num-tabular text-bone-100">${fmtKrw(b.totalFund)}</td>
            <td class="py-3 pl-4 text-right num-tabular text-bone-200">${fmt(b.projectCount)}</td>
          </tr>`,
          )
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
        일부 연도 호출에서 오류가 발생했습니다 (${errors.length}건)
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

function shortKrw(v) {
  if (!v) return "0";
  if (v >= 1e8) return `${(v / 1e8).toFixed(1)}억`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(0)}만`;
  return String(Math.round(v));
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
function escapeAttr(s) {
  return escapeHtml(s);
}
