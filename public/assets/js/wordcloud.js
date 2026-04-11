import { apiPost, fmt, toast, showSkeleton } from "/assets/js/common.js";

const form      = document.getElementById("wc-form");
const kwEl      = document.getElementById("keyword");
const rowsEl    = document.getElementById("rows");
const errorsEl  = document.getElementById("errors");
const canvas    = document.getElementById("wc-canvas");
const placeholder = document.getElementById("wc-placeholder");
const freqList  = document.getElementById("freq-list");
const srcTabs   = document.getElementById("source-tabs");

const STOP = new Set([
  "의","을","를","이","가","은","는","와","과","에","로","으로","도","만","에서","한","및","등","것","수","더","또","그","이","그리고",
  "하는","되는","위한","통한","관한","대한","기반","활용","연구","개발","사업","과제","기술","system","based","using","study","analysis",
  "a","an","the","of","in","for","and","or","to","with","on","at","by","from","this","that","which","be","is","are","was","were",
]);

let lastData = null;
let activeSource = "all";

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const keyword = kwEl.value.trim();
  if (!keyword) { kwEl.focus(); return; }
  const rows = Number(rowsEl.value) || 30;

  canvas.style.display = "none";
  placeholder.innerHTML = `<div id="skel-wc" class="w-64 mx-auto"></div>`;
  placeholder.style.display = "";
  showSkeleton("#skel-wc", 6);
  freqList.innerHTML = `<div id="skel-fl"></div>`;
  showSkeleton("#skel-fl", 5);
  errorsEl.classList.add("hidden");

  try {
    lastData = await apiPost("/api/search", { keyword, rows });
    drawCloud(activeSource);
    renderErrors(lastData.errors || []);
  } catch (err) {
    placeholder.innerHTML = `<span class="iconify text-red-400 block mx-auto mb-3" data-icon="solar:danger-triangle-bold" data-width="40"></span><p class="text-red-300">${escapeHtml(err.message || "오류")}</p>`;
    toast(err.message || "실패", "error");
  }
});

srcTabs.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-src]");
  if (!btn) return;
  activeSource = btn.dataset.src;
  srcTabs.querySelectorAll("button[data-src]").forEach(b => {
    b.dataset.active = String(b.dataset.src === activeSource);
  });
  if (lastData) drawCloud(activeSource);
});

function collectText(data, source) {
  const parts = [];
  const add = (items) => {
    for (const item of (items || [])) {
      if (item.title)    parts.push(item.title);
      if (item.abstract) parts.push(item.abstract);
      if (item.keywords) parts.push(...item.keywords);
    }
  };
  if (source === "all" || source === "papers")   add(data.papers?.items);
  if (source === "all" || source === "patents")  add(data.patents?.items);
  if (source === "all" || source === "reports")  add(data.reports?.items);
  if (source === "all" || source === "projects") add(data.projects?.items);
  return parts.join(" ");
}

function tokenize(text) {
  return text
    .replace(/["""''「」『』【】（）()\[\]{}<>!?.,;:·\-\/\\|@#$%^&*+=~`]/g, " ")
    .split(/\s+/)
    .map(w => w.trim().toLowerCase())
    .filter(w => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

function buildFreq(text) {
  const freq = new Map();
  for (const w of tokenize(text)) freq.set(w, (freq.get(w) || 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1]);
}

function drawCloud(source) {
  if (!lastData) return;
  const text = collectText(lastData, source);
  const freq = buildFreq(text);
  const top = freq.slice(0, 80);

  if (!top.length) {
    canvas.style.display = "none";
    placeholder.innerHTML = `<span class="iconify text-bone-300/60 block mx-auto mb-3" data-icon="solar:cloud-bold-duotone" data-width="48"></span><p>추출된 단어가 없습니다.</p>`;
    placeholder.style.display = "";
    freqList.innerHTML = "";
    return;
  }

  const maxF = top[0][1];
  const list = top.map(([word, count]) => [word, Math.round(10 + (count / maxF) * 54)]);

  placeholder.style.display = "none";
  canvas.style.display = "";

  const W = canvas.parentElement.clientWidth - 32;
  canvas.width  = Math.max(W, 400);
  canvas.height = Math.round(canvas.width * 0.44);

  // Palette — accent shades + bone variants
  const colors = ["#c8b377","#d8c89a","#a08e5c","#e9e9e5","#c9c9c2","#9b9b95","#b8a367","#e8d8aa"];

  WordCloud(canvas, {
    list,
    gridSize: Math.round(canvas.width / 60),
    weightFactor: canvas.width / 620,
    fontFamily: "Pretendard, system-ui, sans-serif",
    color: () => colors[Math.floor(Math.random() * colors.length)],
    rotateRatio: 0.3,
    rotationSteps: 2,
    backgroundColor: "transparent",
    drawOutOfBound: false,
    shuffle: true,
  });

  renderFreqList(top);
}

function renderFreqList(top50) {
  const maxF = top50[0]?.[1] || 1;
  freqList.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
      ${top50.slice(0, 50).map(([word, count], i) => `
        <div class="card-glass px-3 py-2">
          <div class="flex items-baseline justify-between gap-1">
            <span class="text-xs text-bone-300 num-tabular">${i+1}</span>
            <span class="text-xs text-bone-300 num-tabular">${count}회</span>
          </div>
          <div class="mt-1 text-sm font-semibold truncate" title="${escapeHtml(word)}">${escapeHtml(word)}</div>
          <div class="mt-1.5 h-1 rounded-full bg-white/[0.04] overflow-hidden">
            <div class="h-full bg-accent/60" style="width:${((count/maxF)*100).toFixed(1)}%"></div>
          </div>
        </div>`).join("")}
    </div>`;
}

function renderErrors(errors) {
  if (!errors.length) { errorsEl.classList.add("hidden"); errorsEl.innerHTML=""; return; }
  errorsEl.classList.remove("hidden");
  errorsEl.innerHTML = `
    <div class="card-glass border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <div class="flex items-center gap-2 font-semibold">
        <span class="iconify" data-icon="solar:danger-circle-bold" data-width="18"></span>
        일부 오류 (${errors.length}건)
      </div>
      <ul class="mt-2 ml-6 list-disc text-xs text-amber-200/80 space-y-1">
        ${errors.map(e=>`<li><span class="font-mono">${escapeHtml(e.source)}</span> — ${escapeHtml(e.message)}</li>`).join("")}
      </ul>
    </div>`;
}

function escapeHtml(s) {
  if (s==null) return "";
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
