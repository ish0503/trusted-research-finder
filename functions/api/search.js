// Cloudflare Pages Function: GET /api/search?q=...
// Server-side proxy for Crossref's public scholarly metadata API.
// Institution-specific adapters can be added here when official API credentials are available.
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60, s-maxage=300",
  "x-content-type-options": "nosniff",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim();
  if (!q) return json({ error: "검색어를 입력해 주세요." }, 400);
  if (q.length > 200) return json({ error: "검색어는 200자 이내로 입력해 주세요." }, 400);

  const endpoint = new URL("https://api.crossref.org/works");
  endpoint.searchParams.set("query.bibliographic", q);
  endpoint.searchParams.set("rows", "30");
  endpoint.searchParams.set(
    "select",
    "DOI,title,author,published,published-print,issued,container-title,publisher,URL,abstract,type"
  );

  try {
    const upstream = await fetch(endpoint.toString(), {
      headers: {
        "Accept": "application/json",
        "User-Agent": "TrustedResearchFinder/1.0 (personal research portfolio)",
      },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!upstream.ok) {
      return json({ error: "Crossref 자료 제공처에서 오류가 발생했습니다.", upstreamStatus: upstream.status }, 502);
    }
    const payload = await upstream.json();
    const items = payload?.message?.items || [];
    return json({
      query: q,
      source: "Crossref",
      totalResults: payload?.message?.["total-results"] ?? items.length,
      items,
      retrievedAt: new Date().toISOString(),
    });
  } catch {
    return json({ error: "학술자료 제공처에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 502);
  }
}

export async function onRequest(context) {
  if (context.request.method !== "GET") {
    return json({ error: "GET 요청만 허용됩니다." }, 405);
  }
  return onRequestGet(context);
}
