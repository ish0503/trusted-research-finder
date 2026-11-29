// Cloudflare Pages Function: GET /api/search?q=검색어
// 기관 인증키는 Cloudflare 환경변수(Secrets)에만 두고 브라우저로 보내지 않습니다.
// 브라우저에서 기관 API를 직접 부르면 CORS에 막히므로, 이 함수가 대신 호출해 한 번에 돌려줍니다.
import { searchAll } from "../../lib/search.js";

const CACHE_SECONDS = 300;

function json(body, status, env, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
      ...extra,
    },
  });
}

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim();
  if (!q) return json({ error: "검색어를 입력해 주세요." }, 400, env);
  if (q.length > 200) return json({ error: "검색어는 200자 이내로 입력해 주세요." }, 400, env);

  // 같은 검색어는 5분 동안 Cloudflare 캐시에서 바로 돌려줘 기관 API 호출 한도를 아낍니다.
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(`${url.origin}/api/search?q=${encodeURIComponent(q)}`);
  const hit = cache && (await cache.match(cacheKey));
  if (hit) return hit;

  const data = await searchAll(q, { env });
  const res = json(data, 200, env, { "Cache-Control": `public, max-age=${CACHE_SECONDS}` });
  // 실패한 출처가 하나라도 있으면(예: 429 요청 한도) 캐시하지 않아, 다음 검색 때 다시 시도되게 합니다.
  if (cache && !data.sources.some((s) => s.state === "error")) waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

export function onRequestOptions({ env }) {
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*", "Access-Control-Allow-Methods": "GET, OPTIONS" },
  });
}

// 메서드별 처리. GET/OPTIONS 외의 요청은 거절합니다.
export function onRequest(context) {
  const m = context.request.method;
  if (m === "GET") return onRequestGet(context);
  if (m === "OPTIONS") return onRequestOptions(context);
  return json({ error: "GET 요청만 허용됩니다." }, 405, context.env);
}
