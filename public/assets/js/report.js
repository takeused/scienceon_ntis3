import { apiPost, apiGet, fmt, fmtKrw, toast, showSkeleton } from "/assets/js/common.js";

const form        = document.getElementById("report-form");
const titleEl     = document.getElementById("project-title");
const kwEl        = document.getElementById("keyword");
const fromEl      = document.getElementById("from");
const toEl        = document.getElementById("to");
const authorEl    = document.getElementById("author-org");
const errorsEl    = document.getElementById("errors");
const previewEl   = document.getElementById("report-preview");
const printArea   = document.getElementById("print-area");

const cy = new Date().getFullYear();
fromEl.value = cy - 9;
toEl.value   = cy - 1;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const keyword = kwEl.value.trim();
  if (!keyword) { kwEl.focus(); return; }

  const params = {
    keyword,
    projectTitle: titleEl.value.trim() || keyword + " 분야 R&D 기획분석",
    from: Number(fromEl.value) || cy - 9,
    to:   Number(toEl.value)   || cy - 1,
    authorOrg: authorEl.value.trim() || "R&D 기획팀",
    date: new Date().toLocaleDateString("ko-KR", { year:"numeric", month:"long", day:"numeric" }),
  };

  previewEl.innerHTML = `<div class="card-glass p-12"><div id="skel-rp"></div></div>`;
  showSkeleton("#skel-rp", 12);
  errorsEl.classList.add("hidden");

  try {
    const [searchData, investData, trendData] = await Promise.allSettled([
      apiPost("/api/search",    { keyword, rows: 20 }),
      apiGet("/api/investment", { keyword, from: params.from, to: params.to }),
      apiGet("/api/trend",      { keyword, from: params.from, to: params.to }),
    ]);

    const search   = searchData.status   === "fulfilled" ? searchData.value   : null;
    const invest   = investData.status   === "fulfilled" ? investData.value   : null;
    const trend    = trendData.status    === "fulfilled" ? trendData.value    : null;

    const allErrors = [
      ...(search?.errors  || []),
      ...(invest?.errors  || []),
      ...(trend?.errors   || []),
    ];
    renderErrors(allErrors);

    const html = buildReport(params, search, invest, trend);
    previewEl.innerHTML = html;
    printArea.innerHTML = html;

    // Scroll to preview
    previewEl.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    previewEl.innerHTML = `<div class="card-glass p-12 text-center text-red-300">
      <span class="iconify block mx-auto mb-3" data-icon="solar:danger-triangle-bold" data-width="40"></span>
      ${escapeHtml(err.message || "보고서 생성 실패")}
    </div>`;
    toast(err.message || "실패", "error");
  }
});

function buildReport(p, search, invest, trend) {
  const papers   = search?.papers?.items   || [];
  const patents  = search?.patents?.items  || [];
  const reports  = search?.reports?.items  || [];
  const projects = search?.projects?.items || [];
  const byYear   = invest?.byYear   || [];
  const tPapers  = trend?.papers    || [];
  const tPatents = trend?.patents   || [];

  const totalPapers   = search?.papers?.total   ?? papers.length;
  const totalPatents  = search?.patents?.total  ?? patents.length;
  const totalReports  = search?.reports?.total  ?? reports.length;
  const totalProjects = search?.projects?.total ?? projects.length;

  return `
  <div class="report-doc bg-white text-gray-900 rounded-2xl shadow-2xl overflow-hidden print:shadow-none print:rounded-none" style="font-family:'Pretendard Variable',Pretendard,sans-serif;">

    <!-- Cover -->
    <div style="background:#0a0a0a;color:#e9e9e5;padding:60px 56px 48px;">
      <div style="font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#9b9b95;margin-bottom:20px;">
        국립재난안전연구원 · R&amp;D 기획분석 보고서
      </div>
      <h1 style="font-size:32px;font-weight:800;line-height:1.2;margin:0 0 16px;word-break:keep-all;">
        ${escapeHtml(p.projectTitle)}
      </h1>
      <div style="font-size:14px;color:#9b9b95;line-height:1.8;">
        <div>분석 키워드: <span style="color:#c8b377;font-weight:600;">${escapeHtml(p.keyword)}</span></div>
        <div>분석 기간: ${p.from}년 ~ ${p.to}년</div>
        <div>작성 부서: ${escapeHtml(p.authorOrg)}</div>
        <div>작성일: ${escapeHtml(p.date)}</div>
      </div>
    </div>

    <div style="padding:48px 56px;background:#fff;">

      <!-- 1. 검색 현황 -->
      <section style="margin-bottom:48px;">
        <h2 style="${h2Style}">1. 통합검색 현황</h2>
        <p style="${bodyStyle}">
          키워드 <strong>${escapeHtml(p.keyword)}</strong>에 대해 ScienceON 및 NTIS를 통합 검색한 결과,
          논문 ${fmt(totalPapers)}건, 특허 ${fmt(totalPatents)}건, 보고서 ${fmt(totalReports)}건,
          국가R&amp;D 과제 ${fmt(totalProjects)}건이 검색됩니다.
        </p>

        <!-- KPI grid -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:20px;">
          ${kpiCard("논문", totalPapers, "#c8b377")}
          ${kpiCard("특허", totalPatents, "#a08e5c")}
          ${kpiCard("보고서", totalReports, "#8a7a4e")}
          ${kpiCard("국가R&D 과제", totalProjects, "#786847")}
        </div>

        <!-- Top papers -->
        ${papers.length ? `
        <h3 style="${h3Style}">주요 논문 (상위 ${Math.min(5,papers.length)}건)</h3>
        <table style="${tableStyle}">
          <thead><tr>
            <th style="${thStyle}">제목</th>
            <th style="${thStyle}">저자</th>
            <th style="${thStyle}">연도</th>
          </tr></thead>
          <tbody>
            ${papers.slice(0,5).map(r=>`<tr>
              <td style="${tdStyle}">${r.url ? `<a href="${escapeAttr(r.url)}" style="color:#a08e5c;">${escapeHtml(r.title)}</a>` : escapeHtml(r.title)}</td>
              <td style="${tdStyle}">${escapeHtml((r.authors||[]).slice(0,2).join(", "))}</td>
              <td style="${tdStyle} text-align:center;">${r.year||"—"}</td>
            </tr>`).join("")}
          </tbody>
        </table>` : ""}

        <!-- Top projects -->
        ${projects.length ? `
        <h3 style="${h3Style}">주요 국가R&D 과제 (상위 ${Math.min(5,projects.length)}건)</h3>
        <table style="${tableStyle}">
          <thead><tr>
            <th style="${thStyle}">과제명</th>
            <th style="${thStyle}">부처</th>
            <th style="${thStyle}">책임자</th>
            <th style="${thStyle}">연도</th>
          </tr></thead>
          <tbody>
            ${projects.slice(0,5).map(r=>`<tr>
              <td style="${tdStyle}">${escapeHtml(r.title)}</td>
              <td style="${tdStyle}">${escapeHtml(r.ministry||"—")}</td>
              <td style="${tdStyle}">${escapeHtml(r.pi||"—")}</td>
              <td style="${tdStyle} text-align:center;">${r.year||"—"}</td>
            </tr>`).join("")}
          </tbody>
        </table>` : ""}
      </section>

      <!-- 2. 투자추이 -->
      <section style="margin-bottom:48px;">
        <h2 style="${h2Style}">2. R&D 투자추이 분석</h2>
        ${byYear.length ? (() => {
          const total = byYear.reduce((s,b)=>s+b.totalFund,0);
          const govTotal = byYear.reduce((s,b)=>s+b.govFund,0);
          const projTotal = byYear.reduce((s,b)=>s+b.projectCount,0);
          return `
          <p style="${bodyStyle}">
            ${p.from}~${p.to}년 집계 기준 총사업비 <strong>${fmtKrw(total)}</strong>,
            정부출연금 <strong>${fmtKrw(govTotal)}</strong>, 총 ${fmt(projTotal)}건의 과제가 확인됩니다.
          </p>
          <table style="${tableStyle}">
            <thead><tr>
              <th style="${thStyle}">연도</th>
              <th style="${thStyle} text-align:right;">정부출연금</th>
              <th style="${thStyle} text-align:right;">총사업비</th>
              <th style="${thStyle} text-align:right;">과제 수</th>
            </tr></thead>
            <tbody>
              ${byYear.map(b=>`<tr>
                <td style="${tdStyle} font-weight:600;">${b.year}</td>
                <td style="${tdStyle} text-align:right;color:#a08e5c;">${fmtKrw(b.govFund)}</td>
                <td style="${tdStyle} text-align:right;">${fmtKrw(b.totalFund)}</td>
                <td style="${tdStyle} text-align:right;">${fmt(b.projectCount)}</td>
              </tr>`).join("")}
            </tbody>
          </table>`;
        })() : `<p style="${bodyStyle};color:#9b9b95;">투자추이 데이터를 가져오지 못했습니다.</p>`}
      </section>

      <!-- 3. 기술동향 -->
      <section style="margin-bottom:48px;">
        <h2 style="${h2Style}">3. 기술동향 분석</h2>
        ${tPapers.length ? (() => {
          const totalP = tPapers.reduce((s,b)=>s+b.count,0);
          const totalT = tPatents.reduce((s,b)=>s+b.count,0);
          return `
          <p style="${bodyStyle}">
            ${p.from}~${p.to}년 누적 논문 <strong>${fmt(totalP)}건</strong>,
            특허 <strong>${fmt(totalT)}건</strong>이 발행됩니다.
          </p>
          <table style="${tableStyle}">
            <thead><tr>
              <th style="${thStyle}">연도</th>
              <th style="${thStyle} text-align:right;">논문</th>
              <th style="${thStyle} text-align:right;">특허</th>
              <th style="${thStyle} text-align:right;">합계</th>
            </tr></thead>
            <tbody>
              ${tPapers.map((b,i)=>{
                const t = tPatents[i]?.count||0;
                return `<tr>
                  <td style="${tdStyle} font-weight:600;">${b.year}</td>
                  <td style="${tdStyle} text-align:right;color:#c8b377;">${fmt(b.count)}</td>
                  <td style="${tdStyle} text-align:right;">${fmt(t)}</td>
                  <td style="${tdStyle} text-align:right;">${fmt(b.count+t)}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`;
        })() : `<p style="${bodyStyle};color:#9b9b95;">기술동향 데이터를 가져오지 못했습니다.</p>`}
      </section>

      <!-- 4. 시사점 (빈 칸 — 담당자 작성) -->
      <section style="margin-bottom:48px;">
        <h2 style="${h2Style}">4. 시사점 및 향후 방향</h2>
        <div style="border:1.5px dashed #d1d5db;border-radius:8px;padding:24px;min-height:120px;color:#9ca3af;font-size:13px;">
          ※ 담당자가 직접 작성하는 칸입니다.
        </div>
      </section>

      <!-- Footer -->
      <div style="border-top:1px solid #e5e7eb;padding-top:20px;font-size:11px;color:#9b9b95;display:flex;justify-content:space-between;">
        <span>국립재난안전연구원 R&amp;D 기획팀 — Internal use only</span>
        <span>ScienceON · NTIS 데이터 기반 자동생성 · ${escapeHtml(p.date)}</span>
      </div>

    </div>
  </div>

  <!-- Print button (app only) -->
  <div class="mt-6 flex justify-end gap-3" id="print-btns">
    <button onclick="window.print()" class="btn-primary">
      <span class="iconify" data-icon="solar:printer-bold" data-width="20"></span>
      인쇄 / PDF 저장
    </button>
  </div>`;
}

// ── Styles ────────────────────────────────────────────────────────────────────
const h2Style   = "font-size:20px;font-weight:700;color:#0a0a0a;border-bottom:2px solid #c8b377;padding-bottom:8px;margin:0 0 20px;";
const h3Style   = "font-size:15px;font-weight:600;color:#374151;margin:24px 0 10px;";
const bodyStyle = "font-size:14px;line-height:1.75;color:#374151;margin:0 0 16px;";
const tableStyle = "width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px;";
const thStyle   = "background:#f9fafb;border:1px solid #e5e7eb;padding:8px 12px;font-weight:600;color:#374151;text-align:left;";
const tdStyle   = "border:1px solid #e5e7eb;padding:7px 12px;color:#374151;";

function kpiCard(label, value, color) {
  return `<div style="border:1px solid #e5e7eb;border-radius:8px;padding:16px;text-align:center;">
    <div style="font-size:11px;color:#9b9b95;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:6px;">${label}</div>
    <div style="font-size:26px;font-weight:700;color:${color};font-variant-numeric:tabular-nums;">${fmt(value)}</div>
    <div style="font-size:11px;color:#9b9b95;">건</div>
  </div>`;
}

function renderErrors(errors) {
  if (!errors.length) { errorsEl.classList.add("hidden"); errorsEl.innerHTML=""; return; }
  errorsEl.classList.remove("hidden");
  errorsEl.innerHTML = `
    <div class="card-glass border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-100">
      <div class="flex items-center gap-2 font-semibold">
        <span class="iconify" data-icon="solar:danger-circle-bold" data-width="18"></span>
        일부 데이터 소스 오류 (${errors.length}건) — 수집된 데이터로 보고서를 생성했습니다.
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
function escapeAttr(s) { return escapeHtml(s); }
