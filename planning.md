# ScienceON·NTIS API 기반 R&D 기획분석 웹서비스 구축을 위한 종합 조사 보고서

국립재난안전연구원 내부 팀(5명 이내)이 신규사업 R&D 기획 시 근거자료 조사 및 분석을 자동화하기 위한 웹서비스를 구축하려면, **ScienceON의 21개 API(1.87억 건 데이터)**와 **NTIS의 8개 API(1.42억 건 데이터)**를 결합하고, Python 경량 프레임워크로 통합검색·투자추이·중복과제 탐색·기술동향 시각화·보고서 자동생성 기능을 구현하는 것이 핵심이다. 두 플랫폼 모두 KISTI가 운영하며 공통 API 키 체계를 가지고 있어 통합 연동이 비교적 수월하며, 최근 출시된 **KISTI MCP 서버**(GitHub: ansua79/kisti-mcp)가 ScienceON+NTIS 통합 연동의 레퍼런스 구현을 제공한다. 본 보고서는 API 상세 사양, 프레임워크 비교, 기능 설계, 시스템 아키텍처를 종합적으로 다룬다.

---

## 1. ScienceON API: 21개 서비스와 1.87억 건의 과학기술 데이터

### API 게이트웨이 구조

ScienceON은 KISTI가 운영하는 과학기술 정보 통합 플랫폼으로, 모든 API가 **단일 엔드포인트**를 공유하는 게이트웨이 구조를 채택한다.

| 항목 | 내용 |
|------|------|
| **기본 엔드포인트** | `https://apigateway.kisti.re.kr/openapicall.do` |
| **API 게이트웨이 포털** | https://scienceon.kisti.re.kr/apigateway/api/main/mainForm.do |
| **가이드 문서** | https://scienceon.kisti.re.kr/apigateway/api/way/guide.do |
| **응답 형식** | XML (기본) |
| **데이터 규모** | 약 **1.87억 건** (논문 1.378억, 특허 4,860만, 보고서 44.5만, 동향 3.09만, 연구자/기관 96만) |

각 API는 `target`과 `action` 파라미터 조합으로 구분된다. 모든 요청에 공통적으로 `client_id`(64자 영숫자)와 `token`(인증토큰)이 필수이며, `searchQuery`는 `{"fieldCode":"searchTerm"}` 형태의 JSON을 URI 인코딩하여 전달한다. 페이지당 최대 **100건**(rowCount), 전체 조회 한계는 **curPage × rowCount < 10,000건**이다.

### 주요 API 전체 목록

**핵심 검색/상세 API (target별 정리):**

| target | 분류 | search API | browse API | 데이터 규모 | 비고 |
|--------|------|-----------|-----------|------------|------|
| `ARTI` | 논문 | 논문 검색 | 논문 상세보기 | 1.378억 건 | SCI(E) 99.7%, SCOPUS 69.7%, KCI 99% 수록 |
| `PATENT` | 특허 | 특허 검색 | 특허 상세보기 | 4,860만 건 | 한국(1948~), 미국·일본·유럽·국제 |
| `REPORT` | 보고서 | 보고서 검색 | 보고서 상세보기 | 44.5만 건 | 국가R&D 연구보고서, 정책분석보고서 |
| `AUTHOR` | 저자전거 | 저자전거 검색 | 저자전거 상세보기 | 293만 건 | 저자명 식별 및 연결 |
| `RESRCH` | 연구자 | 연구자 검색 | 연구자 상세보기 | 96만 건 | 소속기관, 연구실적 포함 |
| `ATT` | 동향 | 동향/과학향기 검색 | — | 3.7만 건 | 과학기술 동향 콘텐츠 |
| `PTPM` | 과기뉴스 | 금주의 과학기술뉴스 | — | — | 주간·월간 큐레이션 |
| `KACADEMY` | 영재학교 | 한국과학영재학교 | — | — | 교육 콘텐츠 |

**부가 서비스 API:**

- **링크리졸버 API**: 논문 원문 링크 해석
- **권호TOC 목차보기 API**: 저널 권호별 목차 조회
- **인용/피인용 특허 조회 API**: 특허 인용 관계 분석
- **TREND API**: 최신 과학기술 토픽 및 관련 콘텐츠
- **추천 Browse API**: 연관 콘텐츠 추천
- **연구기관 검색 API**: 연구기관 정보 검색
- **저널 검색 API**: ScienceON 수록 저널 정보
- **stOAI 서비스**: OAI-PMH 프로토콜 기반 메타데이터 수확(벌크 수집용)

### 논문 검색 API 상세 (대표 예시)

```
GET https://apigateway.kisti.re.kr/openapicall.do
  ?client_id=[CLIENT_ID]
  &token=[TOKEN]
  &version=1.0
  &action=search
  &target=ARTI
  &searchQuery={"BI":"재난안전"}
  &curPage=1
  &rowCount=10
  &sortField=pyear
```

**검색 필드 코드**: `BI`(전체), `TI`(제목), `AU`(저자), `AB`(초록), `JN`(저널명), `PY`(출판연도), `KW`(키워드), `PB`(발행처), `IS`(ISSN), `CN`(콘텐츠번호)

**응답 필드**: CN, DBCode, Title, Abstract, Author, JournalName, Publisher, PublYear, ISSN, DOI, FulltextFlag, ContentURL 등

특허 검색은 추가로 `PA`(출원인), `AN`(출원번호), `IC`(IPC 분류), `IN`(발명자) 등 **20개 이상 검색 필드**를 지원하며, 한국·미국·일본·유럽 특허를 국가별로 구분 검색할 수 있다.

### API 키 발급 절차

ScienceON API 키 발급은 **4단계**로 진행된다. 먼저 ScienceON 회원가입 후 API 게이트웨이 포털에서 인증키를 신청하면, 관리자 승인 후 **Client ID**, **API Key**, **MAC Address** 3종의 인증정보를 받는다. 이후 토큰 발급 엔드포인트에서 Access Token을 생성하여 실제 API 호출에 사용한다. 토큰은 만료 기한이 있으며 갱신이 가능하다. KISTI MCP 프로젝트 분석 결과, 토큰 생성 시 **PyCryptodome 기반 AES 암호화**가 사용되는 것으로 확인된다. 명시적인 일일 호출 제한은 공개되지 않으나, 대량 자동 수집으로 시스템 과부하 발생 시 이용이 제한될 수 있다.

---

## 2. NTIS API: 국가R&D 과제정보의 핵심 데이터 소스

### 제공 API 목록과 접근 체계

NTIS(국가과학기술지식정보서비스)는 과학기술정보통신부 소관, KISTI 운영으로 **120개 이상 정부 부처·기관**의 R&D 정보를 통합한다. API 포털 주소는 `https://www.ntis.go.kr/rndopen/api/mng/apiMain.do`이다.

| API명 | 대상 | 등록일 | 핵심 기능 |
|--------|------|--------|----------|
| **국가R&D 과제검색 서비스 (대국민용)** | 일반 | 2021.02.09 | 키워드·연도·부처별 과제 메타정보 검색 |
| **국가R&D 과제검색 서비스 (기관용)** | 전문기관 | — | 상세 필드 포함 확장 검색 |
| **국가R&D 성과검색 서비스 (대국민용)** | 일반 | — | 논문·특허·보고서·장비 성과 검색 |
| **국가R&D 성과검색 서비스 (기관용)** | 전문기관 | — | 성과 확장 검색 |
| **수행기관 정보 서비스** | 전문기관 | — | 연구수행기관 상세정보 |
| **과학기술표준분류 추천 서비스** | 전문기관 | 2019.12.31 | AI 기반 분류코드 추천 (초록 128바이트 이상 필요) |
| **이슈키워드 서비스** | 전체 | — | 최신 과학기술 이슈 키워드·R&D 동향 |
| **연관콘텐츠 추천 서비스** | 전체 | 2023.11.27 | AI 기반 유사과제·논문·특허·보고서 추천 |

**대국민용 vs 기관용**: 국립재난안전연구원은 정부출연(연) 소속으로 **기관용 API** 신청이 가능할 수 있으며, 기관용은 더 많은 응답 필드를 제공한다.

### 과제검색 API 상세 사양

**요청 형식** (REST/GET):

| 파라미터 | 필수 | 설명 |
|---------|------|------|
| `ServiceKey` | ✅ | URL 인코딩된 API 인증키 |
| `pageNo` | 선택 | 페이지 번호 (기본: 1) |
| `numOfRows` | 선택 | 페이지당 결과 수 |
| `keyword` | 선택 | 검색 키워드 |
| 연도/부처/기관 등 | 선택 | 과제수행연도, 주관부처, 수행기관, 연구책임자 등 |

**주요 응답 필드**:

- **과제식별**: NTIS과제번호, 과제고유번호, 세부과제번호
- **기본정보**: 과제명, 사업명, 부처명, 수행기관, 기관구분
- **인력정보**: 과제책임자(PI)
- **재정정보**: 연구비(정부출연금, 기관부담금)
- **기간정보**: 과제수행기간, 과제수행연도
- **내용정보**: 연구초록, 연구파급효과, 키워드
- **분류정보**: 과학기술표준분류, 6T 분류

**응답 형식**: XML 기본, 일부 서비스 JSON 지원(`dataType=JSON`)

### API 키 발급과 데이터 공개 시점

NTIS API 키는 NTIS OpenAPI 포털에서 회원가입 후 활용신청으로 발급받으며, 공공데이터포털(data.go.kr, 데이터셋 번호 15077315)을 통해서도 신청이 가능하나 실제 키 발급은 NTIS 포털로 연결된다. 호출 제한은 개발계정 기준 일 **1,000~10,000건**이며, 활용사례 등록을 통해 운영계정으로 전환 시 확대 가능하다.

중요한 점으로, **당해연도 과제정보는 다음해 11월에 공개**되고, **성과정보는 2년 후 2월에 공개**된다(예: 2024년 과제 → 2025년 11월, 2024년 성과 → 2026년 2월). 보안과제 및 국방 비밀과제는 검색 결과에서 제외된다.

### NTIS AI 유사과제 검색의 전략적 활용

중복과제 탐색에서 가장 주목할 기능은 NTIS가 자체 제공하는 **AI 유사과제 검색 서비스**다. 과제번호를 입력하면 AI가 유사도 점수와 함께 관련 과제·논문·특허·보고서를 추천한다. 이를 별도 구현 전에 우선 활용하면 개발 비용을 크게 절감할 수 있다. 보조적으로 키워드 기반 TF-IDF 코사인 유사도를 자체 구현하여 커스터마이징할 수 있다.

---

## 3. Python 경량 프레임워크 비교: Panel이 최적, Streamlit이 차선

R&D 기획분석 도구의 핵심 요구사항은 **데이터 테이블(검색결과 표시)**, **시각화(트렌드 차트, 워드클라우드)**, **복합 검색 UI**, **보고서 생성**, **소수 사용자 인증**이다. 이 기준으로 Streamlit, Gradio, NiceGUI, Panel 4개 프레임워크를 비교했다.

### 종합 비교 매트릭스

| 평가 기준 | Streamlit | Gradio | NiceGUI | **Panel** |
|-----------|-----------|--------|---------|-----------|
| 데이터 테이블 | ★★★ | ★★ | ★★★★ | **★★★★★** |
| 시각화 | ★★★★ | ★★★ | ★★★★ | **★★★★★** |
| 검색 UI | ★★★★ | ★★ | **★★★★★** | ★★★★ |
| 보고서 생성 | ★★ | ★ | ★★★ | ★★★ |
| 세션/캐싱 | ★★★★ | ★★★ | **★★★★★** | ★★★★ |
| 배포 용이성 | **★★★★★** | ★★★★ | ★★★★ | **★★★★★** |
| 학습 곡선 | **★★★★★** | ★★★★ | ★★★ | ★★★ |
| UI 커스터마이징 | ★★ | ★★★ | **★★★★★** | ★★★★ |
| 동시사용자 성능 | ★★★ | ★★★ | ★★★★ | **★★★★★** |
| 한국어 지원 | ★★★ | ★★★ | **★★★★★** | ★★★★ |
| 커뮤니티/생태계 | **★★★★★** | ★★★★ | ★★★ | ★★★★ |
| 인증 | ★★★★ | ★★ | ★★★ | **★★★★★** |

### 🥇 1순위 추천: Panel

**Panel**은 HoloViz 생태계의 핵심 프레임워크로, 이 프로젝트의 용도에 가장 잘 맞는다. **Tabulator 기반 데이터 테이블**이 최대 강점으로, 200행 초과 시 로컬 페이지네이션, 10,000행 초과 시 서버사이드 페이지네이션이 자동 활성화된다. 정렬·필터링·CSV/JSON 다운로드가 내장되어 있어 검색 결과 표시에 최적이다. 인증도 `--basic-auth credentials.json` 한 줄로 사용자명/비밀번호 인증을 코드 변경 없이 적용할 수 있으며, OAuth2(Google, GitHub, Azure AD)까지 CLI 플래그만으로 지원한다. Bokeh/Tornado 백엔드로 동시 사용자 처리 성능이 우수하고, `--num-procs` 플래그로 멀티프로세스 서빙이 가능하다.

```bash
# Panel 배포: 인증 포함 원라인 실행
panel serve app.py --address=0.0.0.0 --port=8080 \
  --basic-auth credentials.json --cookie-secret=secret-key --num-procs=2
```

### 🥈 2순위: NiceGUI

UI 완성도가 최우선이라면 **NiceGUI**가 대안이다. Quasar UI 컴포넌트 기반으로 가장 풍부한 위젯 세트(자동완성, 칩스 멀티셀렉트, 날짜선택기 등)를 제공하며, **ECharts 네이티브 통합**으로 워드클라우드·트리맵을 별도 라이브러리 없이 구현 가능하다. `app.storage.user`로 사용자별 세션 관리가 가장 직관적이다. 다만 커뮤니티 규모가 작고(GitHub ★10K) 학습 곡선이 있다.

### 🥉 3순위: Streamlit

**개발 속도 최우선** 시 선택한다. 학습 곡선이 가장 낮고 커뮤니티(GitHub ★37K)가 가장 크다. `st.cache_data` 데코레이터로 API 응답 캐싱이 간편하고, `streamlit-authenticator`로 간단한 인증을 구현할 수 있다. 단, **스크립트 전체 재실행 모델** 때문에 복잡한 워크플로에서 성능이 저하되고, 내장 페이지네이션이 없어 대량 검색 결과 표시에 추가 구현이 필요하다. 빠른 MVP 개발 후 요구사항 확인용으로 시작하기에는 적합하다.

### ❌ 비추천: Gradio

Gradio는 ML 모델 데모에 특화된 프레임워크로, **날짜 선택기 미제공**, 약한 데이터 테이블, 단일 페이지 중심 설계 등 R&D 데이터 검색·분석 도구에는 근본적으로 부적합하다.

---

## 4. 웹서비스 핵심 기능 8개 모듈 설계

R&D 신규사업 기획에 필요한 기능을 **8개 독립 모듈**로 설계한다. 각 모듈은 웹 애플리케이션의 개별 페이지로 구현된다.

### 기능 모듈 구성

**모듈 1: 통합검색** — 단일 검색창에서 ScienceON(논문·특허·보고서)과 NTIS(과제)를 동시 쿼리하고, 결과를 유형별 탭으로 분리 표시한다. 유형별 건수 뱃지와 연도·부처·분야별 패싯 필터를 제공한다.

**모듈 2: 투자추이 분석** — NTIS 과제정보에서 연도별·부처별 R&D 예산을 집계하여 Plotly 라인/바 차트로 시각화한다. 정부출연금과 기관부담금을 구분하고, 기초·응용·개발 연구단계별 투자 비중을 분석한다.

**모듈 3: 부처별 현황** — 트리맵 또는 선버스트 차트로 어떤 부처(과기정통부, 행안부, 산업부 등)가 어떤 분야에 투자하는지 시각화한다. 특히 **재난안전 분야**를 필터링하여 관련 부처의 투자 현황을 집중 분석한다.

**모듈 4: 중복과제 탐색** — NTIS AI 유사과제 API를 1차로 활용하고, 보조적으로 kiwipiepy 형태소 분석 → TF-IDF 벡터화 → 코사인 유사도 계산을 수행한다. 유사도 매트릭스 히트맵과 중복 과제 목록을 표시한다.

**모듈 5: 기술동향 분석** — 키워드별 연도별 논문·특허 발행 건수를 인터랙티브 라인 차트로 표시한다. 복수 키워드 비교가 가능하며, ScienceON 동향 API의 트렌드 콘텐츠를 보충 자료로 연동한다.

**모듈 6: 키워드 네트워크** — 검색 결과 초록에서 kiwipiepy로 명사를 추출하고, 동시출현(co-occurrence) 네트워크를 networkx로 구축한 후 pyvis 또는 Plotly 네트워크 그래프로 시각화한다. 연구 클러스터와 신규 토픽을 식별한다.

**모듈 7: 워드클라우드** — 통합검색 결과의 초록·키워드에서 한국어 명사를 추출하여 워드클라우드를 생성한다. NanumGothic 폰트 필수, 마스크 이미지(한반도 모양 등) 지원이 가능하다.

**모듈 8: 보고서 자동생성** — 앞선 분석 결과를 종합하여 python-docx로 .docx 형식의 R&D 기획분석 보고서를 자동 생성한다. 검색 요약, 트렌드 차트(이미지 삽입), 키워드 분석, 유사과제 목록, 투자추이를 포함한다.

---

## 5. 시스템 아키텍처: 레이어드 파사드 패턴과 경량 데이터 파이프라인

### 전체 아키텍처

```
┌──────────────────────────────────────────────────────┐
│                   Web UI Layer (Panel/Streamlit)      │
│   통합검색 │ 투자추이 │ 부처현황 │ 중복과제 │ 기술동향 등   │
├──────────────────────────────────────────────────────┤
│                   Service Layer (비즈니스 로직)         │
│   SearchService │ TrendService │ DuplicateDetectService│
├──────────────────────────────────────────────────────┤
│                   API Client Layer (Repository)       │
│   ScienceONClient          │      NTISClient          │
├──────────────────────────────────────────────────────┤
│                   Cache Layer                         │
│   diskcache (TTL 기반) + SQLite (영구 저장)            │
├──────────────────────────────────────────────────────┤
│                   HTTP Layer                          │
│   httpx (sync/async) + httpx-retries (재시도)         │
└──────────────────────────────────────────────────────┘
```

### API 클라이언트 설계 패턴

**httpx**를 HTTP 클라이언트로 채택한다(requests 대비 네이티브 async 지원, HTTP/2 지원). 각 정부 API를 Facade 패턴으로 래핑하여 상위 레이어에 통일된 인터페이스를 제공한다.

```python
class ScienceONClient:
    BASE_URL = "https://apigateway.kisti.re.kr/openapicall.do"
    
    async def search_papers(self, keyword: str, page: int = 1) -> list[Paper]:
        params = {"target": "ARTI", "action": "search",
                  "searchQuery": json.dumps({"BI": keyword}), ...}
        ...

    async def search_patents(self, keyword: str) -> list[Patent]: ...
    async def search_reports(self, keyword: str) -> list[Report]: ...

class NTISClient:
    async def search_projects(self, keyword: str) -> list[RDProject]: ...
    async def get_similar_projects(self, project_id: str) -> list[RDProject]: ...
```

**재시도 로직**: `httpx-retries` 라이브러리로 지수 백오프(backoff_factor=0.5, total=3)를 적용한다. 정부 API는 간헐적 타임아웃이 발생할 수 있으므로, `asyncio.Semaphore`로 동시 요청을 5~10건으로 제한한다.

### 데이터 파이프라인

```
API 호출(httpx) → XML 파싱(lxml/ElementTree) → 데이터 검증(Pydantic)
→ DataFrame 변환(pandas) → 캐시 저장(diskcache, TTL 1시간)
→ 영구 저장(SQLite) → 시각화(Plotly) → 보고서 생성(python-docx)
```

**캐싱 전략**: diskcache를 사용하여 API 응답을 파일 기반으로 캐싱한다(500MB 상한, TTL 1시간). Redis 같은 별도 서버가 불필요하여 단일 컨테이너 배포가 가능하다. SQLite는 검색 이력, 사용자 설정, 분석 결과를 영구 저장하는 용도로 사용하며, 5명 동시 읽기에 충분한 성능을 제공한다.

### 핵심 라이브러리 스택

| 레이어 | 라이브러리 | 버전 | 선택 이유 |
|--------|-----------|------|----------|
| HTTP 클라이언트 | httpx[http2] | ≥0.27 | async + HTTP/2 + requests 호환 |
| XML 파싱 | lxml | ≥5.0 | 최고 속도, XPath 지원 |
| 데이터 검증 | pydantic | ≥2.0 | 타입 안전, Settings 관리 |
| 데이터 처리 | pandas | ≥2.2 | 정부 데이터 표형 처리 최적 |
| 캐싱 | diskcache | ≥5.6 | 서버 불필요, TTL 지원, 영구 |
| 시각화 | plotly | ≥5.20 | 인터랙티브, Streamlit/Panel 통합 |
| 워드클라우드 | wordcloud | ≥1.9 | font_path로 한국어 지원 |
| **한국어 NLP** | **kiwipiepy** | **≥0.22** | **Java 의존성 없음**, 순수 pip 설치, Mecab급 속도 |
| 보고서(.docx) | python-docx | ≥1.1 | 표·이미지 삽입 지원 |
| 보고서(.pdf) | fpdf2 | ≥2.7 | 경량 PDF, 한글 폰트 지원 |
| 네트워크 분석 | networkx | ≥3.2 | 키워드 동시출현 네트워크 |
| 네트워크 시각화 | pyvis | ≥0.3 | 인터랙티브 네트워크 그래프 |
| 웹 프레임워크 | panel 또는 streamlit | ≥1.38 | 위 비교 결과 기반 선택 |

**한국어 NLP에서 kiwipiepy를 KoNLPy 대신 선택하는 이유**는 결정적이다. KoNLPy는 **JDK 8+ 설치가 필수**여서 Docker 이미지가 복잡해지고 빌드 시간이 길어지는 반면, kiwipiepy는 **순수 C++ 바인딩으로 `pip install kiwipiepy` 한 줄**이면 된다. 속도도 Mecab급이며, 불규칙 텍스트 처리(normalize_coda), 내장 불용어 사전, 멀티스레드 배치 처리를 지원한다.

### 보안 및 API 키 관리

```python
# .env (Git에서 제외)
SCIENCEON_CLIENT_ID=your_64char_id
SCIENCEON_API_KEY=your_key
SCIENCEON_MAC_ADDRESS=your_mac
NTIS_API_KEY=your_ntis_key
APP_SECRET_KEY=your_app_secret

# config.py — Pydantic Settings로 타입 안전하게 로딩
from pydantic_settings import BaseSettings
class Settings(BaseSettings):
    scienceon_client_id: str
    scienceon_api_key: str
    ntis_api_key: str
    class Config:
        env_file = ".env"
```

**절대 .env 파일을 Git에 커밋하지 않는다**. `.gitignore`에 반드시 추가하며, 사내 서버 배포 시 `.env` 파일 관리만으로 충분하다(5명 규모에서 Vault/Secrets Manager는 과잉).

### Docker 배포 구성

```dockerfile
FROM python:3.12-slim
RUN apt-get update && apt-get install -y fonts-nanum fontconfig \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8080
CMD ["panel", "serve", "app.py", "--address=0.0.0.0", "--port=8080", \
     "--basic-auth=credentials.json", "--cookie-secret=your-secret"]
```

`fonts-nanum` 패키지가 **필수**다. 이것이 없으면 워드클라우드와 차트의 한글이 깨진다. Docker Compose로 데이터 볼륨(`./data:/app/data`, `./cache:/app/cache`)을 마운트하여 SQLite DB와 diskcache를 컨테이너 재시작 시에도 보존한다.

---

## 6. 프로젝트 디렉토리 구조와 개발 로드맵

### 권장 프로젝트 구조

```
rnd-planning-tool/
├── app.py                      # 메인 엔트리포인트
├── pages/
│   ├── 1_통합검색.py
│   ├── 2_투자추이.py
│   ├── 3_부처별현황.py
│   ├── 4_중복과제.py
│   ├── 5_기술동향.py
│   ├── 6_키워드네트워크.py
│   ├── 7_워드클라우드.py
│   └── 8_보고서생성.py
├── clients/
│   ├── base.py                 # BaseAPIClient (재시도, 타임아웃)
│   ├── scienceon.py            # ScienceON API 래퍼
│   └── ntis.py                 # NTIS API 래퍼
├── services/
│   ├── search.py               # 통합검색 서비스
│   ├── trend.py                # 동향분석 서비스
│   ├── duplicate.py            # 중복과제 탐색 서비스
│   └── nlp.py                  # 한국어 NLP (kiwipiepy)
├── models/schemas.py           # Pydantic 모델 (Paper, Patent, Project 등)
├── utils/
│   ├── cache.py                # diskcache 래퍼
│   ├── db.py                   # SQLite 연결
│   ├── charts.py               # Plotly 차트 생성기
│   ├── wordcloud_gen.py        # 한국어 워드클라우드
│   └── report.py               # python-docx 보고서 생성기
├── config.py                   # Pydantic Settings
├── requirements.txt
├── Dockerfile / docker-compose.yml
├── .env                        # API 키 (gitignored)
└── data/rnd_tool.db            # SQLite DB
```

### 단계별 개발 로드맵

| 단계 | 기간 | 산출물 |
|------|------|--------|
| **1단계: API 연동 및 기본 검색** | 2~3주 | ScienceON·NTIS API 클라이언트, 통합검색 페이지, 캐싱 |
| **2단계: 데이터 분석 기능** | 2~3주 | 투자추이, 부처별 현황, 기술동향 차트 |
| **3단계: 고급 분석** | 2~3주 | 중복과제 탐색(NTIS AI + 자체 유사도), 키워드 네트워크, 워드클라우드 |
| **4단계: 보고서·배포** | 1~2주 | docx 보고서 자동생성, Docker 패키징, 인증 설정, 사내 서버 배포 |

---

## 결론: KISTI MCP를 레퍼런스 삼아 빠르게 시작할 수 있다

이 프로젝트에서 가장 큰 기술적 이점은 KISTI가 이미 공개한 **MCP 서버(github.com/ansua79/kisti-mcp)**가 ScienceON과 NTIS의 토큰 인증, API 호출, 응답 파싱을 구현해 놓았다는 점이다. 이 코드를 API 클라이언트 레이어의 레퍼런스로 활용하면 인증 로직(AES 암호화 토큰 생성 등) 구현 시간을 크게 단축할 수 있다. 프레임워크는 데이터 테이블·인증·성능에서 최고 점수를 받은 **Panel**을 권장하되, 팀의 Python 웹 개발 경험이 부족하다면 **Streamlit으로 MVP를 2~3주 내 제작**한 후 요구사항을 검증하고 Panel로 전환하는 투트랙 전략도 유효하다. 핵심은 이미 공개된 API와 라이브러리만으로 외부 의존성 없이 **사내 Docker 단일 컨테이너로 완전한 R&D 기획분석 도구를 구축**할 수 있다는 점이며, 별도의 클라우드 서비스나 상용 소프트웨어 없이 국립재난안전연구원 내부망에서 독립 운영이 가능하다.