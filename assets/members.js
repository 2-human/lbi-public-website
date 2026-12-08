/*
 * LBI member area: email-link sign-in (accounts are invited by LBI; nobody can sign themselves up) and a chat that
 * answers only from LBI's website, through the lbi-assistant service. The page holds no data: everything a member
 * sees comes from the service after it has checked the member's sign-in.
 */
(function () {
  var SDK = "https://www.gstatic.com/firebasejs/10.12.0/";
  var CONFIG = {
    apiKey: "AIzaSyD3s7QFj-0K6lw2Fv2xQxrdN4ZqxB2eOc4",
    authDomain: "lbi-consulting-hub.firebaseapp.com",
    projectId: "lbi-consulting-hub",
    appId: "1:77504637917:web:9e1c197337ecb0799b6434"
  };
  var root = document.getElementById("members");
  var API = root.getAttribute("data-api");
  var SITE = root.getAttribute("data-site");   // relative path to the site root, for source links
  var KEY = "lbi-signin-email";
  var $ = function (id) { return document.getElementById(id); };
  var T = function (k) { return root.getAttribute("data-" + k) || ""; };
  var show = function (id) {
    ["m-loading", "m-signin", "m-sent", "m-denied", "m-chat"].forEach(function (x) { $(x).hidden = x !== id; });
    document.body.classList.toggle("app-mode", id === "m-chat");   // signed in: answers in the main column, chat in the drawer
  };
  var narrow = window.matchMedia("(max-width:768px)");
  var auth, A, turns = [], results = [];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // a small, safe Markdown: paragraphs, **bold**, *italic*, lists; [n] become links once the sources are known
  function render(text, sources) {
    var byN = {}; (sources || []).forEach(function (s) { byN[s.n] = s; });
    var html = esc(text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    html = html.replace(/\[(\d+)\]/g, function (m, n) {
      var s = byN[n]; if (!s) return sources ? "" : m;
      return '<a class="cite" href="' + SITE + s.path.replace(/^\//, "") + '/" title="' + esc(s.title) + '">' + n + "</a>";
    });
    return html.split(/\n{2,}/).map(function (block) {
      if (/^\s*([-*]|\d+\.)\s/m.test(block) && block.split("\n").every(function (l) { return /^\s*([-*]|\d+\.)\s/.test(l) || !l.trim(); })) {
        return "<ul>" + block.split("\n").filter(function (l) { return l.trim(); }).map(function (l) { return "<li>" + l.replace(/^\s*([-*]|\d+\.)\s/, "") + "</li>"; }).join("") + "</ul>";
      }
      return "<p>" + block.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  }

  function add(role, html, tag) {
    var d = document.createElement(tag || "div"); d.className = "msg " + role; d.innerHTML = html;
    $("m-log").appendChild(d); d.scrollIntoView({ block: "end", behavior: "smooth" }); return d;
  }

  function sourceCards(sources) {
    return "<h3>" + esc(T("sources-title")) + '</h3><ol class="sources">' + sources.map(function (s) {
      return '<li><a href="' + SITE + s.path.replace(/^\//, "") + '/"><b>' + s.n + "</b><span>" + esc(s.title) + (s.heading ? "<small>" + esc(s.heading) + "</small>" : "") + "</span></a></li>";
    }).join("") + "</ol>";
  }

  // the main column shows one answer at a time: the newest, or the one picked in the drawer
  function display(i) {
    var r = results[i]; if (!r) return;
    $("m-empty").hidden = true; $("m-result").hidden = false;
    $("m-rq").textContent = r.q;
    var a = $("m-answer");
    a.className = "answer" + (r.err ? " err" : "");
    a.innerHTML = r.err ? "<p>" + esc(r.err) + "</p>" : (r.text ? render(r.text, r.done ? r.sources : null) : '<p class="typing">' + esc(T("writing")) + "</p>");
    var src = $("m-sources"), has = r.done && !r.err && r.sources.length;
    src.hidden = !has; src.innerHTML = has ? sourceCards(r.sources) : "";
    results.forEach(function (x) { if (x.item) { if (x === r) x.item.setAttribute("aria-current", "true"); else x.item.removeAttribute("aria-current"); } });
    if (r.shown !== i) { r.shown = i; $("m-main").scrollTop = 0; }
  }

  function ask(q) {
    turns.push({ role: "user", content: q });
    add("you", "<p>" + esc(q) + "</p>");
    var i = results.length, r = { q: q, text: "", sources: [], done: false, err: "" };
    results.push(r);
    r.item = add("bot", "<p>" + esc(T("writing")) + "</p>", "button");
    r.item.type = "button"; r.item.disabled = true; r.item.setAttribute("aria-label", T("show") + ": " + q);
    r.item.addEventListener("click", function () { display(i); if (narrow.matches) fold(true); });
    display(i);
    var btn = $("m-send"); btn.disabled = true;
    return auth.currentUser.getIdToken().then(function (token) {
      return fetch(API + "/chat", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ messages: turns.slice(-6) }) });
    }).then(function (res) {
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || "The assistant could not answer just now. Please try again."); });
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) return;
          buf += dec.decode(x.value, { stream: true });
          var k;
          while ((k = buf.indexOf("\n")) >= 0) {
            var line = buf.slice(0, k); buf = buf.slice(k + 1);
            if (!line.trim()) continue;
            var ev; try { ev = JSON.parse(line); } catch (e) { continue; }
            if (ev.type === "text") { r.text += ev.text; display(i); }
            else if (ev.type === "sources") r.sources = ev.sources || [];
            else if (ev.type === "error") throw new Error(ev.message);
          }
          return pump();
        });
      }
      return pump();
    }).then(function () {
      r.done = true; turns.push({ role: "assistant", content: r.text });
      r.item.innerHTML = "<p>" + esc(T("answered")) + "</p>";
    }).catch(function (e) {
      turns.pop(); r.done = true; r.err = e.message;
      r.item.className = "msg bot err"; r.item.innerHTML = "<p>" + esc(e.message) + "</p>";
    }).then(function () {
      r.item.disabled = false; display(i);
      btn.disabled = false;
      if (narrow.matches) fold(true); else $("m-q").focus();   // on a phone, fold the sheet so the answer is in view
    });
  }

  // phone: the drawer is a bottom sheet that folds down to the question box
  function fold(on) {
    $("m-side").classList.toggle("collapsed", on);
    document.querySelector(".m-handle").setAttribute("aria-expanded", String(!on));
  }

  // Firebase loads after the page has painted and loaded: the member page shows at once, sign-in follows
  function boot() { Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js")]).then(function (m) {
    A = m[1];
    var app = m[0].initializeApp(CONFIG, "members");
    auth = A.getAuth(app);
    var finishing = Promise.resolve();
    if (A.isSignInWithEmailLink(auth, location.href)) {
      var email = localStorage.getItem(KEY) || window.prompt(root.getAttribute("data-confirm") || "");
      finishing = A.signInWithEmailLink(auth, email || "", location.href).then(function () {
        localStorage.removeItem(KEY); history.replaceState(null, "", location.pathname);
      }).catch(function (e) {
        history.replaceState(null, "", location.pathname);
        $("m-denied-why").textContent = /admin-restricted|user-disabled|user-not-found/.test(e.code || "") ? "" : (e.message || "");
        show("m-denied");
        return "denied";
      });
    }
    finishing.then(function (r) {
      if (r === "denied") return;
      A.onAuthStateChanged(auth, function (user) {
        if (!user) return show("m-signin");
        user.getIdTokenResult(true).then(function (t) {
          if (t.claims.role === "member" || t.claims.role === "admin") {
            $("m-who").textContent = user.email; show("m-chat");
          } else { $("m-denied-why").textContent = ""; show("m-denied"); }
        });
      });
    });

    $("m-signin-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var email = $("m-email").value.trim(); if (!email) return;
      var b = e.target.querySelector("button"); b.disabled = true;
      A.sendSignInLinkToEmail(auth, email, { url: location.origin + location.pathname, handleCodeInApp: true }).then(function () {
        localStorage.setItem(KEY, email); $("m-sent-to").textContent = email; show("m-sent");
      }).catch(function () { $("m-signin-err").textContent = "The sign-in link could not be sent. Please check the address and try again."; })
        .then(function () { b.disabled = false; });
    });
    $("m-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = $("m-q").value.trim(); if (!q || $("m-send").disabled) return;
      $("m-q").value = ""; ask(q);
    });
    $("m-q").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("m-form").requestSubmit(); } });
    document.querySelectorAll("[data-signout]").forEach(function (b) { b.addEventListener("click", function () { A.signOut(auth).then(function () { turns = []; results = []; $("m-log").innerHTML = ""; $("m-result").hidden = true; $("m-empty").hidden = false; }); }); });
    document.querySelector(".m-handle").addEventListener("click", function () { fold(!$("m-side").classList.contains("collapsed")); });
    if (narrow.matches) fold(true);
    document.querySelectorAll("[data-ask]").forEach(function (b) { b.addEventListener("click", function () { if (!$("m-send").disabled) ask(b.textContent.trim()); }); });
  }).catch(function () { $("m-loading").textContent = root.getAttribute("data-failed") || ""; }); }
  if (document.readyState === "complete") boot(); else window.addEventListener("load", boot);
})();
