// Your uploads: the company's own space. Folders and document records live in Firestore (tenants/{company}/folders,
// docs), the files in Storage (tenants/{company}/uploads/{doc}/{file}); the rules let a member touch only their own
// company. The ingest service turns each file into Markdown, search passages and graph links; a document's text is
// read back through the chat service (/docs/{id}), never straight from the private bucket.
import { esc, render, fmtDate } from "./md.js?v=7c6534b07a";
import * as chat from "./chat.js?v=7c6534b07a";

const EXT = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text", rtf: "application/rtf", txt: "text/plain", md: "text/markdown" };
const MAX = 20 * 1024 * 1024;
const S = { folders: null, docs: null, stop: null, tenant: null, parts: [], progress: {} };
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
const links = (g, T) => g.site || g[T.id] || [];   // records written before the core used the hub's id as the field name
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));

function watch(ctx) {
  if (S.stop && S.tenant === ctx.tenant) return;
  if (S.stop) S.stop();
  const { F, db } = ctx, base = `tenants/${ctx.tenant}`;
  S.tenant = ctx.tenant; S.folders = null; S.docs = null;
  const again = () => { if (location.hash.startsWith("#/uploads") && S.folders && S.docs) draw(ctx); };
  const a = F.onSnapshot(F.collection(db, base + "/folders"), (s) => { S.folders = s.docs.map((d) => ({ id: d.id, ...d.data() })); again(); }, () => { S.folders = []; again(); });
  const b = F.onSnapshot(F.collection(db, base + "/docs"), (s) => { S.docs = s.docs.map((d) => ({ id: d.id, ...d.data() })); again(); }, () => { S.docs = []; again(); });
  S.stop = () => { a(); b(); };
}

export function view(ctx, main, parts = []) {
  S.parts = parts;
  if (!ctx.tenant || ctx.role !== "member") { main.innerHTML = head(ctx) + `<p class="m-empty">${esc(ctx.T.noCompany)}</p>`; return; }
  watch(ctx);
  if (!S.folders || !S.docs) { main.innerHTML = head(ctx) + `<p class="status">${esc(ctx.T.loading || "…")}</p>`; return; }
  draw(ctx);
}
const head = (ctx, title) => `<p class="eyebrow">${esc(ctx.T.uploads)}</p><h1>${esc(title || ctx.T.uploads)}</h1>`;

function draw(ctx) {
  const [what, id] = S.parts;
  if (what === "doc" && id) return docView(ctx, ctx.main, id);
  if (what === "map") return mapView(ctx, ctx.main);
  return folderView(ctx, ctx.main, what === "f" ? id : null);
}

function trail(ctx, fid) {
  const byId = Object.fromEntries(S.folders.map((f) => [f.id, f])), out = [];
  for (let f = byId[fid], n = 0; f && n < 20; f = byId[f.parent], n++) out.unshift(f);
  return `<nav class="m-crumbs"><a href="#/uploads">${esc(ctx.T.allDocuments)}</a>${out.map((f) => ` › <a href="#/uploads/f/${f.id}">${esc(f.name)}</a>`).join("")}</nav>`;
}
const statusChip = (T, d) => `<span class="m-chip s-${esc(d.status)}">${esc((T.status || {})[d.status] || d.status)}</span>`;

function folderView(ctx, main, fid) {
  const T = ctx.T, here = fid ? S.folders.find((f) => f.id === fid) : null;
  if (fid && !here) { location.hash = "#/uploads"; return; }
  const subs = S.folders.filter((f) => (f.parent || null) === (fid || null)).sort((a, b) => a.name.localeCompare(b.name));
  const docs = S.docs.filter((d) => (d.folder || null) === (fid || null)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const opts = [`<option value="">${esc(T.allDocuments)}</option>`, ...S.folders.map((f) => `<option value="${f.id}">${esc(path(f))}</option>`)].join("");
  main.innerHTML = head(ctx, here ? here.name : T.uploads) + trail(ctx, fid) +
    (fid ? "" : `<p class="lede">${esc(T.uploadsLede)}</p>`) +
    `<p class="m-note">${esc(T.uploadsPrivacy)}</p>
    <div class="m-toolbar"><button type="button" class="btn btn-primary" data-up="new-folder">${esc(T.newFolder)}</button>
      ${here ? `<button type="button" class="btn ghost" data-up="rename-folder">${esc(T.renameFolder)}</button><button type="button" class="btn ghost" data-up="delete-folder">${esc(T.deleteFolder)}</button>` : ""}
      <a class="btn ghost" href="#/uploads/map">${esc(T.graph)}</a></div>
    <label class="m-drop" id="m-drop"><input type="file" id="m-file" multiple accept=".pdf,.docx,.doc,.odt,.rtf,.txt,.md"><b>${esc(T.dropHere)}</b><small>${esc(T.uploadTypes)}</small></label>
    <div id="m-up-status" class="status" aria-live="polite">${Object.values(S.progress).map(esc).join("<br>")}</div>
    <ul class="m-files">
      ${subs.map((f) => `<li class="m-folder"><a href="#/uploads/f/${f.id}"><span class="m-ico" aria-hidden="true">▸</span>${esc(f.name)}</a><small>${S.docs.filter((d) => d.folder === f.id).length}</small></li>`).join("")}
      ${docs.map((d) => `<li class="m-doc"><a href="#/uploads/doc/${d.id}"><span class="m-ico" aria-hidden="true">▤</span>${esc(d.name)}</a>
        ${statusChip(T, d)}<small>${d.words ? esc(fill(T.words, { n: d.words.toLocaleString("en-GB") })) + " · " : ""}${esc(fmtDate(d.createdAt))}</small>
        <span class="m-acts"><button type="button" class="linkbtn" data-up="rename-doc" data-id="${d.id}">${esc(T.rename)}</button>
        <label class="linkbtn">${esc(T.move)} <select data-up="move-doc" data-id="${d.id}">${opts.replace(`value="${d.folder || ""}"`, `value="${d.folder || ""}" selected`)}</select></label>
        <button type="button" class="linkbtn danger" data-up="delete-doc" data-id="${d.id}">${esc(T.delete)}</button></span></li>`).join("")}
    </ul>${subs.length || docs.length ? "" : `<p class="m-empty">${esc(T.noDocs)}</p>`}`;
  const input = main.querySelector("#m-file"), drop = main.querySelector("#m-drop");
  input.addEventListener("change", () => send(ctx, [...input.files], fid));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); send(ctx, [...e.dataTransfer.files], fid); });
  main.querySelectorAll("[data-up]").forEach((el) => el.addEventListener(el.tagName === "SELECT" ? "change" : "click", () => act(ctx, el, fid, here)));
}
function path(f) {
  const byId = Object.fromEntries(S.folders.map((x) => [x.id, x])), names = [];
  for (let x = f, n = 0; x && n < 20; x = byId[x.parent], n++) names.unshift(x.name);
  return names.join(" / ");
}

async function act(ctx, el, fid, here) {
  const { F, db, T } = ctx, base = `tenants/${ctx.tenant}`, kind = el.getAttribute("data-up"), id = el.getAttribute("data-id");
  const d = id && S.docs.find((x) => x.id === id), now = Date.now();
  try {
    if (kind === "new-folder") {
      const name = (prompt(T.folderName) || "").trim().slice(0, 120); if (!name) return;
      await F.setDoc(F.doc(db, base + "/folders/" + rid()), { tenant: ctx.tenant, name, parent: fid || null, createdBy: ctx.user.uid, createdAt: now, updatedAt: now });
    } else if (kind === "rename-folder") {
      const name = (prompt(T.folderName, here.name) || "").trim().slice(0, 120); if (!name) return;
      await F.updateDoc(F.doc(db, base + "/folders/" + fid), { name, updatedAt: now });
    } else if (kind === "delete-folder") {
      if (S.folders.some((f) => f.parent === fid) || S.docs.some((x) => x.folder === fid)) return alert(T.folderNotEmpty);
      await F.deleteDoc(F.doc(db, base + "/folders/" + fid)); location.hash = here.parent ? "#/uploads/f/" + here.parent : "#/uploads";
    } else if (kind === "rename-doc") {
      const name = (prompt(T.newName, d.name) || "").trim().slice(0, 200); if (!name) return;
      await F.updateDoc(F.doc(db, base + "/docs/" + id), { name, updatedAt: now });
    } else if (kind === "move-doc") {
      await F.updateDoc(F.doc(db, base + "/docs/" + id), { folder: el.value || null, updatedAt: now });
    } else if (kind === "delete-doc") {
      if (!confirm(fill(T.confirmDelete, { name: d.name }))) return;
      const r = await ctx.authed("/docs/" + id, { method: "DELETE" }); if (!r.ok) throw new Error(r.status);
      if (location.hash.startsWith("#/uploads/doc/")) location.hash = d.folder ? "#/uploads/f/" + d.folder : "#/uploads";
    }
  } catch (e) { console.error(e); alert(T.loadFailedItem || "Something went wrong."); }
}

async function send(ctx, files, fid) {
  const { F, db, T } = ctx, St = await import(ctx.SDK + "firebase-storage.js"), storage = St.getStorage(ctx.app);
  const box = () => document.getElementById("m-up-status");
  for (const file of files) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!EXT[ext]) { S.progress[file.name] = fill(T.wrongType, { name: file.name }); continue; }
    if (file.size > MAX || !file.size) { S.progress[file.name] = fill(T.tooBig, { name: file.name }); continue; }
    const id = rid(), now = Date.now(), safe = file.name.replace(/[^\w.\- ]+/g, "_").slice(-120) || "document." + ext;
    try {
      await F.setDoc(F.doc(db, `tenants/${ctx.tenant}/docs/${id}`), { tenant: ctx.tenant, name: file.name.slice(0, 200), folder: fid || null, size: file.size, type: ext,
        uploadedBy: ctx.user.uid, uploadedByName: (ctx.user.displayName || ctx.user.email || "").slice(0, 120), status: "uploading", createdAt: now, updatedAt: now });
      await new Promise((ok, fail) => {
        const task = St.uploadBytesResumable(St.ref(storage, `tenants/${ctx.tenant}/uploads/${id}/${safe}`), file, { contentType: file.type || EXT[ext] });
        task.on("state_changed", (s) => { S.progress[file.name] = fill(T.uploadingFile, { name: file.name, pct: Math.round(100 * s.bytesTransferred / s.totalBytes) }); if (box()) box().innerHTML = Object.values(S.progress).map(esc).join("<br>"); }, fail, ok);
      });
      delete S.progress[file.name];
    } catch (e) { console.error(e); S.progress[file.name] = fill(T.uploadFailed, { name: file.name }); }
    if (box()) box().innerHTML = Object.values(S.progress).map(esc).join("<br>");
  }
}

async function docView(ctx, main, id) {
  const T = ctx.T, d = S.docs.find((x) => x.id === id);
  if (!d) { main.innerHTML = head(ctx) + `<p class="m-empty">${esc(T.loadFailedItem)}</p>`; return; }
  const back = d.folder ? `#/uploads/f/${d.folder}` : "#/uploads";
  main.innerHTML = `<p class="m-back"><a href="${back}">← ${esc(d.folder ? (S.folders.find((f) => f.id === d.folder) || {}).name || T.allDocuments : T.allDocuments)}</a></p>
    <p class="eyebrow">${esc(T.yourDocument)}</p><h1>${esc(d.name)}</h1>
    <p class="m-meta">${statusChip(T, d)} ${d.words ? esc(fill(T.words, { n: d.words.toLocaleString("en-GB") })) + " · " : ""}${esc(fmtDate(d.createdAt))}${d.uploadedByName ? " · " + esc(fill(T.uploadedBy, { name: d.uploadedByName })) : ""}</p>
    <div class="m-toolbar">${d.status === "ready" ? `<button type="button" class="btn btn-primary" id="m-ask-doc">${esc(T.askAbout)}</button>` : ""}
      <button type="button" class="btn ghost danger" data-up="delete-doc" data-id="${d.id}">${esc(T.delete)}</button></div>
    <div class="m-related" id="m-related"></div>
    <article class="m-article" id="m-doc-body">${d.status === "ready" ? "" : `<p class="m-empty">${esc(d.status === "no-text" ? T.noTextHelp : T.notReady)}</p>`}</article>`;
  main.querySelector("[data-up=delete-doc]").addEventListener("click", (e) => act(ctx, e.currentTarget));
  const ask = main.querySelector("#m-ask-doc"); if (ask) ask.addEventListener("click", () => chat.prefill(fill(T.askAboutPrefix, { title: d.name })));
  const g = await ctx.F.getDoc(ctx.F.doc(ctx.db, `tenants/${ctx.tenant}/graph/${id}`)).catch(() => null), gd = g && g.exists() ? g.data() : {};
  const rel = document.getElementById("m-related");
  if (rel && d.status === "ready") rel.innerHTML = `<section><h3>${esc(T.relatedSite)}</h3>${links(gd, T).length ? `<ul>${links(gd, T).map((l) => `<li><a href="#/read${esc(l.path)}">${esc(l.title)}</a></li>`).join("")}</ul>` : `<p class="m-empty">${esc(T.noRelated)}</p>`}
      ${(gd.topics || []).length ? `<p class="m-tags"><span>${esc(T.topics)}:</span> ${gd.topics.map((t) => `<span class="m-chip">${esc(t.tag)}</span>`).join(" ")}</p>` : ""}</section>
    <section><h3>${esc(T.relatedYours)}</h3>${(gd.docs || []).length ? `<ul>${gd.docs.map((x) => `<li><a href="#/uploads/doc/${esc(x.id)}">${esc(x.name)}</a></li>`).join("")}</ul>` : `<p class="m-empty">${esc(T.noRelated)}</p>`}</section>`;
  if (d.status !== "ready") return;
  const r = await ctx.authed("/docs/" + id, { method: "GET" }), body = document.getElementById("m-doc-body");
  if (!body) return;
  if (!r.ok) { body.innerHTML = `<p class="status err">${esc(T.loadFailedItem)}</p>`; return; }
  const j = await r.json();
  body.innerHTML = j.md ? render(j.md) : `<p class="m-empty">${esc(T.notReady)}</p>`;
}

// The company's map: its documents, the site's pages and topics they link to. A small force layout, drawn once.
async function mapView(ctx, main) {
  const T = ctx.T, ready = S.docs.filter((d) => d.status === "ready");
  main.innerHTML = `<p class="m-back"><a href="#/uploads">← ${esc(T.allDocuments)}</a></p>` + head(ctx, T.graphTitle) + `<p class="lede">${esc(T.graphLede)}</p><div class="m-map" id="m-map"><p class="status">…</p></div>`;
  const graphs = await Promise.all(ready.map((d) => ctx.F.getDoc(ctx.F.doc(ctx.db, `tenants/${ctx.tenant}/graph/${d.id}`)).then((s) => [d, s.exists() ? s.data() : {}]).catch(() => [d, {}])));
  const nodes = new Map(), edges = [];
  const node = (key, o) => { if (!nodes.has(key)) nodes.set(key, { key, x: Math.random() * 600 - 300, y: Math.random() * 400 - 200, vx: 0, vy: 0, ...o }); return key; };
  for (const [d, g] of graphs) {
    const a = node("d:" + d.id, { kind: "doc", label: d.name, href: "#/uploads/doc/" + d.id });
    for (const l of links(g, T)) edges.push([a, node("p:" + l.path, { kind: "page", label: l.title, href: "#/read" + l.path })]);
    for (const t of g.topics || []) edges.push([a, node("t:" + t.tag, { kind: "topic", label: t.tag })]);
    for (const x of g.docs || []) if (a < "d:" + x.id) edges.push([a, node("d:" + x.id, { kind: "doc", label: x.name, href: "#/uploads/doc/" + x.id })]);
  }
  const N = [...nodes.values()], box = document.getElementById("m-map"); if (!box) return;
  if (!N.length) { box.innerHTML = `<p class="m-empty">${esc(T.noDocs)}</p>`; return; }
  // repulsion between every pair, springs of about 170 units along the links, a weak pull to the centre; labels sit to
  // the right, so nodes are pushed apart more sideways than up and down
  for (let it = 0; it < 400; it++) {
    for (const a of N) for (const b of N) if (a !== b) { const dx = a.x - b.x, dy = (a.y - b.y) * 2.2, d2 = dx * dx + dy * dy + 1, f = 26000 / d2 / Math.sqrt(d2); a.vx += dx * f; a.vy += dy * f; }
    for (const [i, j] of edges) { const a = nodes.get(i), b = nodes.get(j), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = 0.04 * (d - 170) / d; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f; }
    for (const a of N) { a.vx -= a.x * 0.004; a.vy -= a.y * 0.004; a.x += a.vx * 0.5; a.y += a.vy * 0.5; a.vx *= 0.6; a.vy *= 0.6; }
  }
  const xs = N.map((n) => n.x), ys = N.map((n) => n.y);
  let [x0, x1, y0, y1] = [Math.min(...xs) - 40, Math.max(...xs) + 260, Math.min(...ys) - 30, Math.max(...ys) + 30];
  if (x1 - x0 < 960) { const c = (x0 + x1) / 2; x0 = c - 480; x1 = c + 480; }   // never zoomed in so far that labels grow
  if (y1 - y0 < 480) { const c = (y0 + y1) / 2; y0 = c - 240; y1 = c + 240; }
  const short = (s) => (s.length > 34 ? s.slice(0, 33) + "…" : s);
  box.innerHTML = `<svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" role="img" aria-label="${esc(T.graphTitle)}">
    ${edges.map(([i, j]) => { const a = nodes.get(i), b = nodes.get(j); return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="e"/>`; }).join("")}
    ${N.map((n) => `<${n.href ? `a href="${esc(n.href)}"` : "g"} class="n ${n.kind}"><circle cx="${n.x}" cy="${n.y}" r="${n.kind === "doc" ? 9 : 7}"/><text x="${n.x + 12}" y="${n.y + 4}">${esc(short(n.label))}</text></${n.href ? "a" : "g"}>`).join("")}</svg>`;
}
