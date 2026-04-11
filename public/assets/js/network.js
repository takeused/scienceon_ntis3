import { apiPost, fmt, toast, showSkeleton } from "/assets/js/common.js";

const form     = document.getElementById("net-form");
const kwEl     = document.getElementById("keyword");
const rowsEl   = document.getElementById("rows");
const sourceEl = document.getElementById("source");
const errorsEl = document.getElementById("errors");
const graphEl  = document.getElementById("graph");
const statNodes = document.getElementById("stat-nodes");
const statLinks = document.getElementById("stat-links");
const statDocs  = document.getElementById("stat-docs");
const kwTable   = document.getElementById("keyword-table");
const btnReset  = document.getElementById("btn-reset");

// Stop-words (Korean particles + common noise)
const STOP = new Set([
  "의","을","를","이","가","은","는","와","과","에","로","으로","도","만","에서","한","및","등","것","수","더","또","그","이","그리고",
  "하는","되는","위한","통한","관한","대한","기반","활용","연구","개발","사업","과제","기술",
  "a","an","the","of","in","for","and","or","to","with","on","at","by","from","this","that","which",
]);

let simulation = null;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const keyword = kwEl.value.trim();
  if (!keyword) { kwEl.focus(); return; }
  const rows = Number(rowsEl.value) || 30;
  const source = sourceEl.value;

  graphEl.innerHTML = `<div class="h-full flex items-center justify-center"><div id="skel-g" class="w-64"></div></div>`;
  showSkeleton("#skel-g", 6);
  kwTable.innerHTML = `<div id="skel-t"></div>`;
  showSkeleton("#skel-t", 5);
  statNodes.textContent = statLinks.textContent = statDocs.textContent = "—";
  btnReset.classList.add("hidden");
  errorsEl.classList.add("hidden");
  if (simulation) { simulation.stop(); simulation = null; }

  try {
    const data = await apiPost("/api/search", { keyword, rows });
    const items = data[source]?.items || [];
    statDocs.textContent = fmt(items.length);

    const freq = buildFrequency(items, source);
    const { nodes, links } = buildGraph(freq);

    statNodes.textContent = fmt(nodes.length);
    statLinks.textContent = fmt(links.length);

    renderGraph(nodes, links);
    renderKeywordTable(freq);
    renderErrors(data.errors || []);
  } catch (err) {
    graphEl.innerHTML = `<div class="h-full flex items-center justify-center text-red-300 text-sm">${escapeHtml(err.message || "오류")}</div>`;
    toast(err.message || "실패", "error");
  }
});

btnReset.addEventListener("click", () => {
  if (simulation) simulation.alpha(0.5).restart();
});

/** Extract words from items based on source type */
function buildFrequency(items, source) {
  const freq = new Map();
  const cooc = new Map(); // "a||b" -> count

  for (const item of items) {
    const words = extractWords(item, source);
    const unique = [...new Set(words)];

    for (const w of unique) {
      freq.set(w, (freq.get(w) || 0) + 1);
    }
    // co-occurrence pairs
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        const key = [unique[i], unique[j]].sort().join("||");
        cooc.set(key, (cooc.get(key) || 0) + 1);
      }
    }
  }
  return { freq, cooc };
}

function extractWords(item, source) {
  let text = "";
  if (source === "papers" || source === "reports") {
    text = [item.title, item.abstract].filter(Boolean).join(" ");
  } else if (source === "patents") {
    text = [item.title, item.abstract].filter(Boolean).join(" ");
  } else {
    // projects
    text = [item.title, item.abstract, (item.keywords || []).join(" ")].filter(Boolean).join(" ");
  }
  return tokenize(text);
}

function tokenize(text) {
  if (!text) return [];
  return text
    .replace(/["""''「」『』【】〔〕（）()\[\]{}<>!?.,;:·\-\/\\|@#$%^&*+=~`]/g, " ")
    .split(/\s+/)
    .map(w => w.trim().toLowerCase())
    .filter(w => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

function buildGraph({ freq, cooc }, topN = 40, minCooc = 2) {
  // Top-N words by frequency
  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([id, count]) => ({ id, count }));

  const topSet = new Set(top.map(n => n.id));

  const links = [...cooc.entries()]
    .filter(([key, val]) => {
      if (val < minCooc) return false;
      const [a, b] = key.split("||");
      return topSet.has(a) && topSet.has(b);
    })
    .map(([key, val]) => {
      const [source, target] = key.split("||");
      return { source, target, value: val };
    });

  return { nodes: top, links };
}

function renderGraph(nodes, links) {
  if (!nodes.length) {
    graphEl.innerHTML = `<div class="h-full flex items-center justify-center text-bone-300 text-sm">추출된 키워드가 없습니다.</div>`;
    return;
  }

  graphEl.innerHTML = "";
  const W = graphEl.clientWidth || 800;
  const H = graphEl.clientHeight || 520;

  const svg = d3.select(graphEl)
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .style("background", "transparent");

  const g = svg.append("g");

  // Zoom
  svg.call(d3.zoom().scaleExtent([0.3, 4]).on("zoom", (event) => {
    g.attr("transform", event.transform);
  }));

  const maxCount = d3.max(nodes, d => d.count) || 1;
  const rScale = d3.scaleSqrt().domain([1, maxCount]).range([5, 22]);
  const maxVal = d3.max(links, d => d.value) || 1;
  const wScale = d3.scaleLinear().domain([1, maxVal]).range([0.5, 4]);

  simulation = d3.forceSimulation(nodes)
    .force("link", d3.forceLink(links).id(d => d.id).distance(80).strength(0.4))
    .force("charge", d3.forceManyBody().strength(-180))
    .force("center", d3.forceCenter(W / 2, H / 2))
    .force("collision", d3.forceCollide().radius(d => rScale(d.count) + 6));

  const link = g.append("g")
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("stroke", "rgba(200,179,119,0.25)")
    .attr("stroke-width", d => wScale(d.value));

  const node = g.append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .call(d3.drag()
      .on("start", (event, d) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x; d.fy = d.y;
      })
      .on("drag", (event, d) => { d.fx = event.x; d.fy = event.y; })
      .on("end", (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null; d.fy = null;
      })
    );

  node.append("circle")
    .attr("r", d => rScale(d.count))
    .attr("fill", d => `rgba(200,179,119,${0.15 + (d.count / maxCount) * 0.45})`)
    .attr("stroke", "rgba(200,179,119,0.5)")
    .attr("stroke-width", 1.5);

  node.append("text")
    .text(d => d.id)
    .attr("text-anchor", "middle")
    .attr("dominant-baseline", "middle")
    .attr("font-size", d => Math.max(9, rScale(d.count) * 0.72))
    .attr("fill", "#e9e9e5")
    .attr("font-family", "inherit")
    .style("pointer-events", "none");

  node.append("title").text(d => `${d.id} (${d.count}회)`);

  simulation.on("tick", () => {
    link
      .attr("x1", d => d.source.x).attr("y1", d => d.source.y)
      .attr("x2", d => d.target.x).attr("y2", d => d.target.y);
    node.attr("transform", d => `translate(${d.x},${d.y})`);
  });

  btnReset.classList.remove("hidden");
}

function renderKeywordTable({ freq }) {
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  if (!top.length) { kwTable.innerHTML = ""; return; }
  const maxF = top[0][1];
  kwTable.innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
      ${top.map(([word, count], i) => `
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
