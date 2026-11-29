# Research Finder

주제를 입력하면 신뢰할 수 있는 학술 출처를 동시에 조회해, 결과를 **한 목록**으로 보여주는 통합 검색기입니다.
각 결과에는 출처·제목·저자·발행연도·학술지(발행기관)·초록(제공되는 경우)이 표시되고, 제목을 누르면 원문 페이지로 이동합니다.

- 출처별 필터(전체 / KCI / DBpia / 국회도서관 / Crossref / OpenAlex, 건수 표시)
- 정렬: 관련도순 · 최신순 · 오래된순 · 출처별 · 제목순
- "초록 있는 자료만" 보기, 최근 검색어(이 브라우저에만 저장)
- 출처별 조회 상태 표시(성공 건수 / 인증키 필요 / 오류)

## 출처

| 출처 | 방식 | 인증키 (Cloudflare 환경변수) | 발급처 |
| --- | --- | --- | --- |
| KCI 한국학술지인용색인 | KCI 논문검색 OpenAPI | `KCI_API_KEY` | KCI 포털 → 오픈API 신청 |
| DBpia | DBpia Open API | `DBPIA_API_KEY` | api.dbpia.co.kr 에서 신청 |
| 국회도서관 | 공공데이터포털 "국회도서관_자료검색 서비스" | `NANET_API_KEY` | data.go.kr 활용신청 → 일반 인증키(Decoding) |
| Crossref | 공개 API | 필요 없음 | – |
| OpenAlex | 공개 API | 필요 없음 | – |

인증키가 없는 출처는 "인증키 필요"로만 표시하고 건너뜁니다. 결과를 지어내거나 검색 페이지로 넘기지 않습니다.
RISS·ScienceON은 기관 협약 또는 별도 토큰 발급 절차가 있어 이번 버전에는 넣지 않았습니다.

## 구조

```
public/index.html     화면 (검색, 목록, 필터, 정렬)
public/normalize.js   Crossref·OpenAlex 요청/정규화 (브라우저와 서버가 같이 사용)
lib/sources.js        출처별 어댑터 (요청 주소 + 응답 → 공통 형식)
lib/search.js         모든 출처 동시 조회, 시간 초과 처리, DOI 중복 제거
lib/xml.js            의존성 없는 작은 XML 추출기
functions/api/search.js   Cloudflare Pages Function: GET /api/search?q=
functions/api/sources.js  Cloudflare Pages Function: GET /api/sources (키 설정 여부)
```

국내 기관 API는 브라우저에서 직접 부르면 CORS에 막히고 인증키가 노출되므로, Cloudflare Pages Function이 대신 호출합니다.
같은 검색어 결과는 Cloudflare 캐시에 5분 동안 보관해 기관 API 호출 한도를 아낍니다.

## Cloudflare에 배포하기 (Pages + Functions)

1. Cloudflare 대시보드 → **Workers & Pages → Create → Pages → Connect to Git** 에서 이 저장소를 연결합니다.
2. 빌드 설정: Framework preset `None`, Build command 비움, Build output directory `public`. (이미 `/` 로 만들어 둔 프로젝트라면 **Settings → Build** 에서 `public` 으로 바꿔 주세요.)
3. **Settings → Variables and Secrets** 에 `KCI_API_KEY`, `DBPIA_API_KEY`, `NANET_API_KEY` 를 **Secret** 으로 추가하고 다시 배포합니다.
4. 배포 주소(예: `https://trusted-research-finder.pages.dev`)에 접속하면 화면과 `/api/search` 가 같은 주소에서 동작합니다.

CLI로 배포하려면 `npm install` 후 `npx wrangler login`, `npm run deploy` 를 실행하고 키는 `npx wrangler pages secret put KCI_API_KEY` 로 넣습니다.

### 화면을 다른 곳에 두는 경우
화면 파일은 `public/` 폴더로 옮겼습니다(Cloudflare가 `node_modules` 등을 함께 공개하지 않도록). 화면을 GitHub Pages 등 다른 곳에서 띄운다면 `public/index.html` 의 `<meta name="rf-api-base" content="">` 에 Cloudflare 주소를 적고, Cloudflare 환경변수 `ALLOWED_ORIGIN` 에 그 화면 주소(예: `https://ish0503.github.io`)를 넣으세요.
API 주소가 없거나 연결되지 않으면 화면은 인증키가 필요 없는 Crossref·OpenAlex만 브라우저에서 직접 검색합니다.

### 무료 플랜 참고
Cloudflare Workers Free는 일일 요청량과 CPU 시간 등의 제한이 있고, Pages Functions 호출도 Workers 요청 한도에 포함됩니다. 개인 연구·포트폴리오 규모에는 충분하지만 무제한은 아니므로 배포 시 공식 문서를 확인하세요. 같은 검색어 5분 캐시가 외부 API 호출과 함수 사용량을 줄여 줍니다.

- https://developers.cloudflare.com/pages/get-started/git-integration/
- https://developers.cloudflare.com/pages/functions/get-started/
- https://developers.cloudflare.com/workers/platform/limits/

## 로컬 개발

```bash
npm install
cp .dev.vars.example .dev.vars   # 인증키 입력 (선택)
npm run dev                      # http://localhost:8788
npm test                         # 응답 파싱·통합 검색·API 함수 테스트
```

## 주의
- 국내 기관 API의 요청 파라미터와 응답 형식은 각 기관 문서를 기준으로 구현했지만, 실제 인증키로는 아직 확인하지 못했습니다. 키 발급 후 결과가 비거나 "오류"로 표시되면 해당 어댑터(`lib/sources.js`)를 조정해야 할 수 있습니다.
- 국회도서관 결과 링크는 제어번호로 만든 상세 페이지 주소입니다.
- 서지정보는 각 출처가 제공한 기록을 그대로 보여주므로, 인용 전에는 원문 페이지에서 확인하세요.
