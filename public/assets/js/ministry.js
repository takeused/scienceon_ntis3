import { apiGet, fmt, fmtKrw, toast, showSkeleton } from "/assets/js/common.js";

const form = document.getElementById("ministry-form");
const kwEl = document.getElementById("keyword");
const fromEl = document.getElementById("from");
const toEl = document.getElementById("to");

const kpiMinistries = document.getElementById("kpi-ministries");
const kpiProjects = document.getElementById("kpi-projects");
const kpiTotal = document.getElementById("kpi-total");
const kpiTop = document.getElementById("kpi-top");
const errorsEl = document.getElementById("errors");
const treemapEl = document.getElementById("treemap");
const tableEl = document.getElementById("table");

const cy = new Date().getFullYear();
fromEl.value = cy - 10;
toEl.value = cy - 1;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const from = Number(fromEl.value) || cy - 10;
  const to = Number(toEl.value) || cy - 1;
  if (to - from + 1 > 11) { toast("연도 범위는 최대 11년입니다.", "error"); return; }

  treemapEl.innerHTML = `<div id="skel-tm"></div>`;
  tableEl.innerHTML = `<div id="skel-tb"></div>`;
  showSkeleton("#skel-tm", 10);
  showSkeleton("#skel-tb", 5);
  errorsEl.classList.add("hidden");
  kpiMinistries.textContent = kpiProjects.textContent = kpiTotal.textContent = "—";
  kpiTop.textContent = "—";

  try {
    const data = await apiGet("/api/investment", {
      keyword: kwEl.value.trim(),
      from,
      to,
    });
    renderKpis(data.byMinistry, data.totals);
    renderTreemap(data.byMinistry);
    renderTable(data.byMinistry);
    renderErrors(data.errors || []);
  } catch (err) {
    treemapEl.innerHTML = errorBlock(err.message);
    tableEl.innerHTML = "";
    toast(err.message || "분석 실패", "error");
  }
});

function renderKpis(byMinistry, totals) {
  kpiMinistries.textContent = fmt(byMinistry?.length ?? 0);
  kpiProjects.textContent = fmt(totals?.projectCount ?? 0);
  kpiTotal.textContent = fmtKrw(totals?.totalFund ?? 0);
  kpiTop.textContent = byMinistry?.[0]?.ministry || "—";
}

// Squarified treemap via slice-and-dice (simple row-based layout)
function renderTreemap(byMinistry) {
  if (!byMinistry?.length) { treemapEl.innerHTML = emptyBlock("부처 데이터가 없습니다."); return; }

  const data = byMinistry.slice(0, 20);
  const totalVal = data.reduce((s, m) => s + (m.totalFund || m.projectCount || 1), 0);

  const W = 900, H = 420;
  // assign proportional areas
  const tiles = layoutTreemap(data.map(m => ({
    label: m.ministry,
    value: m.totalFund || m.projectCount || 1,
    sub: `${fmtKrw(m.totalFund)} · ${fmt(m.projectCount)}건`,
  })), 0, 0, W, H);

  const palette = [
    "#c8b377","#a08e5c","#d8c89a","#8a7a4e","#e8d8aa",
    "#b8a367","#786847","#c0aa7f","#988450","#d0b887",
  ];

  const rects = tiles.map((t, i) => {
    const fill = palette[i % palette.length];
    const tw = t.x2 - t.x1, th = t.y2 - t.y1;
    const fontSize = Math.max(9, Math.min(14, Math.sqrt(tw * th) / 7));
    const showSub = th > 40 && tw > 80;
    return `
      <g>
        <rect x="${t.x1.toFixed(1)}" y="${t.y1.toFixed(1)}"
              width="${tw.toFixed(1)}" height="${th.toFixed(1)}"
              fill="${fill}" fill-opacity="0.18"
              stroke="rgba(255,255,255,0.08)" stroke-width="1" rx="3">
          <title>${escapeHtml(t.label)}\n${t.sub}</title>
        </rect>
        ${tw > 40 && th > 22 ? `
        <text x="${(t.x1 + tw / 2).toFixed(1)}" y="${(t.y1 + th / 2 - (showSub ? 7 : 0)).toFixed(1)}"
              text-anchor="middle" dominant-baseline="middle"
              font-size="${fontSize}" fill="${fill}" font-family="inherit" font-weight="600"
              style="pointer-events:none">
          ${escapeHtml(truncText(t.label, Math.floor(tw / (fontSize * 0.62))))}
        </text>` : ""}
        ${showSub ? `
        <text x="${(t.x1 + tw / 2).toFixed(1)}" y="${(t.y1 + th / 2 + 12).toFixed(1)}"
              text-anchor="middle" dominant-baseline="middle"
              font-size="${Math.max(8, fontSize - 2)}" fill="rgba(255,255,255,0.55)" font-family="inherit"
              style="pointer-events:none">
          ${escapeHtml(t.sub)}
        </text>` : ""}
      </g>`;
  }).join("");

  treemapEl.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto rounded-xl overflow-hidden" role="img" aria-label="부처별 투자 트리맵">
      ${rects}
    </svg>`;
}

/** Simple row-based treemap layout */
function layoutTreemap(items, x1, y1, x2, y2) {
  if (!items.length) return [];
  const total = items.reduce((s, d) => s + d.value, 0);
  if (!total) return [];

  const W = x2 - x1, H = y2 - y1;
  const result = [];

  // Sort descending
  const sorted = [...items].sort((a, b) => b.value - a.value);

  // Slice-and-dice: alternate horizontal/vertical cuts
  function slice(items, x1, y1, x2, y2, horiz) {
    if (!items.length) return;
    const tot = items.reduce((s, d) => s + d.value, 0);
    let cur = horiz ? x1 : y1;
    for (let i = 0; i < items.length; i++) {
      const frac = items[i].value / tot;
      const end = i === items.length - 1
        ? (horiz ? x2 : y2)
        : (horiz ? x1 + (x2 - x1) * items.slice(0, i + 1).reduce((s, d) => s + d.value, 0) / tot
                 : y1 + (y2 - y1) * items.slice(0, i + 1).reduce((s, d) => s + d.value, 0) / tot);
      result.push({
        label: items[i].label,
        sub: items[i].sub,
        x1: horiz ? cur : x1,
        y1: horiz ? y1 : cur,
        x2: horiz ? end : x2,
        y2: horiz ? y2 : end,
      });
      cur = end;
    }
  }

  const W2 = x2 - x1, H2 = y2 - y1;
  slice(sorted, x1, y1, x2, y2, W2 >= H2);
  return result;
}

function renderTable(byMinistry) {
  if (!byMinistry?.length) { tableEl.innerHTML = emptyBlock("표시할 데이터가 없습니다."); return; }
  tableEl.innerHTML = `
    <table class="min-w-full text-sm">
      <thead class="text-xs uppercase tracking-wider text-bone-300 border-b border-white/[0.06]">
        <tr>
          <th class="text-left py-3 pr-4 font-medium">부처명</th>
          <th class="text-right py-3 px-4 font-medium">정부출연금</th>
          <th class="text-right py-3 px-4 font-medium">총사업비</th>
          <th class="text-right py-3 pl-4 font-medium">과제 수</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-white/[0.04]">
        ${byMinistry.map((m, i) => `
          <tr class="hover:bg-white/[0.02] transition-colors">
            <td class="py-3 pr-4 font-medium">
              <span class="inline-flex items-center gap-2">
                <span class="text-xs text-bone-300 num-tabular w-5 text-right">${i + 1}</span>
                ${escapeHtml(m.ministry)}
              </span>
            </td>
            <td class="py-3 px-4 text-right num-tabular text-accent">${fmtKrw(m.govFund)}</td>
            <td class="py-3 px-4 text-right num-tabular text-bone-100">${fmtKrw(m.totalFund)}</td>
            <td class="py-3 pl-4 text-right num-tabular text-bone-200">${fmt(m.projectCount)}</td>
          </tr>`).join("")}
      </tbody>
    </table>`;
}

function renderErrors(errors) {
  if (!errors.length) { errorsEl.classList.add("hidden"); errorsEl.innerHTML = ""; return; }
  errorsEl.classList.remove("hidden");
  errorsEl.innerHTML = `
    <div class="card-glass border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <div class="flex items-center gap-2 font-semibold">
        <span class="iconify" data-icon="solar:danger-circle-bold" data-width="18"></span>
        일부 오류 (${errors.length}건)
      </div>
      <ul class="mt-2 ml-6 list-disc text-xs text-amber-200/80 space-y-1">
        ${errors.map(e => `<li><span class="font-mono">${escapeHtml(e.source)}</span> — ${escapeHtml(e.message)}</li>`).join("")}
      </ul>
    </div>`;
}

function truncText(s, max) {
  if (!s) return "";
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}
function emptyBlock(msg) {
  return `<div class="text-center text-bone-300 text-sm py-16"><span class="iconify text-bone-300/60 block mx-auto mb-3" data-icon="solar:inbox-line-bold" data-width="36"></span>${escapeHtml(msg)}</div>`;
}
function errorBlock(msg) {
  return `<div class="text-center text-red-300 text-sm py-16"><span class="iconify block mx-auto mb-3" data-icon="solar:danger-triangle-bold" data-width="36"></span>${escapeHtml(msg || "오류")}</div>`;
}
function escapeHtml(s) {
  if (s == null) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
