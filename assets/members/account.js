// Account: Profile, Access, Billing. Everything comes from the chat service's /account, for the signed-in member's own
// company only (the token's tenant). Plans are recorded by the staff in the hub; no payments are taken.
import { esc, fmtDate } from "./md.js?v=c8762a4e13";
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => (k in o ? o[k] : m));
const size = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1) + " GB" : b >= 1024 ** 2 ? (b / 1024 ** 2).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");
const T = JSON.parse(document.getElementById("m-text").textContent);
const money = (n, cur) => { try { return new Intl.NumberFormat(document.documentElement.lang || "en", { style: "currency", currency: cur || T.currency }).format(n); } catch { return n + " " + (cur || ""); } };

export async function view(ctx, main, parts = []) {
  const T = ctx.T, part = parts[0] || "profile";
  const title = { profile: T.profile, access: T.access, billing: T.billing }[part] || T.profile;
  const head = `<p class="eyebrow">${esc(T.account)}</p><h1>${esc(title)}</h1>`;
  if (!ctx.tenant || ctx.role !== "member") { main.innerHTML = head + `<p class="m-empty">${esc(T.noCompany)}</p>`; return; }
  main.innerHTML = head + `<p class="status">…</p>`;
  const r = await ctx.authed("/account", { method: "GET" });
  if (!r.ok) { main.innerHTML = head + `<p class="status err">${esc(T.loadFailedItem)}</p>`; return; }
  const a = await r.json();
  if (part === "access") return access(ctx, main, head, a);
  if (part === "billing") return billing(ctx, main, head, a);
  return profile(ctx, main, head, a);
}

function profile(ctx, main, head, a) {
  const T = ctx.T;
  main.innerHTML = head + `<p class="lede">${esc(T.profileLede)}</p>
    <form class="m-form" id="m-profile">
      <label><span>${esc(T.nameLabel)}</span><input name="name" required maxlength="120" autocomplete="name" value="${esc(a.profile.name)}"></label>
      <label><span>${esc(T.titleLabel)}</span><input name="title" maxlength="120" autocomplete="organization-title" value="${esc(a.profile.title)}"></label>
      <label><span>${esc(T.emailLabel)}</span><input value="${esc(a.profile.email || "")}" readonly aria-describedby="m-email-note"><small id="m-email-note">${esc(T.emailNote)}</small></label>
      <div class="m-toolbar"><button class="btn btn-primary" type="submit">${esc(T.save)}</button><span class="status" id="m-profile-status" aria-live="polite"></span></div>
    </form>
    <section class="m-panel"><h2>${esc(T.signoutAll)}</h2><p>${esc(T.signoutAllNote)}</p><button type="button" class="btn ghost danger" id="m-signout-all">${esc(T.signoutAll)}</button></section>`;
  const f = main.querySelector("#m-profile"), st = main.querySelector("#m-profile-status");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await ctx.authed("/account/profile", { method: "POST", body: JSON.stringify({ name: f.elements.name.value, title: f.elements.title.value }) });
    st.textContent = r.ok ? T.saved : T.saveFailed;
    if (r.ok) { await ctx.auth.currentUser.reload(); await ctx.auth.currentUser.getIdToken(true); }
  });
  main.querySelector("#m-signout-all").addEventListener("click", async () => {
    if (!confirm(T.signoutAllConfirm)) return;
    await ctx.authed("/account/signout-everywhere", { method: "POST", body: "{}" });
    await ctx.A.signOut(ctx.auth); location.hash = ""; location.reload();
  });
}

function access(ctx, main, head, a) {
  const T = ctx.T;
  main.innerHTML = head + `<p class="lede">${esc(T.accessLede)}</p>
    <table class="m-table"><thead><tr><th scope="col">${esc(T.colleague)}</th><th scope="col">${esc(T.titleLabel)}</th><th scope="col">${esc(T.emailLabel)}</th><th scope="col">${esc(T.lastSignIn)}</th></tr></thead>
    <tbody>${a.colleagues.map((c) => `<tr><td>${esc(c.name || "—")}${c.you ? ` <small>(${esc(T.you)})</small>` : ""}</td><td>${esc(c.title || "")}</td><td>${esc(c.email)}</td><td>${c.lastSignIn ? esc(fmtDate(c.lastSignIn)) : esc(T.never)}</td></tr>`).join("")}</tbody></table>
    <section class="m-panel"><h2>${esc(T.requestAccess)}</h2>
      <form class="m-form" id="m-request">
        <label><span>${esc(T.requestName)}</span><input name="name" required maxlength="120"></label>
        <label><span>${esc(T.requestEmail)}</span><input name="email" type="email" required maxlength="200"></label>
        <div class="m-toolbar"><button class="btn btn-primary" type="submit">${esc(T.requestSend)}</button><span class="status" id="m-request-status" aria-live="polite"></span></div>
      </form></section>`;
  const f = main.querySelector("#m-request");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = fill(T.requestText, { name: f.elements.name.value.trim(), email: f.elements.email.value.trim() });
    const r = await ctx.authed("/chat", { method: "POST", body: JSON.stringify({ question: text }) });
    main.querySelector("#m-request-status").textContent = r.ok ? T.requestSent : T.saveFailed;
    if (r.ok) f.reset();
  });
}

function billing(ctx, main, head, a) {
  const T = ctx.T, p = a.plan, u = a.usage, s = a.storage;
  main.innerHTML = head + `<p class="lede">${esc(T.billingLede)}</p>
    <div class="m-stats">
      <div><span>${esc(T.plan)}</span><b>${esc(p ? p.plan : "—")}</b>${p ? "" : `<small>${esc(T.noPlan)}</small>`}${p && p.notes ? `<small>${esc(p.notes)}</small>` : ""}</div>
      <div><span>${esc(T.seats)}</span><b>${esc(p && p.seats ? fill(T.seatsOf, { used: a.seatsUsed, seats: p.seats }) : fill(T.seatsUsed, { used: a.seatsUsed }))}</b></div>
      <div><span>${esc(T.questions)}</span><b>${u.questions}</b><small>${esc(T.usageTitle)}</small></div>
      <div><span>${esc(T.aiCost)}</span><b>${esc(money(u.cost, "USD"))}</b><small>${esc(T.usageTitle)}</small></div>
      <div><span>${esc(T.storageUsed)}</span><b>${esc(fill(T.storageOf, { used: size(s.bytes), limit: size(s.limit) }))}</b><small>${s.docs} · ${esc(T.uploads)}</small></div>
    </div>
    <h2>${esc(T.invoices)}</h2>
    ${a.invoices.length ? `<table class="m-table"><thead><tr><th scope="col">${esc(T.invoiceNumber)}</th><th scope="col">${esc(T.invoiceDate)}</th><th scope="col">${esc(T.invoiceAmount)}</th><th scope="col">${esc(T.invoiceStatus)}</th><th scope="col"><span class="sr-only">${esc(T.openInvoice)}</span></th></tr></thead>
      <tbody>${a.invoices.map((i) => `<tr><td>${esc(i.number)}</td><td>${esc(i.date ? fmtDate(i.date) : "")}</td><td>${i.amount == null ? "" : esc(money(i.amount, i.currency))}</td><td>${esc(i.status)}</td><td>${i.link ? `<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(T.openInvoice)}</a>` : ""}</td></tr>`).join("")}</tbody></table>`
      : `<p class="m-empty">${esc(T.noInvoices)}</p>`}`;
}
