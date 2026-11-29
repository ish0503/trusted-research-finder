# Research Finder

국내 주요 학술 데이터베이스와 공공기관 자료를 한 번에 탐색할 수 있는 반응형 웹사이트입니다.

## 포함된 출처
- DBpia
- RISS
- KCI
- 국회도서관
- ScienceON
- 국가정책연구포털(NKIS)
- 국가법령정보센터

## 실행 방법
별도 빌드 도구 없이 정적 웹사이트로 실행할 수 있습니다. 저장소의 `index.html`을 브라우저에서 열면 됩니다.

## GitHub Pages 배포
1. 저장소의 **Settings → Pages**로 이동합니다.
2. **Deploy from a branch**를 선택합니다.
3. Branch를 `main`, 폴더를 `/ (root)`로 선택하고 저장합니다.
4. 배포가 완료되면 Pages 화면에 표시되는 주소로 접속합니다.

## 현재 검색 방식과 한계
현재 버전은 검색어를 각 출처의 도메인으로 제한한 Google 검색 페이지로 전달하는 링크 기반 탐색기입니다. 각 기관의 공식 API를 직접 호출하거나 검색 결과의 서지정보·초록을 수집하는 기능은 아직 포함하지 않았습니다. 따라서 결과의 제목, 저자, 발행연도, 초록, 등재 여부, 원문 이용 가능 여부는 반드시 기관의 원본 페이지에서 확인해야 합니다. 기관별 API 이용 조건과 인증 절차를 확인한 뒤 정식 연동을 추가할 수 있습니다.

검색 기록과 즐겨찾기는 브라우저의 localStorage에 저장되며 해당 브라우저에만 남습니다.

## 기술
- HTML
- CSS
- Vanilla JavaScript
- 외부 서버 및 API 키 불필요


## Cloudflare 무료 백엔드 배포

이 프로젝트는 Cloudflare Pages + Pages Functions로 운영할 수 있습니다. 별도 유료 서버가 필요하지 않습니다.

### 배포 설정
1. Cloudflare 계정을 만들고 Dashboard의 **Workers & Pages**로 이동합니다.
2. **Create application → Pages → Connect to Git**을 선택합니다.
3. GitHub 저장소 `ish0503/trusted-research-finder`를 연결합니다.
4. Framework preset은 **None**으로 선택합니다.
5. Build command는 비워 두고, Build output directory는 `/`(저장소 루트)로 설정합니다.
6. 배포를 완료하면 `https://프로젝트이름.pages.dev/api/search?q=climate` 형태의 주소로 API를 확인할 수 있습니다.
7. 사이트에서 검색하여 제목·저자·연도·DOI가 표시되는지 확인합니다.

### 백엔드 API
- `GET /api/search?q=검색어`
- Cloudflare Pages Functions가 서버에서 Crossref 공개 API를 호출합니다.
- 검색어 길이는 200자로 제한하며, 결과는 최대 30건입니다.
- 캐시를 활용해 반복 검색의 외부 API 요청을 줄입니다.
- 현재 실제 연동된 자동 수집원은 Crossref입니다.

### 국내 기관 API 추가 시
DBpia, KCI, 국회도서관, ScienceON 등은 각 기관의 공식 API 이용 조건과 인증키가 필요할 수 있습니다. 키가 발급되면 Cloudflare Dashboard의 Pages 프로젝트 → Settings → Variables and Secrets에 비밀키로 등록하고, 이 Functions 코드에서 서버 측으로 호출해야 합니다. 비밀키를 `index.html`이나 공개 GitHub 코드에 넣지 마세요. API 이용 승인·쿼터·재배포 조건은 기관별로 확인해야 합니다.

### 무료 플랜 참고
Cloudflare Workers Free는 일일 요청량과 CPU 시간 등의 제한이 있습니다. Pages Functions 호출도 Workers 요청 한도에 포함됩니다. 개인 연구/포트폴리오의 소규모 사용에 적합하지만, 무제한 서비스는 아닙니다. 무료 한도와 조건은 변경될 수 있으니 배포 시 공식 문서를 확인하세요.

공식 안내:
- https://developers.cloudflare.com/pages/get-started/git-integration/
- https://developers.cloudflare.com/pages/functions/get-started/
- https://developers.cloudflare.com/workers/platform/limits/
