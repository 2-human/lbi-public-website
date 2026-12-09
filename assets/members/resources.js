// Resources: LBI's articles, podcast episodes and videos (the public site's own index, members/resources.json), and
// the member-only shelves, white papers and strategy templates (Firestore library/, Storage library/, members only).
import { esc, fmtDate, render } from "./md.js?v=dc45cd6615";
import * as chat from "./chat.js?v=dc45cd6615";

const SHELVES = {
  articles: { title: "articles", from: "site", pick: (i) => i.kind === "article" },
  podcast: { title: "podcast", from: "site", pick: (i) => i.kind === "episode" },
  videos: { title: "videos", from: "site", pick: (i) => !!i.video },
  "white-papers": { title: "whitePapers", from: "library", kind: "white-paper" },
  templates: { title: "templates", from: "library", kind: "template" },
};
let index = null;
export async function items(ctx) {
  if (!index) index = fetch(ctx.SITE + "members/resources.json").then((r) => r.json()).then((j) => j.items);
  return index;
}

async function library(ctx, kind) {
  const { F, db } = ctx;
  const s = await F.getDocs(F.query(F.collection(db, "library"), F.where("kind", "==", kind)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

export async function shelf(ctx, main, key) {
  const T = ctx.T, S = SHELVES[key] || SHELVES.articles;
  main.innerHTML = `<p class="eyebrow">${esc(T.resources)}</p><h1>${esc(T[S.title])}</h1><p class="m-muted">…</p>`;
  const list = S.from === "site" ? (await items(ctx)).filter(S.pick) : await library(ctx, S.kind);
  const tags = [...new Set(list.flatMap((i) => i.tags || []))].sort((a, b) => a.localeCompare(b));
  main.innerHTML = `<p class="eyebrow">${esc(T.resources)}</p><h1>${esc(T[S.title])}</h1>
    ${list.length ? `<div class="m-tools"><label class="visually-hidden" for="m-find">${esc(T.search)}</label><input id="m-find" type="search" placeholder="${esc(T.search)}">
      ${tags.length ? `<label class="visually-hidden" for="m-tag">${esc(T.allTopics)}</label><select id="m-tag"><option value="">${esc(T.allTopics)}</option>${tags.map((t) => `<option>${esc(t)}</option>`).join("")}</select>` : ""}</div>
      <p class="m-count" id="m-count"></p><ul class="m-grid" id="m-list"></ul>`
    : `<p class="m-empty">${esc(S.from === "library" ? T.noneLbi : T.none)}</p>`}`;
  if (!list.length) return;
  const draw = () => {
    const q = (main.querySelector("#m-find").value || "").toLowerCase(), tag = main.querySelector("#m-tag")?.value || "";
    const shown = list.filter((i) => (!q || i.title.toLowerCase().includes(q)) && (!tag || (i.tags || []).includes(tag)));
    main.querySelector("#m-count").textContent = shown.length ? `${shown.length} ${T.items}` : T.noMatch;
    main.querySelector("#m-list").innerHTML = shown.map((i) => card(ctx, i, key)).join("");
  };
  main.querySelector("#m-find").addEventListener("input", draw);
  main.querySelector("#m-tag")?.addEventListener("change", draw);
  draw();
}

function card(ctx, i, key) {
  const href = i.path ? "#/read" + i.path : "#/read/library/" + encodeURIComponent(i.id);
  const img = i.image ? `<div class="thumb"><img src="${esc(i.image.startsWith("http") ? i.image : ctx.SITE + i.image)}" alt="" loading="lazy" decoding="async">${key === "videos" ? `<span class="play">▶ Video</span>` : ""}</div>` : "";
  return `<li><a href="${href}">${img}<div class="txt"><h3>${esc(i.title)}</h3>${i.date ? `<time>${fmtDate(i.date)}</time>` : ""}${i.summary && !img ? `<small>${esc(i.summary)}</small>` : ""}</div></a></li>`;
}

// An item opens in the main column: a site page is fetched and its article taken out; a library item from Firestore.
export async function read(ctx, main, path) {
  const T = ctx.T;
  if (path.startsWith("/library/")) return readLibrary(ctx, main, decodeURIComponent(path.slice(9)));
  const all = await items(ctx), it = all.find((i) => i.path === path);
  const shelfKey = it ? (it.kind === "episode" ? "podcast" : "articles") : "articles";
  main.innerHTML = `<a class="m-back" href="#/resources/${shelfKey}">← ${esc(T[SHELVES[shelfKey].title])}</a><p class="m-muted">…</p>`;
  const url = new URL(ctx.SITE + path.replace(/^\//, "") + "/", location.href);
  const html = await fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const article = doc.querySelector(".article-body article") || doc.querySelector("main");
  const title = doc.querySelector("h1")?.textContent || it?.title || "";
  // links and images were relative to the page: make them work from here, and keep LBI's own posts inside the app
  article.querySelectorAll("img[src]").forEach((im) => { im.src = new URL(im.getAttribute("src"), url).href; im.loading = "lazy"; });
  article.querySelectorAll("a[href]").forEach((a) => {
    const abs = new URL(a.getAttribute("href"), url), site = new URL(ctx.SITE, location.href);
    const p = abs.origin === site.origin && abs.pathname.startsWith(site.pathname) ? "/" + abs.pathname.slice(site.pathname.length).replace(/\/$/, "") : null;
    if (p && all.some((i) => i.path === p)) a.setAttribute("href", "#/read" + p);
    else { a.href = abs.href; a.target = "_blank"; a.rel = "noopener"; }
  });
  main.innerHTML = `<a class="m-back" href="#/resources/${shelfKey}">← ${esc(T[SHELVES[shelfKey].title])}</a>
    <article class="m-read"><p class="eyebrow">${esc(it?.kind === "episode" ? T.podcast : T.articles)}</p><h1>${esc(title)}</h1>
    <div class="meta">${it?.date ? `<time>${fmtDate(it.date)}</time>` : ""}${(it?.tags || []).slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join("")}</div>
    <div class="m-read-actions"><button class="btn btn-primary" type="button" id="m-ask-about">${esc(T.askAbout)}</button></div>
    <div id="m-article"></div></article>`;
  main.querySelector("#m-article").append(...article.childNodes);
  main.querySelector("#m-ask-about").addEventListener("click", () => chat.prefill(T.askAboutPrefix.replace("{title}", title)));
  // a video player loads only after a click, as on the site
  main.querySelectorAll(".embed-slot[data-embed]").forEach((slot) => slot.querySelector("button")?.addEventListener("click", () => {
    const f = document.createElement("iframe");
    f.src = slot.getAttribute("data-embed").replace("www.youtube.com", "www.youtube-nocookie.com") + "&autoplay=1";
    f.title = slot.getAttribute("data-title") || "Video"; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
    slot.innerHTML = ""; slot.appendChild(f);
  }));
}

async function readLibrary(ctx, main, id) {
  const T = ctx.T, { F, db } = ctx;
  const s = await F.getDoc(F.doc(db, "library", id));
  if (!s.exists()) { main.innerHTML = `<p class="status err">${esc(T.loadFailedItem)}</p>`; return; }
  const d = s.data(), back = d.kind === "template" ? "templates" : "white-papers";
  main.innerHTML = `<a class="m-back" href="#/resources/${back}">← ${esc(T[SHELVES[back].title])}</a>
    <article class="m-read"><p class="eyebrow">${esc(T[SHELVES[back].title])}</p><h1>${esc(d.title)}</h1><div class="meta">${d.date ? `<time>${fmtDate(d.date)}</time>` : ""}</div>
    <div class="m-read-actions"><button class="btn btn-primary" type="button" id="m-ask-about">${esc(T.askAbout)}</button>${d.file ? `<button class="btn btn-ghost" type="button" id="m-dl">${esc(T.download)}</button>` : ""}</div>
    ${d.summary ? `<p class="lede">${esc(d.summary)}</p>` : ""}<div class="prose" id="m-article">${d.md ? render(d.md) : ""}</div></article>`;
  main.querySelector("#m-ask-about").addEventListener("click", () => chat.prefill(T.askAboutPrefix.replace("{title}", d.title)));
  main.querySelector("#m-dl")?.addEventListener("click", async () => {
    const S = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js");
    window.open(await S.getDownloadURL(S.ref(S.getStorage(ctx.app), d.file)), "_blank", "noopener");
  });
}
