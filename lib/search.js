// 여러 출처를 동시에 조회해 결과와 출처별 상태를 한꺼번에 돌려줍니다.
import { SOURCES } from "./sources.js";

const TIMEOUT_MS = 12000;

async function fetchSource(src, q, env, fetchImpl) {
  const key = src.env ? env[src.env] : undefined;
  if (src.env && !key) {
    return { status: { id: src.id, name: src.name, state: "not_configured", count: 0, message: `${src.env} 인증키가 설정되지 않았습니다.` }, items: [] };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(src.buildUrl(q, key), {
      signal: ctrl.signal,
      headers: { Accept: src.format === "json" ? "application/json" : "application/xml, text/xml", "User-Agent": "trusted-research-finder/1.0" },
    });
    if (!res.ok) throw new Error(`응답 오류 (HTTP ${res.status})`);
    const body = src.format === "json" ? await res.json() : await res.text();
    const items = src.parse(body).filter((x) => x.title);
    return { status: { id: src.id, name: src.name, state: "ok", count: items.length }, items };
  } catch (e) {
    const message = e.name === "AbortError" ? "응답 시간이 초과되었습니다." : e.message || "알 수 없는 오류";
    return { status: { id: src.id, name: src.name, state: "error", count: 0, message }, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

// 같은 DOI가 여러 출처에 있으면 목록 앞쪽(국내 출처 우선) 것 하나만 남깁니다.
export function dedupe(items) {
  const seen = new Set();
  return items.filter((x) => {
    if (!x.doi) return true;
    const k = x.doi.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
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
