import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { kci, dbpia, nanet, crossref, openalex, semanticscholar, doaj, arxiv, nlk, law, kosis, ntis, googlenews, naver, koreascience } from "../lib/sources.js";
import { searchAll } from "../lib/search.js";
import * as open from "../public/normalize.js";
const __dirname = path.dirname(new URL(import.meta.url).pathname);

const fx = (f) => fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8");

test("KCI 응답에서 제목·저자·연도·초록·링크를 꺼낸다", () => {
  const [x] = kci.parse(fx("kci.xml"));
  assert.equal(x.source, "kci");
  assert.equal(x.title, "청년 주거 정책의 효과 분석");
  assert.deepEqual(x.authors, ["홍길동", "김철수"]);
  assert.equal(x.year, 2021);
  assert.equal(x.venue, "주택연구 · 한국주택학회");
  assert.equal(x.abstract, "본 연구는 청년 & 주거 정책을 분석한다.");
  assert.equal(x.doi, "10.1234/kci.2021.1");
  assert.match(x.url, /^https:\/\/www\.kci\.go\.kr\//);
});

test("DBpia 응답에서 강조 표시를 지우고 정규화한다", () => {
  const [x] = dbpia.parse(fx("dbpia.xml"));
  assert.equal(x.title, "청년 주거 지원의 쟁점");
  assert.deepEqual(x.authors, ["이영희", "박민수"]);
  assert.equal(x.year, 2020);
  assert.equal(x.venue, "한국정책학회보 · 한국정책학회");
  assert.equal(x.id, "dbpia:NODE09876543");
});

test("국회도서관 name/value 응답을 정규화한다", () => {
  const [x] = nanet.parse(fx("nanet.xml"));
  assert.equal(x.title, "청년 주거빈곤 실태 연구");
  assert.deepEqual(x.authors, ["최지원", "정다은"]);
  assert.equal(x.year, 2022);
  assert.match(x.url, /controlNo=KDMT1202212345/);
});

test("Crossref·OpenAlex JSON을 정규화한다 (OpenAlex 초록 복원 포함)", () => {
  const [c] = crossref.parse({ message: { items: [{ DOI: "10.1/a", title: ["Youth <i>housing</i>"], author: [{ given: "A", family: "Kim" }], issued: { "date-parts": [[2019]] }, "container-title": ["J"], abstract: "<jats:p>Hello</jats:p>" }] } });
  assert.equal(c.title, "Youth housing");
  assert.equal(c.url, "https://doi.org/10.1/a");
  assert.equal(c.abstract, "Hello");
  const [o] = openalex.parse({ results: [{ id: "https://openalex.org/W1", display_name: "T", publication_year: 2023, doi: "https://doi.org/10.2/b", abstract_inverted_index: { world: [1], hello: [0] }, authorships: [{ author: { display_name: "B Lee" } }] }] });
  assert.equal(o.abstract, "hello world");
  assert.equal(o.doi, "10.2/b");
  assert.deepEqual(o.authors, ["B Lee"]);
});

test("searchAll: 키 없는 출처는 not_configured, 실패한 출처는 error, 같은 DOI는 하나만 남긴다", async () => {
  const fakeFetch = async (url) => {
    const ok = (body, json) => ({ ok: true, status: 200, json: async () => body, text: async () => body });
    if (url.includes("kci.go.kr")) return ok(fx("kci.xml"));
    if (url.includes("dbpia")) return { ok: false, status: 500 };
    if (url.includes("crossref")) return ok({ message: { items: [{ DOI: "10.1234/KCI.2021.1", title: ["dup"] }, { DOI: "10.9/x", title: ["only crossref"] }] } });
    if (url.includes("openalex")) throw new Error("network down");
    throw new Error("unexpected " + url);
  };
  const r = await searchAll("청년", { env: { KCI_API_KEY: "k", DBPIA_API_KEY: "d" }, fetchImpl: fakeFetch });
  const st = Object.fromEntries(r.sources.map((s) => [s.id, s.state]));
  assert.deepEqual(st, { kci: "ok", dbpia: "error", nanet: "link", nlk: "link", riss: "link", koreascience: "link", ntis: "link", kosis: "link", law: "link", crossref: "ok", openalex: "error", semanticscholar: "error", doaj: "error", arxiv: "error", naver: "link", googlenews: "error" });
  const nanetStatus = r.sources.find((s) => s.id === "nanet");
  assert.match(nanetStatus.searchUrl, /^https:\/\/dl\.nanet\.go\.kr\/.*%EC%B2%AD%EB%85%84/);
  assert.match(r.sources.find((s) => s.id === "riss").searchUrl, /^https:\/\/www\.riss\.kr\//);
  assert.deepEqual(r.results.map((x) => x.title), ["청년 주거 정책의 효과 분석", "only crossref"]);
});

test("Semantic Scholar·DOAJ·arXiv 응답을 정규화한다", () => {
  const [s2] = semanticscholar.parse({ data: [{ paperId: "p1", title: "S2 paper", authors: [{ name: "Kim" }], year: 2022, venue: "ACL", abstract: "abs", url: "https://www.semanticscholar.org/paper/p1", externalIds: { DOI: "10.3/c" } }] });
  assert.deepEqual([s2.title, s2.year, s2.doi, s2.authors[0]], ["S2 paper", 2022, "10.3/c", "Kim"]);
  assert.deepEqual(semanticscholar.headers({ SEMANTIC_SCHOLAR_API_KEY: "k" }), { "x-api-key": "k" });
  assert.deepEqual(semanticscholar.headers({}), {});

  const [d] = doaj.parse({ results: [{ id: "abc", bibjson: { title: "DOAJ paper", year: "2020", author: [{ name: "Lee" }], journal: { title: "Open J", publisher: "Pub" }, abstract: "<p>Open</p>", identifier: [{ type: "doi", id: "10.4/d" }], link: [{ type: "fulltext", url: "https://openj.org/1" }] } }] });
  assert.deepEqual([d.title, d.year, d.venue, d.abstract, d.url, d.doi], ["DOAJ paper", 2020, "Open J · Pub", "Open", "https://openj.org/1", "10.4/d"]);

  const [a] = arxiv.parse(fx("arxiv.xml"));
  assert.equal(a.title, "Housing Markets and Young Adults");
  assert.deepEqual(a.authors, ["Jane Doe", "John Roe"]);
  assert.equal(a.year, 2021);
  assert.equal(a.abstract, "We study housing & youth.");
  assert.equal(a.url, "https://arxiv.org/abs/2101.00001v1");
  assert.equal(a.doi, "10.5555/arxiv.1");
  assert.equal(a.venue, "J. Urban Econ. 12 (2021)");
  assert.match(arxiv.buildUrl("youth housing"), /search_query=all%3Ayouth\+AND\+all%3Ahousing/);
});

test("429는 한 번 다시 시도하고, 그래도 막히면 code 429 와 친절한 문구로 표시한다", async () => {
  let calls = 0;
  const fakeFetch = async (url) => {
    if (url.includes("openalex")) { calls++; return new Response("", { status: 429, headers: { "Retry-After": "0" } }); }
    if (url.includes("semanticscholar")) {
      calls++;
      return calls < 3 ? new Response("", { status: 429 }) : new Response(JSON.stringify({ data: [{ paperId: "p", title: "Retried" }] }));
    }
    if (url.includes("arxiv")) return new Response("<feed></feed>");
    return new Response(JSON.stringify({ message: { items: [] }, results: [] }));
  };
  const r = await searchAll("q", { env: {}, fetchImpl: fakeFetch, only: ["openalex", "semanticscholar"] });
  const oa = r.sources.find((s) => s.id === "openalex");
  assert.deepEqual([oa.state, oa.code, oa.message], ["error", 429, "요청이 많아 잠시 제한됨"]);
  assert.equal(r.sources.find((s) => s.id === "semanticscholar").state, "ok");
  assert.deepEqual(r.results.map((x) => x.title), ["Retried"]);
});

test("CONTACT_EMAIL·OPENALEX_API_KEY 가 있으면 요청 주소에 붙는다", () => {
  assert.match(openalex.buildUrl("x", undefined, { CONTACT_EMAIL: "a@b.c", OPENALEX_API_KEY: "K" }), /mailto=a%40b\.c.*api_key=K/);
  assert.match(crossref.buildUrl("x", undefined, { CONTACT_EMAIL: "a@b.c" }), /mailto=a%40b\.c/);
  assert.doesNotMatch(openalex.buildUrl("x", undefined, {}), /mailto|api_key/);
  assert.ok(open.BROWSER_SOURCES.semanticscholar.url("x").startsWith("https://api.semanticscholar.org/"));
});

test("Crossref·OpenAlex 결과의 원문이 DBpia·KCI면 그 사이트로 분류한다", () => {
  const [c] = crossref.parse({ message: { items: [{ DOI: "10.1/k", title: ["K"], resource: { primary: { URL: "https://www.dbpia.co.kr/journal/articleDetail?nodeId=NODE1" } }, "is-referenced-by-count": 7 }] } });
  assert.deepEqual([c.source, c.site, c.citations], ["crossref", "dbpia", 7]);
  assert.match(c.url, /dbpia/);
  const [o] = openalex.parse({ results: [{ id: "W", display_name: "O", primary_location: { landing_page_url: "https://doi.org/10.2/x" }, locations: [{ landing_page_url: "https://www.kci.go.kr/kciportal/landing/article.kci?arti_id=ART1" }], cited_by_count: 3 }] });
  assert.deepEqual([o.site, o.citations], ["kci", 3]);
  assert.equal(open.platformOf("https://example.com/dbpia.co.kr"), "");
});

test("DOI가 없어도 제목·연도가 같으면 중복으로 본다", async () => {
  const { dedupe } = await import("../lib/search.js");
  const mk = (source, title, year, doi = "") => open.item({ id: source, source, title, year, doi, authors: ["a"] });
  const out = dedupe([mk("kci", "청년 주거 정책의 효과", 2021), mk("crossref", "청년 주거 정책의 효과.", 2021, "10.1/z"), mk("openalex", "청년 주거 정책의 효과", 2020)]);
  assert.deepEqual(out.map((x) => x.source), ["kci", "openalex"]);
});

test("신뢰도: 출처 종류·DOI·피인용으로 등급과 근거를 만든다", () => {
  const kciPaper = open.reliability(open.item({ source: "kci", title: "t", doi: "10.1/a", citations: 25, authors: ["a"] }));
  assert.equal(kciPaper.grade, "high");
  assert.deepEqual(kciPaper.reasons, ["KCI 등재(후보) 학술지 논문", "DOI 등록", "피인용 25회"]);
  const preprint = open.reliability(open.item({ source: "arxiv", title: "t", venue: "arXiv 프리프린트", authors: ["a"] }));
  assert.equal(preprint.grade, "low");
  assert.equal(preprint.reasons[0], "동료 심사 전 프리프린트");
  const journal = open.reliability(open.item({ source: "crossref", title: "t", venue: "J", doi: "10.1/b", authors: ["a"] }));
  assert.equal(journal.grade, "mid");
  assert.ok(open.EXTRA_SITES.every((s) => open.siteSearchUrl(s.id, "청년").startsWith("https://")));
});

test("국립중앙도서관·법령·KOSIS·NTIS 응답을 정규화한다", () => {
  const [n] = nlk.parse({ total: 1, result: [{ titleInfo: "<span>청년</span> 주거론", authorInfo: "홍길동 지음", pubInfo: "서울: 한빛", pubYearInfo: "2019", typeName: "도서", detailLink: "/NL/contents/search.do?viewKey=CNTS-1" }] });
  assert.deepEqual([n.title, n.year, n.venue, n.url], ["청년 주거론", 2019, "서울: 한빛 · 도서", "https://www.nl.go.kr/NL/contents/search.do?viewKey=CNTS-1"]);
  assert.match(nlk.buildUrl("청년", "K"), /key=K.*apiType=json.*kwd=%EC%B2%AD%EB%85%84/);

  const [l] = law.parse({ LawSearch: { law: { "법령명한글": "청년기본법", "법령ID": "013937", "소관부처명": "국무조정실", "공포일자": "20200204", "시행일자": "20200805", "법령구분명": "법률" } } });
  assert.deepEqual([l.title, l.year, l.authors[0], l.site], ["청년기본법", 2020, "국무조정실", "law"]);
  assert.equal(l.url, "https://www.law.go.kr/법령/" + encodeURIComponent("청년기본법"));
  assert.equal(open.reliability(l).grade, "high");

  const [k] = kosis.parse([{ ORG_ID: "101", ORG_NM: "통계청", TBL_ID: "DT_1", TBL_NM: "청년층 주거 현황", STAT_NM: "주거실태조사", STRT_PRD_DE: "2010", END_PRD_DE: "2022" }]);
  assert.deepEqual([k.title, k.year, k.url], ["청년층 주거 현황", 2022, "https://kosis.kr/statHtml/statHtml.do?orgId=101&tblId=DT_1"]);
  assert.deepEqual(kosis.parse({ err: "30", errMsg: "인증키 오류" }), []);

  const [t] = ntis.parse(fx("ntis.xml"));
  assert.deepEqual([t.title, t.year, t.authors, t.abstract], ["청년 주거 안정 기술 개발", 2023, ["김연구", "한국건설기술연구원"], "과제 요약입니다."]);
  assert.match(t.venue, /국토교통부/);
  assert.equal(open.platformOf("https://www.koreascience.kr/article/JAKO1.page"), "koreascience");
});

test("뉴스: 주요 언론사·정부 보도자료만 남기고 기사로 분류한다", () => {
  const g = googlenews.parse(fx("googlenews.xml"));
  assert.deepEqual(g.map((x) => [x.title, x.site, x.venue]), [
    ["청년 월세 지원 확대", "news", "연합뉴스 · 2025-11-03"],
    ["청년 주거 대책 발표", "news", "정책브리핑(정부 보도자료) · 2025-11-04"],
  ]);
  const press = open.reliability(g[0]);
  assert.deepEqual([press.grade, press.reasons], ["mid", ["주요 언론사 기사", "동료 심사 없음"]]);
  assert.equal(open.reliability(g[1]).grade, "high");

  const n = naver.parse({ items: [
    { title: "<b>청년</b> 주거", originallink: "https://www.hani.co.kr/arti/1.html", description: "요약 &quot;내용&quot;", pubDate: "Mon, 03 Nov 2025 10:00:00 +0900" },
    { title: "기타", originallink: "https://unknown.example/1", description: "", pubDate: "" },
  ] });
  assert.deepEqual(n.map((x) => [x.title, x.venue, x.abstract]), [["청년 주거", "한겨레 · 2025-11-03", '요약 "내용"']]);
  assert.deepEqual(naver.headers({ NAVER_CLIENT_ID: "i", NAVER_CLIENT_SECRET: "s" }), { "X-Naver-Client-Id": "i", "X-Naver-Client-Secret": "s" });
  assert.equal(open.pressOf("https://news.kbs.co.kr/x"), "KBS");
  assert.equal(open.pressOf("https://notkbs.co.kr.evil.com/x"), "");
});

test("KoreaScience 검색 HTML에서 논문을 읽고, 못 읽으면 검색 버튼으로 돌아간다", async () => {
  const items = koreascience.parse(fx("koreascience.html"));
  assert.deepEqual(items.map((x) => [x.title, x.year, x.doi, x.url]), [
    ["청년층 주거 정책의 효과 분석", 2021, "10.5392/JKCA.2021.21.03.100", "https://koreascience.kr/article/JAKO202111268730685.page"],
    ["Housing for young adults", 2016, "", "https://koreascience.kr/article/JAKO201608965833080.page"],
  ]);
  assert.equal(items[0].site, "koreascience");
  const r = await searchAll("q", { env: {}, only: ["koreascience"], fetchImpl: async () => new Response("<html>바뀐 화면</html>") });
  assert.equal(r.sources[0].state, "link");
  assert.match(r.sources[0].searchUrl, /^https:\/\/koreascience\.kr\/search\.page\?keywords=q$/);
});
