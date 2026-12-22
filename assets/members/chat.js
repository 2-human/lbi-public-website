// The conversation: one thread shared by the member, the assistant and whoever may step in (the host). There is one box to write in; the server
// decides who answers (core/assistant/thread.mjs). Messages arrive live from Firestore, so whoever writes next, a host
// or the assistant, simply appears here with their name on it. The conversation document carries the state shown:
//   mode "host"    a host is in the thread; pending.dueAt is when the assistant answers if no host has
//   claim          the assistant is writing · feedback { on, state }: the question under the assistant's answer
import { $, esc, render, sourceCards, norm } from "./md.js?v=85aaa15032";

let ctx, T, convId = null, unsub = null, unsubConv = null, msgs = [], conv = null, live = null, busy = false, tick = null, skew = 0;
const narrow = window.matchMedia("(max-width:900px)"), CLAIM_MS = 150000;
const lastKey = () => T.id + "-conv-" + ctx.user.uid;

export function init(c) {
  ctx = c; T = c.T;
  $("m-form").addEventListener("submit", (e) => { e.preventDefault(); send(); });
  $("m-q").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  $("m-new").addEventListener("click", () => { open(null); $("m-q").focus(); });
  $("m-summon").addEventListener("click", () => post({ summon: true }));
  document.querySelector(".m-handle").addEventListener("click", () => fold(!$("m-side").classList.contains("collapsed")));
  if (narrow.matches) fold(true);
  open(localStorage.getItem(lastKey()));
}
function fold(on) { $("m-side").classList.toggle("collapsed", on); document.querySelector(".m-handle").setAttribute("aria-expanded", String(!on)); }
export function prefill(text) { if (narrow.matches) fold(false); const q = $("m-q"); q.value = text; q.focus(); q.setSelectionRange(text.length, text.length); }

// ---- the open conversation -------------------------------------------------------------------------------------------
export const current = () => convId;
export function open(id) {
  if (unsub) unsub(); if (unsubConv) unsubConv();
  unsub = unsubConv = null; convId = id || null; msgs = []; live = null; conv = null;
  $("m-conv-title").textContent = T.drawerTitle;
  if (convId) localStorage.setItem(lastKey(), convId); else localStorage.removeItem(lastKey());
  draw();
  if (!convId) return Promise.resolve();
  const { F, db } = ctx, base = `tenants/${ctx.tenant}/conversations/${convId}`;
  let first = true;
  return new Promise((resolve) => {
    unsubConv = F.onSnapshot(F.doc(db, base), (s) => {
      if (!s.exists()) return;
      conv = s.data();
      $("m-conv-title").textContent = conv.title || T.drawerTitle;
      if (conv.ownerUnread && conv.owner === ctx.user.uid && !document.hidden) F.updateDoc(s.ref, { ownerUnread: false }).catch(() => {});
      draw();
    }, () => {});
    unsub = F.onSnapshot(F.query(F.collection(db, base + "/messages"), F.where("owner", "==", ctx.user.uid), F.orderBy("at")), (s) => {
      msgs = s.docs.map((d) => norm({ id: d.id, ...d.data() }));
      settle(); draw();
      if (first) { first = false; resolve(); }
    }, (e) => {
      // not ours or gone: start fresh; anything else (offline, an index still building) keeps the conversation
      if (e && e.code === "permission-denied") open(null); else console.warn("[chat] messages", e && e.code);
      resolve();
    });
  });
}
// the stored answer has arrived: the live view becomes that message
function settle() {
  if (!live || !live.done || live.err) return;
  const a = msgs.find((m) => m.id === live.id);
  if (!a) return;
  if (location.hash === "#/answer/live") history.replaceState(null, "", `#/answer/${convId}/${a.id}`);
  live = null;
}

const writing = () => conv && conv.claim && Date.now() + skew - conv.claim.at < CLAIM_MS;
function draw() {
  const log = $("m-log"), end = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  if (!msgs.length && !live) { log.innerHTML = `<p class="hint">${esc(T.startHint)}</p>`; state(); return; }
  const shown = location.hash.split("/")[3];
  log.innerHTML = msgs.map((m) => bubble(m, shown)).join("") + pendingBubbles() + feedback();
  log.querySelectorAll("button.msg.bot").forEach((b) => b.addEventListener("click", () => { ctx.go(`#/answer/${convId}/${b.dataset.id}`); if (narrow.matches) fold(true); }));
  log.querySelectorAll("[data-fb]").forEach((b) => b.addEventListener("click", () => choose(b.dataset.fb, b)));
  if (end || busy) log.scrollTop = log.scrollHeight;
  state();
}
function bubble(m, shown) {
  if (m.from === "note") return `<p class="note">${esc(m.kind === "cap" ? T.noteCap : T.noteHandback)}</p>`;
  if (m.from === "host") return `<div class="msg host${T.hostImage ? "" : " plain"}">${T.hostImage ? `<img src="${esc(ctx.SITE + T.hostImage)}" alt="" width="34" height="34">` : ""}<span class="who">${esc(m.fromName || T.host)}</span><p>${esc(m.text)}</p></div>`;
  if (m.from === "assistant") {
    const n = (m.sources || []).length;
    return `<button class="msg bot" type="button" data-id="${m.id}"${shown === m.id ? ' aria-current="true"' : ""}><span class="who">${esc(T.assistant)} · ${n ? n + " " + esc(n === 1 ? T.source : T.sources) : esc(T.noSources)}</span><span class="pv">${esc(m.text.replace(/\s*\[\d+\]/g, "").slice(0, 220))}</span><span class="visually-hidden">${esc(T.showAnswer)}</span></button>`;
  }
  return `<div class="msg you"><span class="who">${esc(T.you)}</span><p>${esc(m.text)}</p></div>`;
}
// what is on its way: the member's own words until the stored copy arrives, then "the assistant is writing"
function pendingBubbles() {
  const mine = live && live.q && !msgs.some((m) => m.from === "member" && m.at >= live.from && m.text === live.q);
  const w = live ? !live.done || live.err : writing();
  return (mine ? `<div class="msg you"><span class="who">${esc(T.you)}</span><p>${esc(live.q)}</p></div>` : "")
    + (w ? `<p class="note${live && live.err ? " status err" : ""}">${esc(live && live.err ? live.err : T.writing)}</p>` : "");
}
// the question under the latest answer; it goes when the member writes on, chooses, or a host replies
function feedback() {
  const f = conv && conv.feedback; if (!f || (live && !live.done) || writing()) return "";
  const a = msgs.find((m) => m.id === f.on); if (!a) return "";
  if (f.state === "requested") return `<p class="note">${esc(T.fbAsked)}</p>`;
  if (f.state !== "open") return "";
  return `<div class="m-feedback" role="group" aria-label="${esc(T.fbQuestion)}"><p>${esc((a.sources || []).length ? T.fbQuestion : T.fbNone)}</p><div><button class="btn btn-primary sm" type="button" data-fb="yes">${esc(T.fbYes)}</button><button class="btn btn-ghost sm" type="button" data-fb="satisfied">${esc(T.fbNo)}</button></div><small>${esc(T.fbMore)}</small></div>`;
}
async function choose(choice, b) {
  b.closest(".m-feedback").querySelectorAll("button").forEach((x) => { x.disabled = true; });
  const r = await ctx.authed("/feedback", { method: "POST", body: JSON.stringify({ conversationId: convId, on: conv.feedback.on, choice }) }).catch(() => null);
  if (!r || !r.ok) { draw(); alert(T.loadFailedItem); } else $("m-q").focus();
}
// the strip above the box: who has the thread, and the countdown while a message waits for a host
function state() {
  clearTimeout(tick);
  // someone who can step in is here, or has just been asked by name and has a minute to reply
  const here = conv?.mode === "host", on = here || !!conv?.pending;
  $("m-state").hidden = !on; if (!on) return;
  const title = here ? T.withHost : T.hostAsked; if ($("m-state-title").textContent !== title) $("m-state-title").textContent = title;
  const left = conv.pending ? Math.ceil((conv.pending.dueAt - Date.now() - skew) / 1000) : null;
  const note = left == null ? T.withHostNote : left > 0 ? T.waiting.replace("{s}", left) : T.waitingSoon;
  if ($("m-state-note").textContent !== note) $("m-state-note").textContent = note;
  $("m-summon").hidden = !conv.pending; $("m-summon").disabled = busy;
  if (left > 0) tick = setTimeout(state, 1000);
}

// ---- sending ---------------------------------------------------------------------------------------------------------
function send() { const q = $("m-q").value.trim(); if (!q || busy) return; $("m-q").value = ""; return post({ question: q }); }
export const ask = (q) => { if (!busy) return post({ question: q }); };

async function post(body) {
  if (busy) return;
  busy = true; $("m-send").disabled = true;
  const back = () => { if (body.question && !$("m-q").value) $("m-q").value = body.question; };
  live = { q: body.question || "", from: Date.now() - 60000, text: "", sources: null, done: false, err: "", id: null };
  let stored = false; draw();
  const mine = live;
  try {
    const res = await ctx.authed("/chat", { method: "POST", body: JSON.stringify({ ...body, conversationId: convId }) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || T.loadFailedItem); }
    const at = Date.parse(res.headers.get("date") || ""); if (at) skew = at - Date.now();   // the countdown uses the server's clock
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "", quiet = false;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "conversation") { stored = true; if (ev.id !== convId) { await open(ev.id); live = mine; draw(); } }
        else if (ev.type === "text") { if (!mine.text) { mine.text = ev.text; if (live === mine) ctx.go("#/answer/live"); } else mine.text += ev.text; paintLive(); }
        else if (ev.type === "sources") { mine.sources = ev.sources || []; mine.more = ev.more || []; mine.id = ev.messageId; }
        else if (ev.type === "waiting" || ev.type === "dropped" || ev.type === "cap") quiet = true;   // a host's thread: the listener brings what comes next
        else if (ev.type === "error") throw new Error(ev.message);
      }
    }
    mine.done = true;
    if (quiet || !mine.id) { if (live === mine) live = null; if (location.hash === "#/answer/live") ctx.go(convId ? "#/conversations/" + convId : "#/home"); }
  } catch (e) { mine.err = e.message || T.loadFailedItem; mine.done = true; if (!stored) back(); }
  finally {
    busy = false; $("m-send").disabled = false;
    paintLive(); settle(); draw();
    if (narrow.matches && mine.text && !mine.err) fold(true); else $("m-q").focus({ preventScroll: true });
  }
}

function paintLive() {
  if (location.hash !== "#/answer/live" || !live) return;
  answerView(ctx.main, live.q, live.err ? "" : live.text, live.done ? live.sources : null, live.err, live.more);
}
function answerView(main, q, text, sources, err, more) {
  main.innerHTML = `<article class="m-result">${q ? `<p class="eyebrow">${esc(T.questionLabel)}</p><h1 class="m-q">${esc(q)}</h1>` : ""}<p class="eyebrow">${esc(T.assistant)}</p>
    <div class="answer${err ? " err" : ""}">${err ? `<p>${esc(err)}</p>` : text ? render(text, sources) : `<p class="typing">${esc(T.writing)}</p>`}</div>${sources ? sourceCards(T, sources, more) : ""}</article>`;
}
// #/answer/live, or #/answer/{conversation}/{message}: above the answer, the member's messages it answers
export async function showAnswer(main, cid, mid) {
  if (cid === "live") { if (live) return paintLive(); return ctx.go("#/home"); }
  if (cid !== convId) await open(cid);
  const i = msgs.findIndex((m) => m.id === mid); if (i < 0) return ctx.go("#/conversations");
  const before = msgs.slice(0, i), q = []; for (let k = before.length - 1; k >= 0; k--) { if (before[k].from === "member") q.unshift(before[k].text); else if (q.length) break; }
  answerView(main, q.join("\n"), msgs[i].text, msgs[i].sources || [], "", msgs[i].more); draw();
}
