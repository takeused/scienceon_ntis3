import { apiGet, fmt, toast, showSkeleton } from "/assets/js/common.js";

const form = document.getElementById("dup-form");
const pidEl = document.getElementById("projectId");
const kwEl = document.getElementById("keyword");
const errorsEl = document.getElementById("errors");
const relatedList = document.getElementById("related-list");
const similarList = document.getElementById("similar-list");
const badgeRelated = document.getElementById("badge-related");
const badgeSimilar = document.getElementById("badge-similar");

const TYPE_ICON = {
  project: "solar:case-bold-duotone",
  paper:   "solar:document-text-bold-duotone",
  patent:  "solar:medal-ribbons-star-bold-duotone",
  report:  "solar:file-text-bold-duotone",
};
const TYPE_LABEL = { project:"과제", paper:"논문", patent:"특허", report:"보고서" };

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const projectId = pidEl.value.trim();
  const keyword   = kwEl.value.trim();
  if (!projectId && !keyword) {
    toast("과제번호 또는 키워드를 입력하세요.", "error");
    return;
  }

  relatedList.innerHTML = `<div id="skel-r" class="card-glass p-6"></div>`;
  similarList.innerHTML = `<div id="skel-s" class="card-glass p-6"></div>`;
  showSkeleton("#skel-r", 5);
  showSkeleton("#skel-s", 5);
  badgeRelated.classList.add("hidden");
  badgeSimilar.classList.add("hidden");
  errorsEl.classList.add("hidden");
  errorsEl.innerHTML = "";

  try {
    const data = await apiGet("/api/duplicate", { projectId, keyword, rows: 20 });

    renderRelated(data.related || []);
    renderSimilar(data.similar || []);
    renderErrors(data.errors || []);
  } catch (err) {
    relatedList.innerHTML = errorBlock(err.message);
    similarList.innerHTML = "";
    toast(err.message || "탐색 실패", "error");
  }
});

function renderRelated(items) {
  if (!items.length) {
    relatedList.innerHTML = emptyBlock("AI 추천 결과가 없습니다.\nNTIS 연관콘텐츠 API가 응답하지 않았거나 관련 데이터가 없습니다.");
    return;
  }
  badgeRelated.textContent = `${items.length}건`;
  badgeRelated.classList.remove("hidden");
  relatedList.innerHTML = `<ul class="space-y-3">
    ${items.map((item, i) => `
      <li class="data-row">
        <div class="flex items-start gap-3">
          <span class="flex-none mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent/15 border border-accent/30 text-[10px] font-bold text-accent num-tabular">${i+1}</span>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="inline-flex items-center gap-1 rounded-full bg-accent/10 border border-accent/20 px-2 py-0.5 text-[10px] text-accent font-medium">
                <span class="iconify" data-icon="${TYPE_ICON[item.type] || TYPE_ICON.project}" data-width="11"></span>
                ${TYPE_LABEL[item.type] || item.type}
              </span>
              ${item.similarity != null ? `<span class="text-[10px] text-bone-300 num-tabular">유사도 ${(item.similarity * 100).toFixed(1)}%</span>` : ""}
            </div>
            <h3 class="mt-1.5 text-sm font-semibold leading-snug">
              ${item.url
                ? `<a href="${escapeAttr(item.url)}" target="_blank" rel="noopener noreferrer" class="hover:text-accent transition-colors">${escapeHtml(item.title)}</a>`
                : escapeHtml(item.title)}
            </h3>
            <div class="mt-1 flex flex-wrap gap-x-2 text-xs text-bone-300">
              ${item.ministry ? `<span>${escapeHtml(item.ministry)}</span>` : ""}
              ${item.agency   ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(item.agency)}</span>` : ""}
              ${item.year     ? `<span class="text-bone-300/60">·</span><span>${item.year}</span>` : ""}
            </div>
          </div>
        </div>
      </li>`).join("")}
  </ul>`;
}

function renderSimilar(projects) {
  if (!projects.length) {
    similarList.innerHTML = emptyBlock("키워드 매칭 과제가 없습니다.");
    return;
  }
  badgeSimilar.textContent = `${projects.length}건`;
  badgeSimilar.classList.remove("hidden");
  similarList.innerHTML = `<ul class="space-y-3">
    ${projects.map((p, i) => `
      <li class="data-row">
        <div class="flex items-start gap-3">
          <span class="flex-none mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-bold text-bone-200 num-tabular">${i+1}</span>
          <div class="flex-1 min-w-0">
            <h3 class="text-sm font-semibold leading-snug">${escapeHtml(p.title || "(제목 없음)")}</h3>
            <div class="mt-1 flex flex-wrap gap-x-2 text-xs text-bone-300">
              ${p.ministry ? `<span>${escapeHtml(p.ministry)}</span>` : ""}
              ${p.agency   ? `<span class="text-bone-300/60">·</span><span>${escapeHtml(p.agency)}</span>` : ""}
              ${p.pi       ? `<span class="text-bone-300/60">·</span><span>책임 ${escapeHtml(p.pi)}</span>` : ""}
              ${p.year     ? `<span class="text-bone-300/60">·</span><span>${p.year}</span>` : ""}
            </div>
            ${(p.keywords||[]).length ? `<div class="mt-2 flex flex-wrap gap-1">
              ${p.keywords.slice(0,6).map(k=>`<span class="rounded-full bg-white/[0.04] border border-white/10 px-2 py-0.5 text-[10px] text-bone-300">${escapeHtml(k)}</span>`).join("")}
            </div>` : ""}
          </div>
        </div>
      </li>`).join("")}
  </ul>`;
}

function renderErrors(errors) {
  if (!errors.length) { errorsEl.classList.add("hidden"); errorsEl.innerHTML=""; return; }
  errorsEl.classList.remove("hidden");
  errorsEl.innerHTML = `
    <div class="card-glass border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <div class="flex items-center gap-2 font-semibold">
        <span class="iconify" data-icon="solar:danger-circle-bold" data-width="18"></span>
        일부 소스에서 오류 (${errors.length}건)
      </div>
      <ul class="mt-2 ml-6 list-disc text-xs text-amber-200/80 space-y-1">
        ${errors.map(e=>`<li><span class="font-mono">${escapeHtml(e.source)}</span> — ${escapeHtml(e.message)}</li>`).join("")}
      </ul>
    </div>`;
}

function emptyBlock(msg) {
  return `<div class="card-glass p-10 text-center text-bone-300 text-sm whitespace-pre-line">
    <span class="iconify text-bone-300/60 block mx-auto mb-3" data-icon="solar:inbox-line-bold" data-width="36"></span>
    ${escapeHtml(msg)}</div>`;
}
function errorBlock(msg) {
  return `<div class="card-glass p-10 text-center text-red-300 text-sm">
    <span class="iconify block mx-auto mb-3" data-icon="solar:danger-triangle-bold" data-width="36"></span>
    ${escapeHtml(msg||"오류")}</div>`;
}
function escapeHtml(s) {
  if (s==null) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function escapeAttr(s) { return escapeHtml(s); }
