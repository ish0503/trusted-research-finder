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
  // CONTACT_EMAIL(선택): Crossref·OpenAlex 공용 한도보다 넉넉한 polite pool 을 쓰기 위한 연락처
  buildUrl: (q, _key, env = {}) => open.crossrefUrl(q, ROWS, { mailto: env.CONTACT_EMAIL }),
  parse: open.parseCrossref,
};

export const openalex = {
  id: "openalex",
  name: "OpenAlex",
  format: "json",
  // OPENALEX_API_KEY(선택): OpenAlex 무료 키. 있으면 공용 IP 한도와 무관하게 동작합니다.
  buildUrl: (q, _key, env = {}) => open.openalexUrl(q, ROWS, { mailto: env.CONTACT_EMAIL, apiKey: env.OPENALEX_API_KEY }),
  parse: open.parseOpenAlex,
};

// Semantic Scholar: 키 없이 사용 가능(공용 한도가 낮아 가끔 429). 무료 키를 받으면 SEMANTIC_SCHOLAR_API_KEY 로 넣을 수 있습니다.
export const semanticscholar = {
  id: "semanticscholar",
  name: "Semantic Scholar",
  format: "json",
  buildUrl: (q) => open.semanticScholarUrl(q, ROWS),
  headers: (env) => (env.SEMANTIC_SCHOLAR_API_KEY ? { "x-api-key": env.SEMANTIC_SCHOLAR_API_KEY } : {}),
  parse: open.parseSemanticScholar,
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

// ── 정부·공공기관 공식 API (키가 없으면 그 사이트의 검색 버튼으로 안내) ──

// 국립중앙도서관 소장자료 검색 OpenAPI (nl.go.kr → 오픈API → 인증키 신청)
export const nlk = {
  id: "nlk",
  name: "국립중앙도서관",
  env: "NLK_API_KEY",
  format: "json",
  buildUrl(q, key) {
    const u = new URL("https://www.nl.go.kr/NL/search/openApi/search.do");
    u.searchParams.set("key", key);
    u.searchParams.set("apiType", "json");
    u.searchParams.set("srchTarget", "total");
    u.searchParams.set("kwd", q);
    u.searchParams.set("pageNum", "1");
    u.searchParams.set("pageSize", String(ROWS));
    return u.toString();
  },
  parse(json) {
    const list = json?.result || json?.docs || [];
    return list.map((x, i) => {
      const link = x.detailLink || x.detail_link || "";
      return open.item({
        id: "nlk:" + (x.controlNo || x.id || i),
        source: "nlk",
        title: open.stripTags(x.titleInfo || x.title_info || x.title),
        authors: String(x.authorInfo || x.author_info || "").split(/[;,]/).map((s) => open.stripTags(s)),
        year: firstYear(x.pubYearInfo || x.pub_year_info),
        venue: [open.stripTags(x.pubInfo || x.pub_info), x.typeName || x.type_name].filter(Boolean).join(" · "),
        url: link ? new URL(link, "https://www.nl.go.kr").toString() : open.siteSearchUrl("nlk", open.stripTags(x.titleInfo || "")),
        rank: i,
      });
    });
  },
};

// 국가법령정보센터 법령 검색 Open API (open.law.go.kr 에서 신청, OC 는 신청한 이메일의 @ 앞부분)
export const law = {
  id: "law",
  name: "국가법령정보센터",
  env: "LAW_OC",
  format: "json",
  buildUrl(q, key) {
    const u = new URL("https://www.law.go.kr/DRF/lawSearch.do");
    u.searchParams.set("OC", key);
    u.searchParams.set("target", "law");
    u.searchParams.set("type", "JSON");
    u.searchParams.set("query", q);
    u.searchParams.set("display", String(ROWS));
    return u.toString();
  },
  parse(json) {
    let list = json?.LawSearch?.law || [];
    if (!Array.isArray(list)) list = [list];
    return list.map((x, i) => {
      const name = x["법령명한글"] || x["법령명"] || "";
      return open.item({
        id: "law:" + (x["법령ID"] || x["법령일련번호"] || i),
        source: "law",
        title: name,
        authors: [x["소관부처명"]],
        year: firstYear(x["시행일자"] || x["공포일자"]),
        venue: [x["법령구분명"], x["공포일자"] && `공포 ${x["공포일자"]}`].filter(Boolean).join(" · "),
        // 상세 링크에는 신청자 OC 값이 들어가므로, 누구나 열 수 있는 공개 주소로 연결합니다.
        url: name ? "https://www.law.go.kr/법령/" + encodeURIComponent(name) : "",
        rank: i,
      });
    });
  },
};

// KOSIS 국가통계포털 통계표 검색 (kosis.kr/openapi 에서 인증키 신청)
export const kosis = {
  id: "kosis",
  name: "KOSIS 국가통계",
  env: "KOSIS_API_KEY",
  format: "json",
  buildUrl(q, key) {
    const u = new URL("https://kosis.kr/openapi/statisticsSearch.do");
    u.searchParams.set("method", "getList");
    u.searchParams.set("apiKey", key);
    u.searchParams.set("searchNm", q);
    u.searchParams.set("format", "json");
    u.searchParams.set("jsonVD", "Y");
    u.searchParams.set("resultCount", String(ROWS));
    return u.toString();
  },
  parse(json) {
    const list = Array.isArray(json) ? json : [];
    return list.map((x, i) => open.item({
      id: "kosis:" + (x.TBL_ID || i),
      source: "kosis",
      title: open.stripTags(x.TBL_NM),
      authors: [x.ORG_NM],
      year: firstYear(x.END_PRD_DE),
      venue: [x.STAT_NM, x.STRT_PRD_DE && x.END_PRD_DE && `수록기간 ${x.STRT_PRD_DE}~${x.END_PRD_DE}`].filter(Boolean).join(" · "),
      abstract: open.stripTags(x.CONTENTS),
      url: x.LINK_URL || (x.ORG_ID && x.TBL_ID ? `https://kosis.kr/statHtml/statHtml.do?orgId=${encodeURIComponent(x.ORG_ID)}&tblId=${encodeURIComponent(x.TBL_ID)}` : ""),
      rank: i,
    }));
  },
};

// NTIS 국가R&D 과제 검색 Open API (ntis.go.kr → 서비스 → Open API 신청)
export const ntis = {
  id: "ntis",
  name: "NTIS 국가R&D",
  env: "NTIS_API_KEY",
  format: "xml",
  buildUrl(q, key) {
    const u = new URL("https://www.ntis.go.kr/rndopen/openApi/public_project");
    u.searchParams.set("apprvKey", key);
    u.searchParams.set("collection", "project");
    u.searchParams.set("query", q);
    u.searchParams.set("displayCnt", String(ROWS));
    return u.toString();
  },
  parse(xml) {
    return blocks(xml, "HIT").map(({ inner }, i) => {
      const titleBlock = blocks(inner, "ProjectTitle")[0]?.inner || "";
      const title = text(titleBlock, "Korean") || clean(titleBlock);
      const no = text(inner, "ProjectNumber");
      return open.item({
        id: "ntis:" + (no || i),
        source: "ntis",
        title,
        authors: [text(blocks(inner, "Manager")[0]?.inner || "", "Name"), text(blocks(inner, "ResearchAgency")[0]?.inner || "", "Name")],
        year: firstYear(text(inner, "ProjectYear")),
        venue: ["국가R&D 과제", text(blocks(inner, "Ministry")[0]?.inner || "", "Name")].filter(Boolean).join(" · "),
        abstract: text(blocks(inner, "Abstract")[0]?.inner || "", "Full") || text(inner, "Goal"),
        url: no ? `https://www.ntis.go.kr/project/pjtInfo.do?pjtId=${encodeURIComponent(no)}` : open.siteSearchUrl("ntis", title),
        rank: i,
      });
    });
  },
};

// ── 뉴스 기사 (주요 언론사·정부 보도자료만) ──

function newsDate(s) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

// Google 뉴스 검색 RSS: 키 불필요. 출처 언론사가 TRUSTED_PRESS 에 있는 기사만 남깁니다.
export const googlenews = {
  id: "googlenews",
  name: "뉴스(Google 뉴스)",
  format: "xml",
  buildUrl(q) {
    const u = new URL("https://news.google.com/rss/search");
    u.searchParams.set("q", q);
    u.searchParams.set("hl", "ko");
    u.searchParams.set("gl", "KR");
    u.searchParams.set("ceid", "KR:ko");
    return u.toString();
  },
  parse(xml) {
    return blocks(xml, "item").map(({ inner }, i) => {
      const src = blocks(inner, "source")[0];
      const press = src ? open.pressOf(src.attrs.url || "") : "";
      if (!press) return null;
      const date = newsDate(text(inner, "pubDate"));
      return open.item({
        id: "googlenews:" + (text(inner, "guid") || i),
        source: "googlenews",
        site: "news",
        // 제목 끝의 " - 언론사명" 은 따로 표시하므로 지웁니다.
        title: text(inner, "title").replace(/\s+-\s+[^-]+$/, ""),
        authors: [],
        year: firstYear(date),
        venue: [press, date].filter(Boolean).join(" · "),
        url: text(inner, "link"),
        rank: i,
      });
    }).filter(Boolean);
  },
};

// 네이버 뉴스 검색 API (developers.naver.com 에서 애플리케이션 등록 → 검색 API, 즉시 발급)
export const naver = {
  id: "naver",
  name: "뉴스(네이버)",
  env: "NAVER_CLIENT_ID",
  format: "json",
  buildUrl(q) {
    const u = new URL("https://openapi.naver.com/v1/search/news.json");
    u.searchParams.set("query", q);
    u.searchParams.set("display", "50");
    u.searchParams.set("sort", "sim");
    return u.toString();
  },
  headers: (env) => ({ "X-Naver-Client-Id": env.NAVER_CLIENT_ID || "", "X-Naver-Client-Secret": env.NAVER_CLIENT_SECRET || "" }),
  parse(json) {
    return (json?.items || []).map((x, i) => {
      const press = open.pressOf(x.originallink || "");
      if (!press) return null;
      const date = newsDate(x.pubDate);
      return open.item({
        id: "naver:" + (x.originallink || i),
        source: "naver",
        site: "news",
        title: clean(x.title),
        authors: [],
        year: firstYear(date),
        venue: [press, date].filter(Boolean).join(" · "),
        abstract: clean(x.description),
        url: x.originallink,
        rank: i,
      });
    }).filter(Boolean).slice(0, ROWS);
  },
};

// ── 스크래핑 (공개 API가 없는 곳 중 robots.txt 가 허용하는 곳만) ──

// KoreaScience(KISTI): 검색 결과가 서버에서 HTML로 만들어지고 robots.txt 는 PDF만 막습니다.
// 화면 구조가 바뀌어 결과를 못 읽거나 접속이 실패하면 자동으로 "바로 검색" 버튼으로 돌아갑니다(fallbackLink).
export const koreascience = {
  id: "koreascience",
  name: "KoreaScience",
  format: "text",
  fallbackLink: true,
  buildUrl(q) {
    const u = new URL("https://koreascience.kr/search.page");
    u.searchParams.set("keywords", q);
    u.searchParams.set("pageSize", String(ROWS));
    u.searchParams.set("pageNo", "1");
    return u.toString();
  },
  parse(html) {
    const linkRe = /<a\b[^>]*href="([^"]*\/article\/(JAKO[0-9A-Z]+)\.page[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    const hits = [];
    let m;
    while ((m = linkRe.exec(html))) {
      const title = clean(m[3]);
      // 같은 논문의 "PDF"·"원문" 같은 짧은 링크는 건너뜁니다.
      if (title.length < 6 || hits.some((h) => h.id === m[2])) continue;
      hits.push({ id: m[2], href: m[1], title, start: m.index });
    }
    return hits.map((h, i) => {
      const seg = clean(html.slice(h.start, hits[i + 1]?.start ?? h.start + 6000));
      const doi = (seg.match(/doi\.org\/(10\.\d{4,9}\/[^\s"'<>\]]+)/i) || [])[1] || "";
      const years = seg.match(/\b(19[5-9]\d|20[0-4]\d)\b/g) || [];
      return open.item({
        id: "koreascience:" + h.id,
        source: "koreascience",
        title: h.title,
        authors: [],
        year: years.length ? Number(years[0]) : null,
        url: new URL(h.href, "https://koreascience.kr").toString(),
        doi: doi.replace(/[.,;)]+$/, ""),
        rank: i,
      });
    });
  },
};

// RISS: 공개 API가 없어 항상 "사이트에서 검색" 링크로만 보여줍니다.
export const riss = { id: "riss", name: "RISS", linkOnly: true };

// 순서가 곧 우선순위입니다(같은 DOI는 앞쪽 출처 것만 남김).
// KoreaScience·ScienceON·PRISM 은 키로 쓸 수 있는 검색 API가 없거나(ScienceON은 기기 등록·토큰 절차) 확인이 어려워 검색 버튼으로만 안내합니다.
export const SOURCES = [kci, dbpia, nanet, nlk, riss, koreascience, ntis, kosis, law, crossref, openalex, semanticscholar, doaj, arxiv, naver, googlenews];
