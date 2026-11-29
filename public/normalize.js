// 인증키 없이 브라우저에서도 바로 호출할 수 있는 공개 학술 메타데이터(Crossref, OpenAlex)의
// 요청 주소와 응답 정규화. 브라우저(<script type="module">)와 Cloudflare Functions 양쪽에서 같은 코드를 씁니다.
export function stripTags(s) {
  return String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function item(fields) {
  return {
    id: fields.id,
    source: fields.source,
    title: fields.title || "제목 정보 없음",
    authors: (fields.authors || []).filter(Boolean),
    year: Number.isFinite(fields.year) ? fields.year : null,
    venue: fields.venue || "",
    abstract: fields.abstract || "",
    url: fields.url || "",
    doi: fields.doi || "",
    rank: fields.rank ?? 0,
  };
}

export function crossrefUrl(q, rows) {
  const u = new URL("https://api.crossref.org/works");
  u.searchParams.set("query.bibliographic", q);
  u.searchParams.set("rows", String(rows || 20));
  u.searchParams.set("select", "DOI,title,author,published,published-print,issued,container-title,publisher,URL,abstract");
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
      url: x.DOI ? "https://doi.org/" + x.DOI : x.URL,
      doi: x.DOI || "",
      rank: i,
    });
  });
}

export function openalexUrl(q, rows) {
  const u = new URL("https://api.openalex.org/works");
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
      doi,
      rank: i,
    });
  });
}


// 인증키가 없거나 공개 API가 없는 국내 출처는 결과 대신 "그 사이트에서 직접 검색" 링크를 보여줍니다.
// 사이트 검색 주소가 바뀌면 여기만 고치면 됩니다.
export const SITE_SEARCH = {
  kci: (q) => "https://www.kci.go.kr/kciportal/po/search/poTotalSearList.kci?poSearchBean.queryText=" + encodeURIComponent(q),
  dbpia: (q) => "https://www.dbpia.co.kr/search/topSearch?searchOption=all&query=" + encodeURIComponent(q),
  nanet: (q) => "https://dl.nanet.go.kr/search/searchInnerList.do?searchType=INNER_SEARCH&queryText=" + encodeURIComponent(q),
  riss: (q) => "https://www.riss.kr/search/Search.do?isDetailSearch=N&searchGubun=true&viewYn=OP&query=" + encodeURIComponent(q),
};

export function siteSearchUrl(id, q) {
  return SITE_SEARCH[id] ? SITE_SEARCH[id](q) : "";
}
