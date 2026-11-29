import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { kci, dbpia, nanet, crossref, openalex, semanticscholar, doaj, arxiv } from "../lib/sources.js";
import { searchAll } from "../lib/search.js";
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
  assert.deepEqual(st, { kci: "ok", dbpia: "error", nanet: "link", riss: "link", crossref: "ok", openalex: "error", semanticscholar: "error", doaj: "error", arxiv: "error" });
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
