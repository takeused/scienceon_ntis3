/**
 * NTIS 프록시 서버 — Windows PC에서 실행
 *
 * Cloudflare Pages Functions → 이 서버(1.252.84.41:8080) → NTIS API
 *
 * 실행:
 *   node server.js
 *   또는
 *   PROXY_SECRET=my-secret node server.js
 *
 * 환경변수:
 *   PORT          리슨 포트 (기본값: 8080)
 *   PROXY_SECRET  인증 시크릿. Cloudflare 환경변수 NTIS_PROXY_SECRET과 동일하게 설정
 *
 * 라우터/방화벽 설정 필요:
 *   - 공유기에서 TCP 8080 → 이 PC의 내부 IP 포트포워딩
 *   - Windows 방화벽 인바운드 규칙에서 8080 허용
 */

const http = require("http");

const PORT = Number(process.env.PORT) || 8080;
const SECRET = process.env.PROXY_SECRET || "";

/** 이 프록시가 중계를 허용하는 URL 접두사 */
const ALLOWED_PREFIXES = [
  "https://www.ntis.go.kr/rndopen/openApi/",
  "https://apigateway.kisti.re.kr/",
];

const server = http.createServer(async (req, res) => {
  // 모든 응답에 CORS 허용 (Cloudflare 요청 수락)
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "X-Proxy-Secret");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  let reqUrl;
  try {
    reqUrl = new URL(req.url, `http://localhost:${PORT}`);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request: invalid URL");
    return;
  }

  // /health 엔드포인트 — 인증 없이 접근 가능 (모니터링용)
  if (reqUrl.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", ts: new Date().toISOString() }));
    return;
  }

  // 인증 검사 (/health 제외)
  if (SECRET && req.headers["x-proxy-secret"] !== SECRET) {
    res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Unauthorized");
    console.warn(`[${new Date().toISOString()}] 401 Unauthorized from ${req.socket.remoteAddress}`);
    return;
  }

  if (reqUrl.pathname !== "/proxy") {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found. Use /proxy?url=<NTIS_URL> or /health");
    return;
  }

  const target = reqUrl.searchParams.get("url");
  if (!target) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Missing ?url= parameter");
    return;
  }

  // 보안: NTIS URL만 허용
  if (!ALLOWED_PREFIXES.some((p) => target.startsWith(p))) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden: only NTIS openApi URLs are allowed");
    console.warn(`[${new Date().toISOString()}] 403 Forbidden target: ${target}`);
    return;
  }

  try {
    const upstream = await fetch(target, {
      signal: AbortSignal.timeout(15000),
    });
    const body = await upstream.text();
    const ct = upstream.headers.get("content-type") || "application/xml; charset=utf-8";

    console.log(`[${new Date().toISOString()}] ${upstream.status} ${target.slice(0, 80)}`);
    res.writeHead(upstream.status, { "Content-Type": ct });
    res.end(body);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] 502 Error fetching ${target}:`, err.message);
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Gateway: " + err.message);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`NTIS 프록시 서버 시작 — http://0.0.0.0:${PORT}`);
  console.log(`헬스체크: http://1.252.84.41:${PORT}/health`);
  console.log(`SECRET 설정: ${SECRET ? "YES" : "NO (PROXY_SECRET 환경변수를 설정하세요)"}`);
});
