// GET /api/sources : 출처별 인증키 설정 여부(키 값은 보내지 않음)
import { SOURCES } from "../../lib/sources.js";

export function onRequestGet({ env }) {
  const body = SOURCES.map((s) => ({ id: s.id, name: s.name, configured: !s.env || !!env[s.env] }));
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*" },
  });
}
