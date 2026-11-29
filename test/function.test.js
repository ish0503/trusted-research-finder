import test from "node:test";
import assert from "node:assert";
import { onRequestGet } from "../functions/api/search.js";

test("/api/search: 검색어가 없으면 400", async () => {
  const res = await onRequestGet({ request: new Request("https://x.dev/api/search"), env: {}, waitUntil() {} });
  assert.equal(res.status, 400);
});

test("/api/search: 키 없는 기관은 not_configured, 공개 DB는 결과를 돌려준다", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).includes("arxiv") || String(url).includes("news.google")) return new Response("<feed></feed>");
    const body = String(url).includes("crossref") ? { message: { items: [{ DOI: "10.1/a", title: ["A"] }] } } : { results: [], data: [] };
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  });
  const res = await onRequestGet({ request: new Request("https://x.dev/api/search?q=청년"), env: { ALLOWED_ORIGIN: "https://me.github.io" }, waitUntil() {} });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://me.github.io");
  const data = await res.json();
  assert.equal(data.results.length, 1);
  assert.deepEqual(data.sources.map((s) => s.state), ["link", "link", "link", "link", "link", "link", "link", "link", "link", "ok", "ok", "ok", "ok", "ok", "link", "ok"]);
});

test("/api/search: 200자 초과 검색어는 400, GET 외 요청은 405", async () => {
  const long = "가".repeat(201);
  const res = await onRequestGet({ request: new Request("https://x.dev/api/search?q=" + long), env: {}, waitUntil() {} });
  assert.equal(res.status, 400);
  const { onRequest } = await import("../functions/api/search.js");
  assert.equal(onRequest({ request: new Request("https://x.dev/api/search", { method: "POST" }), env: {} }).status, 405);
});
