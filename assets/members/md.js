// Small shared helpers: escaping, a safe Markdown subset for answers, citation links, dates.
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const LANG = document.documentElement.lang || "en";   // dates follow the page's language
export const $ = (id) => document.getElementById(id);
export const fmtDate = (d) => {
  if (!d) return "";
  const x = typeof d === "number" ? new Date(d) : new Date(String(d).length === 10 ? d + "T12:00:00Z" : d);
  return isNaN(x) ? "" : x.toLocaleDateString(LANG, { day: "numeric", month: "long", year: "numeric" });
};
export const fmtWhen = (ms) => {
  const x = new Date(ms), now = new Date();
  return x.toDateString() === now.toDateString() ? x.toLocaleTimeString(LANG, { hour: "numeric", minute: "2-digit" }) : fmtDate(ms);
};

// a conversation kept from before the single thread: the team's reply was "staff"; shown as a host's message
export const norm = (m) => (m.from === "staff" ? { ...m, from: "host" } : m);

// where a source opens: a post in Resources, a company document in Your uploads, a page of the public site on the site
export const sourceHref = (s) => (s.path || "").startsWith("taught:") ? "#/answered/" + encodeURIComponent(s.path.slice(7)) : (s.path || "").startsWith("upload:") ? "#/uploads/doc/" + encodeURIComponent(s.path.slice(7))
  : (s.path || "").startsWith("library:") ? "#/read/library/" + encodeURIComponent(s.path.slice(8)) : (s.path || "").startsWith("/site/") ? "../" + s.url : "#/read" + s.path;

// **bold**, *italic*, lists and paragraphs; [n] becomes a link once the sources are known
export function render(text, sources) {
  const byN = {}; (sources || []).forEach((s) => { byN[s.n] = s; });
  let html = esc(text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  html = html.replace(/\[(\d+)\]/g, (m, n) => {
    const s = byN[n]; if (!s) return sources ? "" : m;
    return `<a class="cite" href="${sourceHref(s)}" title="${esc(s.title)}">${n}</a>`;
  });
  return html.split(/\n{2,}/).map((block) => {
    const lines = block.split("\n").filter((l) => l.trim());
    const h = /^(#{1,4})\s+(.+)$/.exec(block.trim());
    if (h && lines.length === 1) { const n = Math.min(4, h[1].length + 1); return `<h${n}>${h[2]}</h${n}>`; }
    if (lines.length && lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l))) return "<ul>" + lines.map((l) => "<li>" + l.replace(/^\s*([-*]|\d+\.)\s/, "") + "</li>").join("") + "</ul>";
    return "<p>" + block.replace(/\n/g, "<br>") + "</p>";
  }).join("");
}

// what else there is on the subject, found but not used in the answer; a piece known by title only opens at its own address
function moreList(T, sources, more) {
  if (!more || !more.length) return "";
  const used = new Set(sources.filter((s) => !/^(upload:|library:|taught:|\/site\/)/.test(s.path || "")).map((s) => s.path)).size, fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const item = (p) => `<li><a href="${p.titleOnly && p.url ? esc(p.url) + '" target="_blank" rel="noopener' : sourceHref(p)}">${esc(p.title)}</a><small>${[fmtDate(p.date), p.titleOnly ? T.titleOnly : ""].filter(Boolean).map(esc).join(" · ")}</small></li>`;
  const list = [...more].sort((a, b) => (a.titleOnly ? 1 : 0) - (b.titleOnly ? 1 : 0));
  return `<div class="m-more"><h3>${esc(T.moreTitle)}</h3><p class="m-muted">${esc(fill(T.moreCount, { all: more.length + used, used }))}</p><ul>${list.slice(0, 5).map(item).join("")}</ul>${list.length > 5 ? `<details><summary>${esc(fill(T.moreShow, { n: list.length }))}</summary><ul>${list.slice(5).map(item).join("")}</ul></details>` : ""}</div>`;
}
export const answeredBy = (T, s) => T.answeredBy.replace("{by}", () => s.by).replace("{date}", () => fmtDate(s.date));
export function sourceCards(T, sources, more) {
  if (!sources || !sources.length) return "";
  return `<div class="m-sources"><h3>${esc(T.sourcesTitle)}</h3><ol class="sources">${sources.map((s) =>
    `<li><a href="${sourceHref(s)}"><b>${s.n}</b><span>${esc(s.title)}${s.source === "taught" ? `<small>${esc(answeredBy(T, s))}</small>` : s.heading ? `<small>${esc(s.heading)}</small>` : ""}</span></a></li>`).join("")}</ol></div>${moreList(T, sources, more)}`;
}
