// The conversation drawer. One conversation is open at a time; its messages arrive live from Firestore
// (tenants/{tenant}/conversations/{id}/messages, the member's own only). Two kinds of message go out:
//   Assistant: POST /chat streams an answer into the main column; the service stores question and answer.
//   LBI team:  POST /messages stores a message for LBI's people; their replies appear here as they are written.
import { $, esc, render, sourceCards } from "./md.js?v=5e35ee4ced";

let ctx, T, convId = null, unsub = null, unsubConv = null, msgs = [], live = null, mode = "assistant", busy = false;
const narrow = window.matchMedia("(max-width:900px)");
const lastKey = () => "lbi-conv-" + ctx.user.uid;

export function init(c) {
  ctx = c; T = c.T;
  $("m-form").addEventListener("submit", (e) => { e.preventDefault(); send(); });
  $("m-q").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  document.querySelectorAll('input[name="m-mode"]').forEach((r) => r.addEventListener("change", () => setMode(r.value)));
  $("m-new").addEventListener("click", () => open(null));
  document.querySelector(".m-handle").addEventListener("click", () => fold(!$("m-side").classList.contains("collapsed")));
  if (narrow.matches) fold(true);
  open(localStorage.getItem(lastKey()));
}

function setMode(m) {
  mode = m === "team" ? "team" : "assistant";
  document.querySelector(`input[name="m-mode"][value="${mode}"]`).checked = true;
  const label = mode === "team" ? T.messageLabel : T.askLabel;
  $("m-q").placeholder = label; $("m-q-label").textContent = label;
  $("m-send").textContent = mode === "team" ? T.send : T.askButton;
}

function fold(on) {
  $("m-side").classList.toggle("collapsed", on);
  document.querySelector(".m-handle").setAttribute("aria-expanded", String(!on));
}

export function prefill(text) {
  setMode("assistant");
  if (narrow.matches) fold(false);
  const q = $("m-q"); q.value = text; q.focus(); q.setSelectionRange(text.length, text.length);
}

// ---- the open conversation ---------------------------------------------------------------------------------------
export function current() { return convId; }
export function open(id) {
  if (unsub) unsub(); if (unsubConv) unsubConv();
  unsub = unsubConv = null; convId = id || null; msgs = []; live = null;
  $("m-conv-title").textContent = T.drawerTitle;
  if (convId) localStorage.setItem(lastKey(), convId); else localStorage.removeItem(lastKey());
  if (!convId) { draw(); return Promise.resolve(); }
  const { F, db } = ctx, base = `tenants/${ctx.tenant}/conversations/${convId}`;
  let first = true;
  return new Promise((resolve) => {
    unsubConv = F.onSnapshot(F.doc(db, base), (s) => {
      if (!s.exists()) return;
      const c = s.data();
      $("m-conv-title").textContent = c.title || T.drawerTitle;
      if (c.ownerUnread && c.owner === ctx.user.uid) F.updateDoc(s.ref, { ownerUnread: false }).catch(() => {});
    }, () => {});
    unsub = F.onSnapshot(F.query(F.collection(db, base + "/messages"), F.where("owner", "==", ctx.user.uid), F.orderBy("at")), (s) => {
      msgs = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      // the stored answer has arrived: the live view becomes that message
      const a = [...msgs].reverse().find((m) => m.from === "assistant");
      if (live && live.done && !live.err && a && a.text === live.text) {
        if (location.hash === "#/answer/live") history.replaceState(null, "", `#/answer/${convId}/${a.id}`);
        live = null;
      }
      draw();
      if (first) { first = false; resolve(); }
    }, (e) => {
      // not ours or gone: start fresh; anything else (offline, an index still building) keeps the conversation
      if (e && e.code === "permission-denied") open(null);
      else console.warn("[chat] messages", e && e.code);
      resolve();
    });
  });
}

function draw() {
  const log = $("m-log");
  if (!msgs.length && !live) { log.innerHTML = `<p class="hint">${esc(T.startHint)}</p>`; return; }
  const shown = location.hash.split("/")[3];
  log.innerHTML = msgs.map((m) => bubble(m, shown)).join("") + (live && (!live.done || live.err) ? livePending() : "");
  log.querySelectorAll("button.msg.bot").forEach((b) => b.addEventListener("click", () => {
    ctx.go(`#/answer/${convId}/${b.dataset.id}`); if (narrow.matches) fold(true);
  }));
  log.scrollTop = log.scrollHeight;
}

function bubble(m, shown) {
  if (m.from === "assistant") {
    const n = (m.sources || []).length;
    return `<button class="msg bot" type="button" data-id="${m.id}" aria-label="${esc(T.showAnswer)}"${shown === m.id ? ' aria-current="true"' : ""}>${esc(T.answer)} · ${n} ${esc(n === 1 ? T.source : T.sources)}<span class="pv">${esc(m.text.replace(/\[\d+\]/g, "").slice(0, 160))}</span></button>`;
  }
  if (m.from === "staff") return `<div class="msg staff"><span class="who">${esc(T.fromTeam)} · ${esc(m.fromName || "")}</span><p>${esc(m.text)}</p></div>`;
  const team = m.to === "team";
  return `<div class="msg you${team ? " team" : ""}">${team ? `<span class="who">${esc(T.toTeam)}</span>` : ""}<p>${esc(m.text)}</p></div>`;
}
// while an answer is being written: the question (until the stored copy arrives) and a placeholder
const livePending = () => {
  const lastQ = [...msgs].reverse().find((m) => m.from === "member");
  return (lastQ && lastQ.text === live.q ? "" : `<div class="msg you"><p>${esc(live.q)}</p></div>`) + `<div class="msg bot${live.err ? " err" : ""}">${esc(live.err || T.writing)}</div>`;
};

// ---- sending --------------------------------------------------------------------------------------------------------
function send() {
  const q = $("m-q").value.trim(); if (!q || busy) return;
  $("m-q").value = "";
  return mode === "team" ? message(q) : ask(q);
}

async function message(text) {
  busy = true; $("m-send").disabled = true;
  try {
    const r = await ctx.authed("/messages", { method: "POST", body: JSON.stringify({ text, conversationId: convId }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.message);
    if (j.conversationId !== convId) await open(j.conversationId);
  } catch (e) { $("m-q").value = text; alert(e.message || T.loadFailedItem); }
  finally { busy = false; $("m-send").disabled = false; $("m-q").focus(); }
}

export async function ask(q) {
  if (busy) return;
  setMode("assistant");
  busy = true; $("m-send").disabled = true;
  live = { q, text: "", sources: null, done: false, err: "", stored: false };
  draw();
  ctx.go("#/answer/live");
  try {
    const res = await ctx.authed("/chat", { method: "POST", body: JSON.stringify({ question: q, conversationId: convId }) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || T.loadFailedItem); }
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "conversation" && ev.id !== convId) { const keep = live; await open(ev.id); live = keep; }
        else if (ev.type === "text") { live.text += ev.text; paintLive(); }
        else if (ev.type === "sources") live.sources = ev.sources || [];
        else if (ev.type === "error") throw new Error(ev.message);
      }
    }
    live.done = true;
  } catch (e) {
    if (live) { live.err = e.message; live.done = true; }
  } finally {
    busy = false; $("m-send").disabled = false;
    paintLive(); draw();
    if (narrow.matches) fold(true); else $("m-q").focus();
  }
}

function paintLive() {
  if (location.hash !== "#/answer/live" || !live) return;
  answerView(ctx.main, live.q, live.err ? "" : live.text, live.done ? live.sources : null, live.err);
}

function answerView(main, q, text, sources, err) {
  main.innerHTML = `<article class="m-result"><p class="eyebrow">${esc(T.questionLabel)}</p><h2>${esc(q)}</h2>
    <div class="answer${err ? " err" : ""}">${err ? `<p>${esc(err)}</p>` : text ? render(text, sources) : `<p class="typing">${esc(T.writing)}</p>`}</div>${sources ? sourceCards(T, sources) : ""}</article>`;
}

// #/answer/live, or #/answer/{conversation}/{message}: the question is the member's message just before the answer
export async function showAnswer(main, cid, mid) {
  if (cid === "live") { if (live) return paintLive(); return ctx.go("#/home"); }
  if (cid !== convId) await open(cid);
  const i = msgs.findIndex((m) => m.id === mid);
  if (i < 0) return ctx.go("#/conversations");
  const q = [...msgs.slice(0, i)].reverse().find((m) => m.from === "member");
  answerView(main, q ? q.text : "", msgs[i].text, msgs[i].sources || [], "");
  draw();
}
