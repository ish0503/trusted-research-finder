# Research Finder

주제를 입력하면 신뢰할 수 있는 학술 출처를 동시에 조회해, 결과를 **한 목록**으로 보여주는 통합 검색기입니다.
각 결과에는 출처·제목·저자·발행연도·학술지(발행기관)·초록(제공되는 경우)이 표시되고, 제목을 누르면 원문 페이지로 이동합니다.

- 출처별 필터(전체 / KCI / DBpia / 국회도서관 / Crossref / OpenAlex, 건수 표시)
- 정렬: 관련도순 · 최신순 · 오래된순 · 출처별 · 제목순
- "초록 있는 자료만" 보기, 최근 검색어(이 브라우저에만 저장)
- 출처별 조회 상태 표시(성공 건수 / 인증키 필요 / 오류)

## 출처

**인증키 없이 바로 검색되는 출처** (결과가 목록에 나옴)

| 출처 | 내용 |
| --- | --- |
| Crossref | DOI가 등록된 국내외 학술 논문 서지정보 (KCI 등재지 상당수 포함) |
| OpenAlex | 전 세계 학술 문헌 공개 색인 |
| Semantic Scholar | 학술 논문 검색. 키 없이도 되지만 공용 한도가 낮아 가끔 오류가 날 수 있음. 무료 키를 받으면 `SEMANTIC_SCHOLAR_API_KEY` 로 넣을 수 있음 |
| DOAJ | 검증된 오픈액세스 학술지의 논문 |
| arXiv | 물리·수학·컴퓨터과학 등 프리프린트 (동료 심사 전 원고일 수 있음) |

**인증키가 있으면 결과가 목록에 나오고, 없으면 "그 사이트에서 검색" 링크로 안내하는 출처**

| 출처 | 인증키 (Cloudflare Secret) | 발급처 |
| --- | --- | --- |
| KCI 한국학술지인용색인 | `KCI_API_KEY` | KCI 포털 → 오픈API 신청 |
| DBpia | `DBPIA_API_KEY` | api.dbpia.co.kr 에서 신청 |
| 국회도서관 | `NANET_API_KEY` | data.go.kr "국회도서관_자료검색 서비스" 활용신청 (보통 바로 승인) |
| RISS | 공개 API 없음 | 항상 검색 링크로 안내 |

**항상 "바로 검색" 버튼으로 안내하는 정부·공공 사이트**: KoreaScience·ScienceON(KISTI), 국립중앙도서관, NTIS 국가R&D, PRISM 정책연구, KOSIS 국가통계, 국가법령정보센터.

Crossref·OpenAlex로 찾은 논문이라도 원문 페이지가 DBpia·KCI·국회도서관·RISS 등이면 그 사이트를 출처로 표시하고("Crossref에서 찾음"을 함께 표기), 출처 필터에도 그 사이트로 들어갑니다. 같은 논문은 DOI 또는 제목·발행연도로 한 번만 보여줍니다.

## 신뢰도 표시
결과마다 신뢰도(높음/보통/낮음)와 근거를 함께 보여주고, "신뢰도순"으로 정렬할 수 있습니다. 점수(0~100)는 다음을 더해 계산합니다(`public/normalize.js` 의 `reliability`).

| 근거 | 점수 |
| --- | --- |
| KCI 등재(후보) 학술지 | 40 |
| DOAJ 검증 오픈액세스 학술지 | 35 |
| 국내 학술 DB(DBpia·KoreaScience·ScienceON 등)·국회도서관 | 30 |
| 그 밖의 학술지·학회 발표 자료 | 25 |
| arXiv 프리프린트 (학술지 게재 정보가 있으면 20) | 5 |
| DOI 등록 | +15 |
| 피인용 1회↑ / 5회↑ / 20회↑ / 100회↑ | +5 / +10 / +18 / +25 |
| 저자 정보 없음 | −10 |

60점 이상 "높음", 35점 이상 "보통", 그 아래는 "낮음"입니다. 논문의 품질을 보증하는 값이 아니라, 어떤 경로로 검증된 자료인지 보여주는 참고 지표입니다.

## 요청 한도(HTTP 429) 대응
Cloudflare 서버는 여러 사용자와 같은 IP를 쓰기 때문에 OpenAlex·Semantic Scholar가 요청 한도로 막을 수 있습니다.
- 서버는 429·503을 받으면 잠깐 기다렸다 한 번 다시 시도합니다.
- 그래도 막힌 Crossref·OpenAlex·Semantic Scholar는 화면이 사용자의 브라우저에서 직접 다시 조회해 결과를 채웁니다.
- 선택 환경변수: `CONTACT_EMAIL`(Crossref·OpenAlex의 넉넉한 polite pool), `OPENALEX_API_KEY`, `SEMANTIC_SCHOLAR_API_KEY`(둘 다 무료 발급).

링크로 안내하는 사이트의 검색 주소는 `public/normalize.js` 의 `SITE_SEARCH` 에 모여 있어, 주소가 바뀌면 그곳만 고치면 됩니다.

## 구조

```
public/index.html     화면 (검색, 목록, 필터, 정렬)
public/normalize.js   Crossref·OpenAlex 요청/정규화 (브라우저와 서버가 같이 사용)
lib/sources.js        출처별 어댑터 (요청 주소 + 응답 → 공통 형식)
lib/search.js         모든 출처 동시 조회, 시간 초과 처리, DOI 중복 제거
lib/xml.js            의존성 없는 작은 XML 추출기
functions/api/search.js   Cloudflare Pages Function: GET /api/search?q=
functions/api/sources.js  Cloudflare Pages Function: GET /api/sources (키 설정 여부)
worker.js             Cloudflare Workers 진입점 (위 두 함수 + public/ 정적 파일)
```

국내 기관 API는 브라우저에서 직접 부르면 CORS에 막히고 인증키가 노출되므로, Cloudflare Pages Function이 대신 호출합니다.
같은 검색어 결과는 Cloudflare 캐시에 5분 동안 보관해 기관 API 호출 한도를 아낍니다.

## Cloudflare에 배포하기 (Workers)

1. Cloudflare 대시보드 → **Workers & Pages → Create → Worker → Import a repository** 에서 이 저장소를 연결합니다.
2. 빌드 설정은 기본값 그대로 두면 됩니다(배포 명령 `npx wrangler deploy`). 저장소의 `wrangler.toml` 이 진입점(`worker.js`)과 화면 폴더(`public`)를 알려 줍니다.
3. 인증키는 없어도 동작합니다. 받은 키가 있으면 **Settings → Variables and Secrets** 에 `KCI_API_KEY`, `DBPIA_API_KEY`, `NANET_API_KEY` 를 **Secret** 으로 추가합니다.
4. 배포 주소(예: `https://trusted-research-finder.<계정>.workers.dev`)에 접속하면 화면과 `/api/search` 가 같은 주소에서 동작합니다.

CLI로 배포하려면 `npm install` 후 `npx wrangler login`, `npm run deploy` 를 실행하고 키는 `npx wrangler secret put KCI_API_KEY` 로 넣습니다.

Cloudflare **Pages** 프로젝트로 배포해도 됩니다. 이때는 Build output directory 를 `public` 으로 지정하면 `functions/` 폴더가 API로 쓰입니다.

### 화면을 다른 곳에 두는 경우
화면 파일은 `public/` 폴더로 옮겼습니다(Cloudflare가 `node_modules` 등을 함께 공개하지 않도록). 화면을 GitHub Pages 등 다른 곳에서 띄운다면 `public/index.html` 의 `<meta name="rf-api-base" content="">` 에 Cloudflare 주소를 적고, Cloudflare 환경변수 `ALLOWED_ORIGIN` 에 그 화면 주소(예: `https://ish0503.github.io`)를 넣으세요.
API 주소가 없거나 연결되지 않으면 화면은 Crossref·OpenAlex만 브라우저에서 직접 검색하고, 국내 사이트는 검색 링크로 안내합니다.

### 무료 플랜 참고
Cloudflare Workers Free는 일일 요청량과 CPU 시간 등의 제한이 있고, Pages Functions 호출도 Workers 요청 한도에 포함됩니다. 개인 연구·포트폴리오 규모에는 충분하지만 무제한은 아니므로 배포 시 공식 문서를 확인하세요. 같은 검색어 5분 캐시가 외부 API 호출과 함수 사용량을 줄여 줍니다.

- https://developers.cloudflare.com/pages/get-started/git-integration/
- https://developers.cloudflare.com/pages/functions/get-started/
- https://developers.cloudflare.com/workers/platform/limits/

## 로컬 개발

```bash
npm install
cp .dev.vars.example .dev.vars   # 인증키 입력 (선택, 없어도 동작)
npm run dev                      # http://localhost:8787
npm test                         # 응답 파싱·통합 검색·API 함수 테스트
```

## 주의
- 국내 기관 API의 요청 파라미터와 응답 형식은 각 기관 문서를 기준으로 구현했지만, 실제 인증키로는 아직 확인하지 못했습니다. 키 발급 후 결과가 비거나 "오류"로 표시되면 해당 어댑터(`lib/sources.js`)를 조정해야 할 수 있습니다.
- 국회도서관 결과 링크는 제어번호로 만든 상세 페이지 주소입니다.
- 서지정보는 각 출처가 제공한 기록을 그대로 보여주므로, 인용 전에는 원문 페이지에서 확인하세요.
