// Cloudflare Workers 진입점 (Workers & Pages → Worker 로 배포할 때 사용, `wrangler deploy`).
// /api/* 는 functions/ 의 핸들러를 그대로 쓰고, 나머지는 public/ 의 정적 파일을 돌려줍니다.
// Cloudflare Pages 로 배포하면 이 파일 대신 functions/ 폴더가 자동으로 쓰입니다.
import * as search from "./functions/api/search.js";
import * as sources from "./functions/api/sources.js";

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
    if (pathname === "/api/search") return search.onRequest(context);
    if (pathname === "/api/sources") return sources.onRequestGet(context);
    return env.ASSETS.fetch(request);
  },
};
