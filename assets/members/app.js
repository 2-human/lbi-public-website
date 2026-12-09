// LBI member app: email-link sign-in (invited accounts only), then a three-part app: left navigation, the main
// column for whatever is open, and the conversation drawer on the right. The page holds no data: Resources come from
// the public site's own index, everything personal from Firestore (rules: the member's own company and conversations)
// and the lbi-assistant service (which checks the sign-in itself).
import { $, esc } from "./md.js?v=dc45cd6615";
import * as chat from "./chat.js?v=dc45cd6615";
import * as resources from "./resources.js?v=dc45cd6615";
import * as conversations from "./conversations.js?v=dc45cd6615";
import * as uploads from "./uploads.js?v=dc45cd6615";
import * as account from "./account.js?v=dc45cd6615";

const T = JSON.parse($("m-text").textContent);
const SDK = "https://www.gstatic.com/firebasejs/10.12.0/";
const CONFIG = {
  apiKey: "AIzaSyD3s7QFj-0K6lw2Fv2xQxrdN4ZqxB2eOc4",
  authDomain: "lbi-consulting-hub.firebaseapp.com",
  projectId: "lbi-consulting-hub",
  storageBucket: "lbi-consulting-hub.firebasestorage.app",
  appId: "1:77504637917:web:9e1c197337ecb0799b6434",
};
const KEY = "lbi-signin-email";
const STAFF = ["admin", "team"];

// everything the views share
export const ctx = { T, API: T.api, SITE: T.site, user: null, tenant: null, role: null, db: null, F: null, A: null, auth: null, main: $("m-main") };

ctx.authed = async (path, opts = {}) => {
  const token = await ctx.auth.currentUser.getIdToken();
  return fetch(ctx.API + path, { ...opts, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...(opts.headers || {}) } });
};

// ---- gate ----------------------------------------------------------------------------------------------------------
function showGate(id) {
  $("m-gate").hidden = false; $("m-app").hidden = true;
  ["m-loading", "m-signin", "m-sent", "m-denied"].forEach((x) => { $(x).hidden = x !== id; });
}

// ---- router: #/section/... -----------------------------------------------------------------------------------------
const views = {
  home: (main) => {
    main.innerHTML = `<p class="eyebrow">${esc(T.home)}</p><h1>${esc(T.membersTitle)}</h1><p class="lede">${esc(T.homeLede)}</p><p class="notice">${esc(T.notice)}</p>
      <p class="m-try">${esc(T.tryThese)}</p><div class="starters">${T.starters.map((q) => `<button class="chip" type="button">${esc(q)}</button>`).join("")}</div>`;
    main.querySelectorAll(".chip").forEach((b) => b.addEventListener("click", () => chat.ask(b.textContent.trim())));
  },
  resources: (main, parts) => resources.shelf(ctx, main, parts[0] || "articles"),
  read: (main, parts) => resources.read(ctx, main, "/" + parts.join("/")),
  answer: (main, parts) => chat.showAnswer(main, parts[0], parts[1]),
  conversations: (main, parts) => parts[0] ? conversations.transcript(ctx, main, parts[0]) : conversations.list(ctx, main),
  uploads: (main, parts) => uploads.view(ctx, main, parts),
  account: (main, parts) => account.view(ctx, main, parts[0] || "profile"),
};

export function route() {
  const parts = (location.hash.replace(/^#\/?/, "") || "home").split("/").map(decodeURIComponent).filter(Boolean);
  const name = views[parts[0]] ? parts[0] : "home";
  // the nav marks the deepest link that matches the route
  const here = parts.join("/");
  let best = null;
  document.querySelectorAll(".m-links a[data-route]").forEach((a) => {
    a.removeAttribute("aria-current");
    const r = a.getAttribute("data-route");
    if ((here === r || here.startsWith(r + "/")) && (!best || r.length > best.getAttribute("data-route").length)) best = a;
  });
  if (best) best.setAttribute("aria-current", "page");
  closeNav();
  ctx.main.scrollTop = 0;
  Promise.resolve(views[name](ctx.main, parts.slice(1))).catch((e) => {
    ctx.main.innerHTML = `<p class="status err">${esc(T.loadFailedItem)}</p>`; console.error(e);
  });
}
export const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
ctx.go = go;

// ---- phone: the navigation is a drawer ------------------------------------------------------------------------------
const menu = document.querySelector(".m-menu");
function closeNav() { $("m-nav").classList.remove("open"); menu.setAttribute("aria-expanded", "false"); }
menu.addEventListener("click", () => { const o = $("m-nav").classList.toggle("open"); menu.setAttribute("aria-expanded", String(o)); });

// ---- boot: Firebase loads after the page has painted -----------------------------------------------------------------
async function boot() {
  const [appM, A, F] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  const app = appM.initializeApp(CONFIG, "members");
  Object.assign(ctx, { A, F, auth: A.getAuth(app), db: F.getFirestore(app), app, SDK });

  let finishing = Promise.resolve();
  if (A.isSignInWithEmailLink(ctx.auth, location.href)) {
    const email = localStorage.getItem(KEY) || window.prompt(T.confirmEmail || "");
    finishing = A.signInWithEmailLink(ctx.auth, email || "", location.href).then(() => {
      localStorage.removeItem(KEY); history.replaceState(null, "", location.pathname);
    }).catch((e) => {
      history.replaceState(null, "", location.pathname);
      $("m-denied-why").textContent = /admin-restricted|user-disabled|user-not-found/.test(e.code || "") ? "" : (e.message || "");
      showGate("m-denied"); return "denied";
    });
  }
  if ((await finishing) === "denied") return;

  A.onAuthStateChanged(ctx.auth, async (user) => {
    if (!user) return showGate("m-signin");
    const t = await user.getIdTokenResult(true);
    const role = t.claims.role, staff = STAFF.includes(role);
    if (role !== "member" && !staff) { $("m-denied-why").textContent = ""; return showGate("m-denied"); }
    const tenant = typeof t.claims.tenant === "string" ? t.claims.tenant : staff ? "lbi" : null;
    if (!tenant) { $("m-denied-why").textContent = T.noCompany || ""; return showGate("m-denied"); }
    Object.assign(ctx, { user, role, tenant, staff });
    $("m-who").textContent = user.email;
    $("m-gate").hidden = true; $("m-app").hidden = false;
    chat.init(ctx);
    conversations.watch(ctx);
    window.addEventListener("hashchange", route);
    route();
  });

  $("m-signin-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("m-email").value.trim(); if (!email) return;
    const b = e.target.querySelector("button"); b.disabled = true;
    A.sendSignInLinkToEmail(ctx.auth, email, { url: location.origin + location.pathname, handleCodeInApp: true }).then(() => {
      localStorage.setItem(KEY, email); $("m-sent-to").textContent = email; showGate("m-sent");
    }).catch(() => { $("m-signin-err").textContent = T.signinFailed; }).finally(() => { b.disabled = false; });
  });
  document.querySelectorAll("[data-signout]").forEach((b) => b.addEventListener("click", () => A.signOut(ctx.auth).then(() => { location.hash = ""; location.reload(); })));
}

if (document.readyState === "complete") boot().catch(fail); else window.addEventListener("load", () => boot().catch(fail));
function fail(e) { console.error(e); $("m-loading").textContent = T.loadFailed || ""; }
