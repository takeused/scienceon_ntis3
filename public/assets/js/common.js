// Shared frontend helpers — no build step, no framework.

/** POST JSON to /api/* and return parsed JSON. Throws on non-2xx. */
export async function apiPost(path, body, { timeoutMs = 30000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || res.statusText || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

/** GET /api/* with query params. */
export async function apiGet(path, params = {}, { timeoutMs = 30000 } = {}) {
  const url = new URL(path, window.location.origin);
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || res.statusText || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

/** Format an integer with thousands separators (Korean locale). */
export function fmt(n) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return new Intl.NumberFormat("ko-KR").format(Number(n));
}

/** Format Korean currency in 만원/억원 buckets. */
export function fmtKrw(n) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  const v = Number(n);
  if (v >= 1e8) return `${(v / 1e8).toFixed(1)}억원`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(0)}만원`;
  return `${v.toLocaleString("ko-KR")}원`;
}

/** Show a toast at the bottom-right. Auto-dismisses. */
export function toast(message, kind = "info") {
  let host = document.getElementById("toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "toast-host";
    host.className = "fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  const tone =
    kind === "error"
      ? "border-red-500/40 bg-red-950/80 text-red-100"
      : kind === "success"
      ? "border-emerald-500/40 bg-emerald-950/80 text-emerald-100"
      : "border-white/15 bg-ink-800/90 text-bone-100";
  el.className = `pointer-events-auto rounded-xl border ${tone} px-5 py-3 text-sm shadow-2xl shadow-black/40 backdrop-blur-md animate-fade-up max-w-sm`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity 0.4s ease-out";
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 400);
  }, 4000);
}

/** Render a skeleton loader inside a target element. */
export function showSkeleton(target, lines = 5) {
  const el = typeof target === "string" ? document.querySelector(target) : target;
  if (!el) return;
  el.innerHTML = Array.from({ length: lines })
    .map(
      () =>
        `<div class="h-4 rounded-md bg-gradient-to-r from-white/[0.04] via-white/[0.09] to-white/[0.04] [background-size:200%_100%] animate-shimmer mb-3"></div>`,
    )
    .join("");
}

/** Initialise the global mobile-nav toggle. Idempotent. */
export function initNav() {
  const btn = document.getElementById("nav-toggle");
  const menu = document.getElementById("nav-menu");
  if (!btn || !menu) return;
  btn.addEventListener("click", () => {
    const open = menu.classList.toggle("hidden");
    btn.setAttribute("aria-expanded", String(!open));
  });
}

/** Mark the current nav link as active. */
export function highlightNav() {
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  document.querySelectorAll("[data-nav-link]").forEach((a) => {
    const href = a.getAttribute("href")?.replace(/\.html$/, "") || "";
    const normalized = href === "/index" ? "/" : href;
    if (normalized === path || (normalized !== "/" && path.startsWith(normalized))) {
      a.classList.add("text-accent");
      a.classList.remove("text-bone-200");
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initNav();
  highlightNav();
});
