import { apiPost, fmt, toast, showSkeleton } from "/assets/js/common.js";

const form = document.getElementById("search-form");
const qEl = document.getElementById("q");
const rowsEl = document.getElementById("rows");
const tabsEl = document.getElementById("tabs");
const resultsEl = document.getElementById("results");
const errorsEl = document.getElementById("errors");

let lastResponse = null;
let activeTab = "papers";

const TAB_LABELS = {
  papers: "논문",
  patents: "특허",
  reports: "보고서",
  projects: "국가R&D 과제",
};

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const keyword = qEl.value.trim();
  if (!keyword) {
    qEl.focus();
    return;
  }
  const rows = Number(rowsEl.value) || 20;

  // Loading state
  resultsEl.innerHTML = '<div class="card-glass p-8"><div id="skel"></div></div>';
  showSkeleton("#skel", 6);
  errorsEl.classList.add("hidden");
  errorsEl.innerHTML = "";
  setTabCount("papers", "—");
  setTabCount("patents", "—");
  setTabCount("reports", "—");
  setTabCount("projects", "—");

  try {
    const data = await apiPost("/api/search", { keyword, rows });
    lastResponse = data;
    setTabCount("papers", fmt(data.papers?.total ?? data.papers?.items?.length ?? 0));
    setTabCount("patents", fmt(data.patents?.total ?? data.patents?.items?.length ?? 0));
    setTabCount("reports", fmt(data.reports?.total ?? data.reports?.items?.length ?? 0));
    setTabCount("projects", fmt(data.projects?.total ?? data.projects?.items?.length ?? 0));
    renderTab(activeTab);
    renderErrors(data.errors || []);
  } catch (err) {
    console.error(err);
    resultsEl.innerHTML = `
      <div class="card-glass p-12 text-center text-red-300">
        <span class="iconify mx-auto block" data-icon="solar:danger-triangle-bold" data-width="40"></span>
        <p class="mt-4 text-sm">검색 실패: ${escapeHtml(err.message || "알 수 없는 오류")}</p>
      </div>`;
    toast(err.message || "검색 실패", "error");
  }
});

tabsEl.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll("#tabs button[data-tab]").forEach((b) => {
    b.dataset.active = String(b.dataset.tab === activeTab);
  });
  if (lastResponse) renderTab(activeTab);
});

// Default active tab styling
document.querySelector('#tabs button[data-tab="papers"]').dataset.active = "true";

function setTabCount(tab, value) {
  const btn = document.querySelector(`#tabs button[data-tab="${tab}"] .tab-count`);
  if (btn) btn.textContent = value;
}

function renderTab(tab) {
  if (!lastResponse) return;
  const bucket = lastResponse[tab];
  if (!bucket || !bucket.items?.length) {
    resultsEl.innerHTML = `
      <div class="card-glass p-12 text-center text-bone-300">
        <span class="iconify mx-auto block" data-icon="solar:inbox-line-bold" data-width="40"></span>
        <p class="mt-4 text-sm">${TAB_LABELS[tab]} 결과가 없습니다.</p>
      </div>`;
    return;
  }
  const renderer = {
    papers: renderPaperRow,
    patents: renderPatentRow,
    reports: renderReportRow,
    projects: renderProjectRow,
  }[tab];
  resultsEl.innerHTML = `<ul class="grid grid-cols-1 gap-4">${bucket.items.map((it, i) => renderer(it, i)).join("")}</ul>`;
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

function renderPaperRow(p, i) {
  return `
    <li class="data-row">
      <div class="flex items-start gap-4">
        <span class="flex-none mt-1 inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 border border-accent/30 text-[11px] font-bold text-accent num-tabular">${i + 1}</span>
        <div class="flex-1 min-w-0">
          <h3 class="text-base md:text-lg font-bold leading-snug">
            ${linkOrText(p.title || "(제목 없음)", p.url)}
          </h3>
          <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bone-300">
            ${(p.authors || []).slice(0, 3).map(escapeHtml).join(" · ") || "<span class='text-bone-300/60'>저자 미상</span>"}
            ${p.year ? `<span class="text-bone-300/60">·</span><span>${p.year}</span>` : ""}
            ${p.journal ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(p.journal)}</span>` : ""}
            ${p.doi ? `<span class="text-bone-300/60">·</span><span class="font-mono">DOI ${escapeHtml(p.doi)}</span>` : ""}
          </div>
          ${p.abstract ? `<p class="mt-3 text-sm text-bone-300 leading-relaxed line-clamp-3">${escapeHtml(p.abstract)}</p>` : ""}
        </div>
      </div>
    </li>`;
}

function renderPatentRow(p, i) {
  return `
    <li class="data-row">
      <div class="flex items-start gap-4">
        <span class="flex-none mt-1 inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 border border-accent/30 text-[11px] font-bold text-accent num-tabular">${i + 1}</span>
        <div class="flex-1 min-w-0">
          <h3 class="text-base md:text-lg font-bold leading-snug">${linkOrText(p.title || "(제목 없음)", p.url)}</h3>
          <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bone-300">
            ${(p.applicants || []).slice(0, 2).map((s) => `<span>출원: ${escapeHtml(s)}</span>`).join(" · ")}
            ${p.applicationNumber ? `<span class="text-bone-300/60">·</span><span class="font-mono">${escapeHtml(p.applicationNumber)}</span>` : ""}
            ${p.applicationDate ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(p.applicationDate)}</span>` : ""}
          </div>
          ${p.abstract ? `<p class="mt-3 text-sm text-bone-300 leading-relaxed line-clamp-3">${escapeHtml(p.abstract)}</p>` : ""}
        </div>
      </div>
    </li>`;
}

function renderReportRow(r, i) {
  return `
    <li class="data-row">
      <div class="flex items-start gap-4">
        <span class="flex-none mt-1 inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 border border-accent/30 text-[11px] font-bold text-accent num-tabular">${i + 1}</span>
        <div class="flex-1 min-w-0">
          <h3 class="text-base md:text-lg font-bold leading-snug">${linkOrText(r.title || "(제목 없음)", r.url)}</h3>
          <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bone-300">
            ${(r.authors || []).slice(0, 3).map(escapeHtml).join(" · ") || "<span class='text-bone-300/60'>저자 미상</span>"}
            ${r.publisher ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(r.publisher)}</span>` : ""}
            ${r.year ? `<span class="text-bone-300/60">·</span><span>${r.year}</span>` : ""}
          </div>
          ${r.abstract ? `<p class="mt-3 text-sm text-bone-300 leading-relaxed line-clamp-3">${escapeHtml(r.abstract)}</p>` : ""}
        </div>
      </div>
    </li>`;
}

function renderProjectRow(p, i) {
  return `
    <li class="data-row">
      <div class="flex items-start gap-4">
        <span class="flex-none mt-1 inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 border border-accent/30 text-[11px] font-bold text-accent num-tabular">${i + 1}</span>
        <div class="flex-1 min-w-0">
          <h3 class="text-base md:text-lg font-bold leading-snug">${escapeHtml(p.title || "(제목 없음)")}</h3>
          <div class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bone-300">
            ${p.ministry ? `<span>${escapeHtml(p.ministry)}</span>` : ""}
            ${p.agency ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(p.agency)}</span>` : ""}
            ${p.pi ? `<span class="text-bone-300/60">·</span><span>책임 ${escapeHtml(p.pi)}</span>` : ""}
            ${p.year ? `<span class="text-bone-300/60">·</span><span>${p.year}</span>` : ""}
          </div>
          ${(p.keywords || []).length ? `<div class="mt-2 flex flex-wrap gap-1.5">${p.keywords.slice(0, 8).map((k) => `<span class="rounded-full bg-white/[0.04] border border-white/10 px-2 py-0.5 text-[10px] text-bone-300">${escapeHtml(k)}</span>`).join("")}</div>` : ""}
          ${p.abstract ? `<p class="mt-3 text-sm text-bone-300 leading-relaxed line-clamp-3">${escapeHtml(p.abstract)}</p>` : ""}
        </div>
      </div>
    </li>`;
}

function linkOrText(text, url) {
  if (!url) return escapeHtml(text);
  return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" class="hover:text-accent transition-colors">${escapeHtml(text)}</a>`;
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
