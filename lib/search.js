// 여러 출처를 동시에 조회해 결과와 출처별 상태를 한꺼번에 돌려줍니다.
import { SOURCES } from "./sources.js";
import { siteSearchUrl } from "../public/normalize.js";

const TIMEOUT_MS = 12000;
export const RETRY_DELAY_MS = 800;
const USER_AGENT = "trusted-research-finder/1.0 (+https://github.com/ish0503/trusted-research-finder)";

function linkStatus(src, q, message) {
  return { status: { id: src.id, name: src.name, state: "link", count: 0, searchUrl: siteSearchUrl(src.id, q), message }, items: [] };
}

async function fetchSource(src, q, env, fetchImpl) {
  const key = src.env ? env[src.env] : undefined;
  // 인증키가 없거나 공개 API가 없는 출처는 결과 대신 그 사이트의 검색 링크를 돌려줍니다.
  if (src.linkOnly || (src.env && !key)) {
    const message = src.linkOnly ? "공개 API 없음" : `${src.env} 인증키 없음`;
    return { status: { id: src.id, name: src.name, state: "link", count: 0, searchUrl: siteSearchUrl(src.id, q), message }, items: [] };
  }
  try {
    const res = await fetchWithRetry(src.buildUrl(q, key, env), {
      headers: { Accept: src.format === "json" ? "application/json" : "application/xml, text/xml", "User-Agent": USER_AGENT, ...(src.headers ? src.headers(env) : {}) },
    }, fetchImpl);
    if (!res.ok) {
      const err = new Error(res.status === 429 ? "요청이 많아 잠시 제한됨" : `응답 오류 (HTTP ${res.status})`);
      err.code = res.status;
      throw err;
    }
    const body = src.format === "json" ? await res.json() : await res.text();
    const items = src.parse(body).filter((x) => x.title);
    // 스크래핑 출처는 결과를 하나도 못 읽으면(화면 구조 변경 등) 검색 버튼으로 돌아갑니다.
    if (src.fallbackLink && !items.length) return linkStatus(src, q, "결과를 읽지 못해 사이트 검색으로 안내");
    return { status: { id: src.id, name: src.name, state: "ok", count: items.length }, items };
  } catch (e) {
    const message = e.name === "AbortError" ? "응답 시간이 초과되었습니다." : e.message || "알 수 없는 오류";
    if (src.fallbackLink) return linkStatus(src, q, message);
    return { status: { id: src.id, name: src.name, state: "error", count: 0, code: e.code || 0, message }, items: [] };
  }
}

// 요청 한도(429)나 일시 장애(503)면 잠깐 기다렸다 한 번만 다시 시도합니다.
async function fetchWithRetry(url, init, fetchImpl) {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetchImpl(url, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (attempt >= 1 || (res.status !== 429 && res.status !== 503)) return res;
    const after = Number(res.headers?.get?.("Retry-After"));
    await new Promise((r) => setTimeout(r, Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : RETRY_DELAY_MS, 2000)));
  }
}

// 같은 논문이 여러 출처에서 오면 목록 앞쪽(국내 출처 우선) 것 하나만 남깁니다.
// DOI가 같거나, DOI가 없더라도 제목(공백·기호 무시)과 발행연도가 같으면 같은 논문으로 봅니다.
export function dedupe(items) {
  const seen = new Set();
  const titleKey = (x) => x.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") + "|" + (x.year ?? "");
  return items.filter((x) => {
    const keys = [x.doi && "doi:" + x.doi.toLowerCase(), x.title.length >= 8 && "t:" + titleKey(x)].filter(Boolean);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

export async function searchAll(q, { env = {}, fetchImpl = fetch, only } = {}) {
  const list = only?.length ? SOURCES.filter((s) => only.includes(s.id)) : SOURCES;
  const settled = await Promise.all(list.map((s) => fetchSource(s, q, env, fetchImpl)));
  return {
    query: q,
    sources: settled.map((r) => r.status),
    results: dedupe(settled.flatMap((r) => r.items)),
  };
}
