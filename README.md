# ScienceON·NTIS R&D 분석 웹서비스

국립재난안전연구원 내부팀(~5명)이 신규 R&D 사업 기획 시 ScienceON·NTIS 공공 API를 활용해 근거 조사·분석을 자동화하기 위한 사내용 웹서비스입니다.

자세한 사양은 [`planning.md`](./planning.md)를 참고하세요.

---

## V1 범위 (8개 모듈 중 3개)

| 모듈 | 라우트 | 데이터 소스 |
|------|------|-----------|
| 통합검색 | `POST /api/search` | ScienceON 논문/특허/보고서 + NTIS 과제 |
| 투자추이 | `GET /api/investment` | NTIS 과제검색 → 연도/부처 집계 |
| 기술동향 | `GET /api/trend` | ScienceON 논문/특허 연도별 카운트 |

V2(부처별 현황, 중복과제, 키워드 네트워크, 워드클라우드, 보고서 자동생성)는 별도 일정으로 진행 예정.

---

## 기술 스택

- **호스팅**: Cloudflare Pages + Pages Functions (= Workers)
- **프론트엔드**: 정적 HTML + Tailwind CSS (CLI 빌드) + Chart.js (CDN) + Iconify Solar (CDN)
- **백엔드**: TypeScript Pages Functions, Web Crypto API, fast-xml-parser
- **폰트**: Pretendard Variable (jsdelivr CDN)
- **디자인**: Vantablack Luxe 톤 (Supanova taste-skill 가이드)

---

## 로컬 개발

### 사전 준비

- Node.js ≥ 20
- ScienceON Client ID / API Key / MAC Address (https://scienceon.kisti.re.kr)
- NTIS API 인증키 (https://www.ntis.go.kr/rndopen/api/mng/apiMain.do)

### 셋업

```bash
npm install
cp .env.example .dev.vars
# .dev.vars 파일을 열어 실제 키 값을 채워 넣으세요.
```

> `.dev.vars`는 `wrangler pages dev`가 자동으로 환경변수로 주입합니다. `.gitignore`에 포함되어 커밋되지 않습니다.

### 개발 서버

```bash
# CSS watch (별도 터미널)
npm run dev:css

# Pages dev 서버 (한 번 빌드한 뒤 wrangler 실행)
npm run dev
```

서버 실행 후:

- 사이트: http://localhost:8788
- Health: `curl http://localhost:8788/api/health`
- 통합검색: `curl -X POST http://localhost:8788/api/search -H 'content-type: application/json' -d '{"keyword":"재난안전"}'`

---

## Cloudflare Pages 배포

### 1. GitHub 연결 (권장)

1. Cloudflare 대시보드 → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**
2. `takeused/scienceon_ntis3` 저장소 선택
3. 빌드 설정:
   - **Framework preset**: None
   - **Build command**: `npm run build:css`
   - **Build output directory**: `public`
4. **Environment variables** (Production + Preview 동일하게):
   - `SCIENCEON_CLIENT_ID`
   - `SCIENCEON_API_KEY`
   - `SCIENCEON_MAC_ADDRESS`
   - `NTIS_API_KEY`
   - (선택) `SCIENCEON_ACCESS_TOKEN` — AES 자동 발급이 막힐 때만
   모두 **Encrypt** 토글을 켜세요.
5. **Save and Deploy**

### 2. Wrangler CLI로 직접 배포 (대안)

```bash
npx wrangler login
npm run deploy
```

### 인증 (선택)

5명 내부 사용자만 접근 가능하도록 **Cloudflare Access**(Zero Trust) 사용을 권장합니다. 코드 변경 없이 대시보드에서 정책만 추가합니다.

1. Zero Trust → Access → Applications → Add an application → Self-hosted
2. Application domain: `scienceon-ntis3.pages.dev` (또는 커스텀 도메인)
3. Policy: Email 화이트리스트 (5명)

---

## 디렉토리 구조

```
.
├── public/                 # 정적 자산 (Pages 배포 출력 디렉토리)
│   ├── index.html          # 랜딩
│   ├── search.html         # 통합검색
│   ├── investment.html     # 투자추이
│   ├── trend.html          # 기술동향
│   └── assets/{css,js}
├── functions/              # Cloudflare Pages Functions (= Workers)
│   ├── api/                # /api/* 라우트 핸들러
│   └── _lib/               # 공통 모듈 (ScienceON·NTIS 클라이언트 등)
├── src/styles/input.css    # Tailwind 소스
├── tailwind.config.js
├── wrangler.toml
├── planning.md             # 원본 사양 보고서
└── README.md
```

---

## 보안

- API 키는 절대 클라이언트(브라우저)에서 직접 사용하지 않습니다. 모든 외부 호출은 `functions/api/*`를 경유합니다.
- `.env`, `.env.*`, `.dev.vars`는 `.gitignore`에 포함되어 있습니다.
- 배포 환경의 환경변수는 Cloudflare Pages의 Encrypted Secret으로 등록합니다.

---

## 라이선스

내부 사용용 (Internal use only).
