// Resources: the consultant's own pieces (the site's index, members/resources.json) and the member library (Firestore
// library/, files in Storage, members only). The shelves are the consultant's (consultant.json, shelves):
//   { key, label, types: [..] } pieces of those types · { video: true } pieces with a video
//   { library: true } the member library, or one kind of it with "kind"
// A piece with page: true is a page of this site and opens here; any other piece shows its summary and links out.
import { esc, fmtDate, render } from "./md.js?v=85aaa15032";
import * as chat from "./chat.js?v=85aaa15032";

let index = null;
const items = (ctx) => index ||= fetch(ctx.SITE + "members/resources.json").then((r) => r.json()).then((j) => j.items);
const fits = (s, i) => !s.library && (s.video ? !!i.video : (s.types || []).includes(i.type));
const shelfOf = (ctx, it) => ctx.T.shelves.find((s) => it && fits(s, it)) || ctx.T.shelves[0];
const libraryShelf = (ctx, d) => ctx.T.shelves.find((s) => s.library && (!s.kind || s.kind === d.kind)) || ctx.T.shelves[0];
async function library(ctx, kind) {
  const { F, db } = ctx, c = F.collection(db, "library"), s = await F.getDocs(kind ? F.query(c, F.where("kind", "==", kind)) : c);
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

export async function shelf(ctx, main, key) {
  const T = ctx.T, S = T.shelves.find((s) => s.key === key) || T.shelves[0], head = `<p class="eyebrow">${esc(T.resources)}</p><h1>${esc(S.label)}</h1>`;
  main.innerHTML = head + `<p class="m-muted">…</p>`;
  const list = S.library ? await library(ctx, S.kind) : (await items(ctx)).filter((i) => fits(S, i));
  const tags = [...new Set(list.flatMap((i) => i.tags || []))].sort((a, b) => a.localeCompare(b));
  main.innerHTML = head + (list.length ? `<div class="m-tools"><label class="visually-hidden" for="m-find">${esc(T.search)}</label><input id="m-find" type="search" placeholder="${esc(T.search)}">
      ${tags.length ? `<label class="visually-hidden" for="m-tag">${esc(T.allTopics)}</label><select id="m-tag"><option value="">${esc(T.allTopics)}</option>${tags.map((t) => `<option>${esc(t)}</option>`).join("")}</select>` : ""}</div>
      <p class="m-count" id="m-count" aria-live="polite"></p><ul class="m-grid" id="m-list"></ul>` : `<p class="m-empty">${esc(S.library ? T.noneLibrary : T.none)}</p>`);
  if (!list.length) return;
  const find = main.querySelector("#m-find"), tagEl = main.querySelector("#m-tag");
  const draw = () => {
    const q = find.value.toLowerCase(), tag = tagEl?.value || "";
    const shown = list.filter((i) => (!q || (i.title + " " + (i.summary || "")).toLowerCase().includes(q)) && (!tag || (i.tags || []).includes(tag)));
    main.querySelector("#m-count").textContent = shown.length ? `${shown.length} ${T.items}` : T.noMatch;
    main.querySelector("#m-list").innerHTML = shown.map((i) => card(ctx, S, i)).join("");
  };
  find.addEventListener("input", draw); tagEl?.addEventListener("change", draw); draw();
}
function card(ctx, S, i) {
  const img = i.image ? `<div class="thumb"><img src="${esc(/^https?:/.test(i.image) ? i.image : ctx.SITE + i.image)}" alt="" loading="lazy" decoding="async">${S.video ? `<span class="play">▶ ${esc(ctx.T.video)}</span>` : ""}</div>` : "";
  return `<li><a href="${i.path ? "#/read" + i.path : "#/read/library/" + encodeURIComponent(i.id)}">${img}<div class="txt"><h2>${esc(i.title)}</h2>${i.date ? `<time>${fmtDate(i.date)}</time>` : ""}${i.summary && !img ? `<small>${esc(i.summary)}</small>` : ""}</div></a></li>`;
}

export async function read(ctx, main, path) {
  const T = ctx.T;
  if (path.startsWith("/library/")) return readLibrary(ctx, main, decodeURIComponent(path.slice(9)));
  const all = await items(ctx), it = all.find((i) => i.path === path), S = shelfOf(ctx, it), back = `<a class="m-back" href="#/resources/${S.key}">← ${esc(S.label)}</a>`;
  if (!it) return ctx.go("#/resources/" + S.key);
  if (it.page) return readPage(ctx, main, it, S, back, all);
  // something the assistant can answer about: a piece it has read (not one for paying readers, not another site's)
  const own = path.startsWith("/posts/");
  main.innerHTML = `${back}<article class="m-read"><h1>${esc(it.title)}</h1>
    <div class="meta"><span>${esc(it.label)}</span>${it.date ? `<time>${fmtDate(it.date)}</time>` : ""}${it.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>
    ${it.summary ? `<p class="lede">${esc(it.summary)}</p>` : ""}<p class="m-muted">${esc(it.paid ? T.paidNote : own ? T.summaryNote : "")}</p>
    <div class="m-read-actions"><a class="btn btn-primary" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(own ? T.readOn : T.openIt)}</a>${own && !it.paid ? `<button class="btn btn-ghost" type="button" id="m-ask-about">${esc(T.askAbout)}</button>` : ""}</div></article>${relatedList(ctx, it, all)}`;
  askAbout(ctx, main, it.title);
}
// what to read next: other pieces of this site, each with the reason (core/topics/map.mjs)
function relatedList(ctx, it, all) {
  const T = ctx.T, list = (it.related || []).map((r) => ({ ...r, to: all.find((i) => i.path === r.path) })).filter((r) => r.to);
  return !list.length ? "" : `<section class="m-next" aria-labelledby="m-next-title"><h2 id="m-next-title">${esc(T.relatedTitle)}</h2><p class="m-muted">${esc(T.relatedNote)}</p><ul>${list.map((r) =>
    `<li><a href="#/read${esc(r.path)}">${esc(r.to.title)}</a>${T.relatedKinds[r.kind] ? `<span>${esc(T.relatedKinds[r.kind])}</span>` : ""}<p>${esc(r.why)}</p></li>`).join("")}</ul></section>`;
}
const askAbout = (ctx, main, title) => main.querySelector("#m-ask-about")?.addEventListener("click", () => chat.prefill(ctx.T.askAboutPrefix.replace("{title}", title)));

// a page of this site: its article is taken out and read here
async function readPage(ctx, main, it, S, back, all) {
  const T = ctx.T; main.innerHTML = back + `<p class="m-muted">…</p>`;
  const url = new URL(ctx.SITE + it.path.replace(/^\//, "") + "/", location.href);
  const html = await fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
  const doc = new DOMParser().parseFromString(html, "text/html"), article = doc.querySelector(".article-body article") || doc.querySelector("main");
  const title = doc.querySelector("h1")?.textContent || it.title;
  // links and images were relative to the page: make them work from here, and keep the site's own pieces inside the app
  article.querySelectorAll("img[src]").forEach((im) => { im.src = new URL(im.getAttribute("src"), url).href; im.loading = "lazy"; });
  article.querySelectorAll("a[href]").forEach((a) => {
    const abs = new URL(a.getAttribute("href"), url), site = new URL(ctx.SITE, location.href);
    const p = abs.origin === site.origin && abs.pathname.startsWith(site.pathname) ? "/" + abs.pathname.slice(site.pathname.length).replace(/\/$/, "") : null;
    if (p && all.some((i) => i.path === p)) a.setAttribute("href", "#/read" + p); else { a.href = abs.href; a.target = "_blank"; a.rel = "noopener"; }
  });
  main.innerHTML = `${back}<article class="m-read"><p class="eyebrow">${esc(S.label)}</p><h1>${esc(title)}</h1>
    <div class="meta">${it.date ? `<time>${fmtDate(it.date)}</time>` : ""}${(it.tags || []).slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join("")}</div>
    <div class="m-read-actions"><button class="btn btn-primary" type="button" id="m-ask-about">${esc(T.askAbout)}</button></div><div id="m-article"></div></article>${relatedList(ctx, it, all)}`;
  main.querySelector("#m-article").append(...article.childNodes); askAbout(ctx, main, title);
  // a video player loads only after a click, as on the site
  main.querySelectorAll(".embed-slot[data-embed]").forEach((slot) => slot.querySelector("button")?.addEventListener("click", () => {
    const f = document.createElement("iframe");
    f.src = slot.getAttribute("data-embed").replace("www.youtube.com", "www.youtube-nocookie.com") + "&autoplay=1";
    f.title = slot.getAttribute("data-title") || T.video; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
    slot.innerHTML = ""; slot.appendChild(f);
  }));
}

async function readLibrary(ctx, main, id) {
  const T = ctx.T, { F, db } = ctx, s = await F.getDoc(F.doc(db, "library", id));
  if (!s.exists()) { main.innerHTML = `<p class="status err">${esc(T.loadFailedItem)}</p>`; return; }
  const d = s.data(), S = libraryShelf(ctx, d);
  main.innerHTML = `<a class="m-back" href="#/resources/${S.key}">← ${esc(S.label)}</a>
    <article class="m-read"><h1>${esc(d.title)}</h1><div class="meta">${d.date ? `<time>${fmtDate(d.date)}</time>` : ""}</div>
    <div class="m-read-actions"><button class="btn btn-primary" type="button" id="m-ask-about">${esc(T.askAbout)}</button>${d.file ? `<button class="btn btn-ghost" type="button" id="m-dl">${esc(T.download)}</button>` : ""}</div>
    ${d.summary ? `<p class="lede">${esc(d.summary)}</p>` : ""}<div class="prose">${d.md ? render(d.md) : ""}</div></article>`;
  askAbout(ctx, main, d.title);
  main.querySelector("#m-dl")?.addEventListener("click", async () => {
    const St = await import(ctx.SDK + "firebase-storage.js");
    window.open(await St.getDownloadURL(St.ref(St.getStorage(ctx.app), d.file)), "_blank", "noopener");
  });
}
