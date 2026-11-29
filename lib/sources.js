// 출처별 검색 어댑터. 각 어댑터는 요청 주소를 만들고(buildUrl) 응답을 공통 형식으로 바꿉니다(parse).
// 인증키가 필요한 기관은 환경변수에서 키를 읽고, 키가 없으면 "not_configured"로 표시만 합니다.
import { blocks, text, clean } from "./xml.js";
import * as open from "../public/normalize.js";

const ROWS = 20;

export function firstYear(s) {
  const m = String(s || "").match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}

// KCI 논문검색 OpenAPI (https://www.kci.go.kr → 오픈API)
export const kci = {
  id: "kci",
  name: "KCI 한국학술지인용색인",
  env: "KCI_API_KEY",
  format: "xml",
  buildUrl(q, key) {
    const u = new URL("https://open.kci.go.kr/po/openapi/openApiSearch.kci");
    u.searchParams.set("apiCode", "articleSearch");
    u.searchParams.set("key", key);
    u.searchParams.set("title", q);
    u.searchParams.set("displayCount", String(ROWS));
    u.searchParams.set("page", "1");
    return u.toString();
  },
  parse(xml) {
    return blocks(xml, "record").map(({ inner }, i) => {
      const journal = blocks(inner, "journalInfo")[0]?.inner || "";
      const articleBlock = blocks(inner, "articleInfo")[0] || { attrs: {}, inner };
      const article = articleBlock.inner;
      const titles = blocks(article, "article-title");
      const title = (titles.find((t) => t.attrs.lang === "original") || titles[0])?.inner;
      const abstracts = blocks(article, "abstract");
      const abs = (abstracts.find((t) => t.attrs.lang === "original") || abstracts[0])?.inner;
      const articleId = articleBlock.attrs["article-id"] || "";
      const url =
        text(article, "url") ||
        (articleId ? `https://www.kci.go.kr/kciportal/ci/sereArticleSearch/ciSereArtiView.kci?sereArticleSearchBean.artiId=${articleId}` : "");
      return open.item({
        id: "kci:" + (articleId || i),
        source: "kci",
        title: clean(title),
        authors: blocks(article, "author").map((a) => clean(a.inner).replace(/\s*\(.*\)$/, "")),
        year: firstYear(text(journal, "pub-year")),
        venue: [text(journal, "journal-name"), text(journal, "publisher-name")].filter(Boolean).join(" · "),
        abstract: clean(abs),
        url,
        doi: text(article, "doi"),
        rank: i,
      });
    });
  },
};

// DBpia Open API (https://api.dbpia.co.kr)
export const dbpia = {
  id: "dbpia",
  name: "DBpia",
  env: "DBPIA_API_KEY",
  format: "xml",
  buildUrl(q, key) {
    const u = new URL("https://api.dbpia.co.kr/v2/search/search.xml");
    u.searchParams.set("key", key);
    u.searchParams.set("target", "se");
    u.searchParams.set("searchall", q);
    u.searchParams.set("pagecount", String(ROWS));
    u.searchParams.set("pagenumber", "1");
    return u.toString();
  },
  parse(xml) {
    // DBpia는 검색어 강조 표시로 <!HS> ... <!HE> 를 넣어 보냅니다.
    const body = xml.replace(/<!H[SE]>/g, "");
    return blocks(body, "item").map(({ inner }, i) => {
      const link = text(inner, "link_url");
      const nodeId = (link.match(/nodeId=([A-Z0-9]+)/i) || [])[1];
      return open.item({
        id: "dbpia:" + (nodeId || link || i),
        source: "dbpia",
        title: text(inner, "title"),
        authors: blocks(inner, "author").map((a) => text(a.inner, "name") || clean(a.inner)),
        year: firstYear(text(blocks(inner, "issue")[0]?.inner || "", "yymm")),
        venue: [text(blocks(inner, "publication")[0]?.inner || "", "name"), text(blocks(inner, "publisher")[0]?.inner || "", "name")]
          .filter(Boolean)
          .join(" · "),
        abstract: text(inner, "abstract"),
        url: link,
        rank: i,
      });
    });
  },
};

// 국회도서관 자료검색 (공공데이터포털 data.go.kr "국회도서관_자료검색 서비스")
// 응답은 <item><name>필드명</name><value>값</value></item> 쌍의 목록입니다.
export const nanet = {
  id: "nanet",
  name: "국회도서관",
  env: "NANET_API_KEY",
  format: "xml",
  buildUrl(q, key) {
    // serviceKey 는 data.go.kr 에서 받은 "일반 인증키(Decoding)" 값을 넣으면 됩니다.
    const u = new URL("https://apis.data.go.kr/9720000/searchservice/basic");
    u.searchParams.set("serviceKey", key);
    u.searchParams.set("pageno", "1");
    u.searchParams.set("displaylines", String(ROWS));
    u.searchParams.set("search", "전체," + q);
    return u.toString();
  },
  parse(xml) {
    return blocks(xml, "recode").map(({ inner }, i) => {
      const f = {};
      for (const { inner: it } of blocks(inner, "item")) f[text(it, "name")] = text(it, "value");
      const controlNo = f["제어번호"] || "";
      return open.item({
        id: "nanet:" + (controlNo || i),
        source: "nanet",
        title: f["자료명"] || f["서명"],
        authors: (f["저자명"] || "").split(/[;,]/).map((s) => s.trim()),
        year: firstYear(f["발행년도"] || f["발행일"]),
        venue: [f["발행자"], f["자료유형"]].filter(Boolean).join(" · "),
        abstract: f["초록"] || "",
        url: controlNo
          ? `https://dl.nanet.go.kr/search/searchInnerDetail.do?controlNo=${encodeURIComponent(controlNo)}`
          : open.siteSearchUrl("nanet", f["자료명"] || ""),
        rank: i,
      });
    });
  },
};

export const crossref = {
  id: "crossref",
  name: "Crossref",
  format: "json",
  buildUrl: (q) => open.crossrefUrl(q, ROWS),
  parse: open.parseCrossref,
};

export const openalex = {
  id: "openalex",
  name: "OpenAlex",
  format: "json",
  buildUrl: (q) => open.openalexUrl(q, ROWS),
  parse: open.parseOpenAlex,
};

// Semantic Scholar: 키 없이 사용 가능(공용 한도가 낮아 가끔 429). 무료 키를 받으면 SEMANTIC_SCHOLAR_API_KEY 로 넣을 수 있습니다.
export const semanticscholar = {
  id: "semanticscholar",
  name: "Semantic Scholar",
  optionalEnv: "SEMANTIC_SCHOLAR_API_KEY",
  format: "json",
  buildUrl(q) {
    const u = new URL("https://api.semanticscholar.org/graph/v1/paper/search");
    u.searchParams.set("query", q);
    u.searchParams.set("limit", String(ROWS));
    u.searchParams.set("fields", "title,authors,year,abstract,venue,url,externalIds");
    return u.toString();
  },
  headers: (env) => (env.SEMANTIC_SCHOLAR_API_KEY ? { "x-api-key": env.SEMANTIC_SCHOLAR_API_KEY } : {}),
  parse(json) {
    return (json?.data || []).map((x, i) => {
      const doi = x.externalIds?.DOI || "";
      return open.item({
        id: "semanticscholar:" + (x.paperId || i),
        source: "semanticscholar",
        title: open.stripTags(x.title),
        authors: (x.authors || []).map((a) => a.name),
        year: x.year ? Number(x.year) : null,
        venue: x.venue || "",
        abstract: x.abstract || "",
        url: x.url || (doi ? "https://doi.org/" + doi : ""),
        doi,
        rank: i,
      });
    });
  },
};

// DOAJ (Directory of Open Access Journals): 검증된 오픈액세스 학술지 논문. 키 불필요.
export const doaj = {
  id: "doaj",
  name: "DOAJ",
  format: "json",
  buildUrl(q) {
    const u = new URL("https://doaj.org/api/search/articles/" + encodeURIComponent(q));
    u.searchParams.set("pageSize", String(ROWS));
    return u.toString();
  },
  parse(json) {
    return (json?.results || []).map((r, i) => {
      const b = r.bibjson || {};
      const doi = (b.identifier || []).find((x) => String(x.type).toLowerCase() === "doi")?.id || "";
      const full = (b.link || []).find((l) => l.type === "fulltext")?.url;
      return open.item({
        id: "doaj:" + (r.id || i),
        source: "doaj",
        title: open.stripTags(b.title),
        authors: (b.author || []).map((a) => a.name),
        year: firstYear(b.year),
        venue: [b.journal?.title, b.journal?.publisher].filter(Boolean).join(" · "),
        abstract: open.stripTags(b.abstract),
        url: full || (doi ? "https://doi.org/" + doi : r.id ? "https://doaj.org/article/" + r.id : ""),
        doi,
        rank: i,
      });
    });
  },
};

// arXiv: 물리·수학·컴퓨터과학 등 프리프린트(동료 심사 전 원고 포함). 키 불필요. 응답은 Atom XML.
export const arxiv = {
  id: "arxiv",
  name: "arXiv",
  format: "xml",
  buildUrl(q) {
    const terms = q.split(/\s+/).filter(Boolean).map((t) => "all:" + t.replace(/[():"]/g, ""));
    const u = new URL("https://export.arxiv.org/api/query");
    u.searchParams.set("search_query", terms.join(" AND "));
    u.searchParams.set("start", "0");
    u.searchParams.set("max_results", String(ROWS));
    return u.toString();
  },
  parse(xml) {
    return blocks(xml, "entry").map(({ inner }, i) => {
      const id = text(inner, "id");
      return open.item({
        id: "arxiv:" + (id || i),
        source: "arxiv",
        title: text(inner, "title"),
        authors: blocks(inner, "author").map((a) => text(a.inner, "name")),
        year: firstYear(text(inner, "published")),
        venue: text(inner, "arxiv:journal_ref") || "arXiv 프리프린트",
        abstract: text(inner, "summary"),
        url: id.replace(/^http:/, "https:"),
        doi: text(inner, "arxiv:doi"),
        rank: i,
      });
    });
  },
};

// RISS: 공개 API가 없어 항상 "사이트에서 검색" 링크로만 보여줍니다.
export const riss = { id: "riss", name: "RISS", linkOnly: true };

// 순서가 곧 우선순위입니다(같은 DOI는 앞쪽 출처 것만 남김).
export const SOURCES = [kci, dbpia, nanet, riss, crossref, openalex, semanticscholar, doaj, arxiv];
