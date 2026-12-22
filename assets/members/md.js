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
export const sourceHref = (s) => (s.path || "").startsWith("upload:") ? "#/uploads/doc/" + encodeURIComponent(s.path.slice(7))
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

export function sourceCards(T, sources) {
  if (!sources || !sources.length) return "";
  return `<div class="m-sources"><h3>${esc(T.sourcesTitle)}</h3><ol class="sources">${sources.map((s) =>
    `<li><a href="${sourceHref(s)}"><b>${s.n}</b><span>${esc(s.title)}${s.heading ? `<small>${esc(s.heading)}</small>` : ""}</span></a></li>`).join("")}</ol></div>`;
}
