// 인증키 없이 브라우저에서도 바로 호출할 수 있는 공개 학술 메타데이터(Crossref, OpenAlex)의
// 요청 주소와 응답 정규화. 브라우저(<script type="module">)와 Cloudflare Functions 양쪽에서 같은 코드를 씁니다.
export function stripTags(s) {
  return String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

// 결과 링크가 실제로 어느 국내 사이트로 가는지 판별합니다.
// 예: Crossref가 준 논문이라도 원문 페이지가 dbpia.co.kr 이면 "DBpia" 자료로 분류합니다.
const PLATFORMS = [
  ["dbpia", /(^|\.)dbpia\.co\.kr$/i],
  ["kci", /(^|\.)kci\.go\.kr$/i],
  ["nanet", /(^|\.)nanet\.go\.kr$/i],
  ["riss", /(^|\.)riss\.kr$/i],
  ["scienceon", /(^|\.)scienceon\.kisti\.re\.kr$/i],
  ["koreascience", /(^|\.)koreascience\.(or\.)?kr$/i],
  ["accesson", /(^|\.)accesson\.kr$/i],
  ["nkis", /(^|\.)nkis\.re\.kr$/i],
  ["kiss", /(^|\.)kiss\.kstudy\.com$/i],
];

export function platformOf(...urls) {
  for (const u of urls) {
    let host = "";
    try { host = new URL(u).hostname; } catch { continue; }
    const hit = PLATFORMS.find(([, re]) => re.test(host));
    if (hit) return hit[0];
  }
  return "";
}

export function item(fields) {
  return {
    id: fields.id,
    source: fields.source,
    // site: 사용자가 보는 "출처"(원문이 있는 사이트). source: 이 정보를 가져온 검색 API.
    site: fields.site || platformOf(fields.url) || fields.source,
    title: fields.title || "제목 정보 없음",
    authors: (fields.authors || []).filter(Boolean),
    year: Number.isFinite(fields.year) ? fields.year : null,
    venue: fields.venue || "",
    abstract: fields.abstract || "",
    url: fields.url || "",
    citations: Number.isFinite(fields.citations) ? fields.citations : null,
    doi: fields.doi || "",
    rank: fields.rank ?? 0,
  };
}

// opts.mailto: 연락처 이메일을 붙이면 Crossref·OpenAlex의 "polite pool"(더 넉넉한 한도)로 분류됩니다.
export function crossrefUrl(q, rows, opts = {}) {
  const u = new URL("https://api.crossref.org/works");
  if (opts.mailto) u.searchParams.set("mailto", opts.mailto);
  u.searchParams.set("query.bibliographic", q);
  u.searchParams.set("rows", String(rows || 20));
  u.searchParams.set("select", "DOI,title,author,published,published-print,issued,container-title,publisher,URL,abstract,resource,is-referenced-by-count");
  return u.toString();
}

export function parseCrossref(json) {
  const items = json?.message?.items || [];
  return items.map((x, i) => {
    const dp = (x.published || x["published-print"] || x.issued)?.["date-parts"]?.[0];
    return item({
      id: "crossref:" + (x.DOI || i),
      source: "crossref",
      title: stripTags(x.title?.[0]),
      authors: (x.author || []).map((a) => [a.given, a.family].filter(Boolean).join(" ") || a.name),
      year: dp?.[0] ? Number(dp[0]) : null,
      venue: x["container-title"]?.[0] || x.publisher || "",
      abstract: stripTags(x.abstract).replace(/^Abstract\s+/i, ""),
      // resource.primary.URL 은 DOI가 실제로 연결되는 원문 페이지(예: DBpia, KCI)입니다.
      citations: x["is-referenced-by-count"],
      url: x.resource?.primary?.URL || (x.DOI ? "https://doi.org/" + x.DOI : x.URL),
      doi: x.DOI || "",
      rank: i,
    });
  });
}

export function openalexUrl(q, rows, opts = {}) {
  const u = new URL("https://api.openalex.org/works");
  if (opts.mailto) u.searchParams.set("mailto", opts.mailto);
  if (opts.apiKey) u.searchParams.set("api_key", opts.apiKey);
  u.searchParams.set("search", q);
  u.searchParams.set("per_page", String(rows || 20));
  return u.toString();
}

// OpenAlex는 초록을 { 단어: [위치...] } 형태로 줍니다. 원래 문장으로 되돌립니다.
export function invertedToText(inv) {
  if (!inv) return "";
  const words = [];
  for (const [w, positions] of Object.entries(inv)) for (const p of positions) words[p] = w;
  return words.filter((w) => w !== undefined).join(" ");
}

export function parseOpenAlex(json) {
  const items = json?.results || [];
  return items.map((x, i) => {
    const doi = (x.doi || "").replace(/^https?:\/\/doi\.org\//i, "");
    return item({
      id: "openalex:" + (x.id || i),
      source: "openalex",
      title: stripTags(x.display_name || x.title),
      authors: (x.authorships || []).map((a) => a.author?.display_name),
      year: x.publication_year ? Number(x.publication_year) : null,
      venue: x.primary_location?.source?.display_name || "",
      abstract: invertedToText(x.abstract_inverted_index),
      url: x.primary_location?.landing_page_url || (doi ? "https://doi.org/" + doi : x.id),
      citations: x.cited_by_count,
      site: platformOf(x.primary_location?.landing_page_url, ...(x.locations || []).map((l) => l.landing_page_url)),
      doi,
      rank: i,
    });
  });
}


export function semanticScholarUrl(q, rows) {
  const u = new URL("https://api.semanticscholar.org/graph/v1/paper/search");
  u.searchParams.set("query", q);
  u.searchParams.set("limit", String(rows || 20));
  u.searchParams.set("fields", "title,authors,year,abstract,venue,url,externalIds,citationCount");
  return u.toString();
}

export function parseSemanticScholar(json) {
  return (json?.data || []).map((x, i) => {
    const doi = x.externalIds?.DOI || "";
    return item({
      id: "semanticscholar:" + (x.paperId || i),
      source: "semanticscholar",
      title: stripTags(x.title),
      authors: (x.authors || []).map((a) => a.name),
      year: x.year ? Number(x.year) : null,
      venue: x.venue || "",
      abstract: x.abstract || "",
      url: x.url || (doi ? "https://doi.org/" + doi : ""),
      citations: x.citationCount,
      doi,
      rank: i,
    });
  });
}

// 브라우저에서 직접 호출할 수 있는(CORS 허용, 키 불필요) 출처.
// 서버(Cloudflare)의 공용 IP가 요청 한도(HTTP 429)에 걸리면, 화면이 사용자의 브라우저에서 이 출처들을 다시 조회합니다.
export const BROWSER_SOURCES = {
  crossref: { url: (q) => crossrefUrl(q, 20), parse: parseCrossref },
  openalex: { url: (q) => openalexUrl(q, 20), parse: parseOpenAlex },
  semanticscholar: { url: (q) => semanticScholarUrl(q, 20), parse: parseSemanticScholar },
};

// 사이트에서 직접 검색하는 링크. 주소가 바뀌면 여기만 고치면 됩니다.
// 인증키가 없거나 공개 API가 없는 출처는 결과 대신 이 링크를 보여줍니다.
const enc = encodeURIComponent;
export const SITE_SEARCH = {
  kci: (q) => "https://www.kci.go.kr/kciportal/po/search/poTotalSearList.kci?poSearchBean.queryText=" + enc(q),
  dbpia: (q) => "https://www.dbpia.co.kr/search/topSearch?searchOption=all&query=" + enc(q),
  nanet: (q) => "https://dl.nanet.go.kr/search/searchInnerList.do?searchType=INNER_SEARCH&queryText=" + enc(q),
  riss: (q) => "https://www.riss.kr/search/Search.do?isDetailSearch=N&searchGubun=true&viewYn=OP&query=" + enc(q),
  koreascience: (q) => "https://koreascience.kr/search.page?keywords=" + enc(q),
  scienceon: (q) => "https://scienceon.kisti.re.kr/srch/selectPORSrchTotal.do?searchKeyword=" + enc(q),
  nlk: (q) => "https://www.nl.go.kr/NL/contents/search.do?kwd=" + enc(q),
  ntis: (q) => "https://www.ntis.go.kr/ThSearchTotalList.do?searchWord=" + enc(q),
  naver: (q) => "https://search.naver.com/search.naver?where=news&query=" + enc(q),
  nkis: (q) => "https://www.nkis.re.kr/total.do?query=" + enc(q),
  prism: (q) => "https://www.prism.go.kr/homepage/entire/retrieveEntireList.do?query=" + enc(q),
  kosis: (q) => "https://kosis.kr/search/search.do?query=" + enc(q),
  law: (q) => "https://www.law.go.kr/LSW/lsSc.do?query=" + enc(q),
};

export function siteSearchUrl(id, q) {
  return SITE_SEARCH[id] ? SITE_SEARCH[id](q) : "";
}

// 결과 위 "사이트에서 직접 검색" 상자에 항상 보여줄 사이트(키로 쓸 수 있는 검색 API가 없는 곳).
export const EXTRA_SITES = [
  { id: "scienceon", name: "ScienceON (KISTI)", group: "학술 논문" },
  { id: "nkis", name: "NKIS 국책연구기관 보고서", group: "정부 연구·통계·법령" },
  { id: "prism", name: "PRISM 정책연구", group: "정부 연구·통계·법령" },
];

// ── 뉴스 기사 ─────────────────────────────────────────
// 기사는 아래 주요 언론사·정부 보도자료만 보여줍니다(도메인 → 이름).
export const TRUSTED_PRESS = {
  "korea.kr": "정책브리핑(정부 보도자료)",
  "yna.co.kr": "연합뉴스", "newsis.com": "뉴시스", "news1.kr": "뉴스1",
  "kbs.co.kr": "KBS", "imbc.com": "MBC", "sbs.co.kr": "SBS", "ytn.co.kr": "YTN", "jtbc.co.kr": "JTBC",
  "chosun.com": "조선일보", "joongang.co.kr": "중앙일보", "donga.com": "동아일보", "hani.co.kr": "한겨레",
  "khan.co.kr": "경향신문", "hankookilbo.com": "한국일보", "seoul.co.kr": "서울신문", "kmib.co.kr": "국민일보",
  "segye.com": "세계일보", "munhwa.com": "문화일보", "hankyung.com": "한국경제", "mk.co.kr": "매일경제",
  "sedaily.com": "서울경제", "mt.co.kr": "머니투데이", "edaily.co.kr": "이데일리", "fnnews.com": "파이낸셜뉴스",
};

export function pressOf(url) {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return ""; }
  const key = Object.keys(TRUSTED_PRESS).find((d) => host === d || host.endsWith("." + d));
  return key ? TRUSTED_PRESS[key] : "";
}

// ── 신뢰도 ───────────────────────────────────────────
// 결과마다 "왜 믿을 만한지"를 근거와 함께 점수로 보여줍니다. 절대적인 품질 판정이 아니라,
// 어떤 경로로 검증된 자료인지(심사 학술지·공공기관 DB·DOI·피인용)를 한눈에 보여주기 위한 참고 지표입니다.
const SITE_BASE = {
  kci: [40, "KCI 등재(후보) 학술지 논문"],
  doaj: [35, "DOAJ 검증 오픈액세스 학술지"],
  dbpia: [30, "국내 학술 DB(DBpia) 수록"],
  koreascience: [30, "KISTI KoreaScience 수록"],
  scienceon: [30, "KISTI ScienceON 수록"],
  kiss: [30, "국내 학술 DB(KISS) 수록"],
  accesson: [30, "KISTI AccessON 오픈액세스 수록"],
  nkis: [40, "국책연구기관 보고서(NKIS)"],
  riss: [25, "RISS 수록"],
  nanet: [30, "국회도서관 소장 자료"],
  nlk: [30, "국립중앙도서관 소장 자료"],
  law: [65, "국가법령정보센터 공식 법령"],
  kosis: [60, "국가통계포털(KOSIS) 공식 통계"],
  ntis: [35, "국가R&D 과제 정보(NTIS)"],
};

export function reliability(x) {
  const reasons = [];
  let score = 0;
  const site = x.site || x.source;
  if (x.source === "arxiv") {
    // arXiv는 심사 전 원고가 많습니다. 학술지 게재 정보(journal_ref)나 DOI가 있으면 조금 더 줍니다.
    const published = x.doi || (x.venue && x.venue !== "arXiv 프리프린트");
    score += published ? 20 : 5;
    reasons.push(published ? "프리프린트(학술지 게재 정보 있음)" : "동료 심사 전 프리프린트");
  } else if (site === "news") {
    // 기사는 동료 심사를 거치지 않으므로 논문과 따로, 낮게 매깁니다. 정부 보도자료는 공식 자료로 봅니다.
    const gov = /정책브리핑/.test(x.venue);
    score += gov ? 60 : 40;
    reasons.push(gov ? "정부 공식 보도자료" : "주요 언론사 기사", "동료 심사 없음");
  } else if (SITE_BASE[site]) {
    score += SITE_BASE[site][0];
    reasons.push(SITE_BASE[site][1]);
  } else if (x.venue) {
    score += 25;
    reasons.push("학술지·학회 발표 자료");
  } else {
    score += 10;
    reasons.push("발표처 정보 없음");
  }
  if (x.doi) { score += 15; reasons.push("DOI 등록"); }
  const c = x.citations;
  if (c >= 100) score += 25; else if (c >= 20) score += 18; else if (c >= 5) score += 10; else if (c >= 1) score += 5;
  if (c >= 1) reasons.push(`피인용 ${c.toLocaleString("ko-KR")}회`);
  // 뉴스와 스크래핑한 KoreaScience 결과는 저자를 받지 않으므로 감점하지 않습니다.
  if (!x.authors?.length && site !== "news" && x.source !== "koreascience") { score -= 10; reasons.push("저자 정보 없음"); }
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 60 ? "high" : score >= 35 ? "mid" : "low";
  return { score, grade, label: { high: "높음", mid: "보통", low: "낮음" }[grade], reasons };
}
