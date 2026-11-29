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
          : `https://dl.nanet.go.kr/search/searchInnerList.do?searchQuery=${encodeURIComponent(f["자료명"] || "")}`,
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

export const SOURCES = [kci, dbpia, nanet, crossref, openalex];
