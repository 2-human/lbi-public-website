// Conversations: every thread the member has had, newest first (live), and one thread read in full with who wrote what.
import { $, esc, render, sourceCards, fmtWhen, norm } from "./md.js?v=85aaa15032";
import * as chat from "./chat.js?v=85aaa15032";

let threads = [], ready = null;
export function watch(ctx) {
  const { F, db } = ctx;
  ready = new Promise((resolve) => {
    F.onSnapshot(F.query(F.collection(db, `tenants/${ctx.tenant}/conversations`), F.where("owner", "==", ctx.user.uid), F.orderBy("updatedAt", "desc"), F.limit(200)), (s) => {
      threads = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      const n = threads.filter((t) => t.ownerUnread && t.id !== chat.current()).length;
      $("m-unread").hidden = !n; $("m-unread").textContent = n || "";
      if (location.hash.replace(/\/$/, "") === "#/conversations") list(ctx, ctx.main);
      resolve();
    }, (e) => { console.error(e); resolve(); });
  });
}

export async function list(ctx, main) {
  const T = ctx.T;
  await ready;
  main.innerHTML = `<h1>${esc(T.conversations)}</h1><p class="lede">${esc(T.threadsLede)}</p>
    ${threads.length ? `<ul class="m-threads">${threads.map((t) => `<li><a href="#/conversations/${t.id}"><strong>${esc(t.title)}</strong><time>${t.ownerUnread ? `<span class="new">${esc(T.unread)}</span> · ` : ""}${fmtWhen(t.updatedAt)}</time><span>${esc({ member: T.you, assistant: T.assistant, host: T.host, staff: T.host }[t.lastFrom] || "")}: ${esc(t.lastText || "")}</span></a></li>`).join("")}</ul>`
      : `<p class="m-empty">${esc(T.noConversations)}</p>`}`;
}

export async function transcript(ctx, main, id) {
  const T = ctx.T, { F, db } = ctx;
  const base = `tenants/${ctx.tenant}/conversations/${id}`;
  const [c, s] = await Promise.all([F.getDoc(F.doc(db, base)), F.getDocs(F.query(F.collection(db, base + "/messages"), F.where("owner", "==", ctx.user.uid), F.orderBy("at")))]);
  if (!c.exists()) return ctx.go("#/conversations");
  const turns = s.docs.map((d) => norm(d.data())).map((m) => {
    if (m.from === "assistant") return `<div class="m-turn bot"><p class="who">${esc(T.assistant)} · ${fmtWhen(m.at)}</p><div class="answer">${render(m.text, m.sources || [])}</div>${sourceCards(T, m.sources, m.more)}</div>`;
    if (m.from === "note") return `<p class="m-turn note">${esc(m.kind === "cap" ? T.noteCap : T.noteHandback)}</p>`;
    if (m.from === "host") return `<div class="m-turn host"><p class="who">${esc(m.fromName || T.host)} · ${fmtWhen(m.at)}</p><div class="body">${render(m.text)}</div></div>`;
    return `<div class="m-turn member"><p class="who">${esc(T.you)} · ${fmtWhen(m.at)}</p><div class="body">${esc(m.text)}</div></div>`;
  });
  main.innerHTML = `<a class="m-back" href="#/conversations">← ${esc(T.conversations)}</a><h1>${esc(c.data().title)}</h1>
    <div class="m-read-actions"><button class="btn btn-primary" type="button" id="m-continue">${esc(T.openInDrawer)}</button></div>
    <div class="m-transcript">${turns.join("")}</div>`;
  main.querySelector("#m-continue").addEventListener("click", () => { chat.open(id); $("m-q").focus(); });
}
