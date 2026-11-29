// 의존성 없이 기관 API의 XML 응답에서 필요한 값만 꺼내기 위한 작은 도우미.
// 범용 XML 파서가 아니며, 같은 이름의 태그가 자기 자신 안에 중첩되지 않는 응답을 전제로 합니다.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decode(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

const INLINE_TAG = /<\/?(em|b|strong|i|mark|span|font|sup|sub)\b[^>]*>/gi;

// 태그를 지우고 공백을 정리한 사람이 읽을 텍스트.
export function clean(s) {
  // CDATA 안에 HTML이 들어 있는 경우가 있어, 먼저 풀고 태그를 지운 뒤 한 번 더 디코드합니다.
  const unwrapped = String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // 강조 표시 같은 글자 사이 태그(<em>, <b> 등)는 붙여서 지우고, 나머지 태그는 공백으로 바꿉니다.
  const strip = (t) => t.replace(INLINE_TAG, "").replace(/<[^>]*>/g, " ");
  return strip(decode(strip(unwrapped))).replace(/\s+/g, " ").trim();
}

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// <tag ...>inner</tag> 블록들을 { attrs, inner } 로 돌려줍니다.
export function blocks(xml, tag) {
  const re = new RegExp(`<${escRe(tag)}(\\s[^>]*)?>([\\s\\S]*?)</${escRe(tag)}>`, "gi");
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push({ attrs: parseAttrs(m[1] || ""), inner: m[2] });
  return out;
}

function parseAttrs(s) {
  const out = {};
  const re = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(s))) out[m[1]] = decode(m[3] ?? m[4]);
  return out;
}

// 첫 번째로 일치하는 태그의 텍스트. 없으면 "".
export function text(xml, tag) {
  const b = blocks(xml, tag)[0];
  return b ? clean(b.inner) : "";
}
