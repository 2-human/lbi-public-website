/*
 * LBI Consulting design proposal: sends the contact form to the staff hub's CRM inbox (Firestore hubs/lbi/inbox in
 * project lbi-consulting-hub). The rules accept one entry of exactly this shape and let nobody read it back; the
 * onInbox function files it into the CRM (People, Submissions, Activity) and deletes it.
 * Firebase (and App Check, once its key is set) load only when someone sends the form, so a page view loads no
 * third-party code. Pattern: 2human-admin/public/website/assets/contact.js.
 */
(function () {
  var SDK = "https://www.gstatic.com/firebasejs/10.12.0/";
  var CONFIG = {   // the "lbi hub" web app (public by design)
    apiKey: "AIzaSyD3s7QFj-0K6lw2Fv2xQxrdN4ZqxB2eOc4",
    authDomain: "lbi-consulting-hub.firebaseapp.com",
    projectId: "lbi-consulting-hub",
    storageBucket: "lbi-consulting-hub.firebasestorage.app",
    messagingSenderId: "77504637917",
    appId: "1:77504637917:web:9e1c197337ecb0799b6434"
  };
  var APP_CHECK_SITE_KEY = "";   // reCAPTCHA Enterprise key; empty until App Check is registered for this site
  var PATH = "hubs/lbi/inbox";

  var db = null;
  function connect() {
    if (db) return Promise.resolve(db);
    var mods = [import(SDK + "firebase-app.js"), import(SDK + "firebase-firestore.js")];
    if (APP_CHECK_SITE_KEY) mods.push(import(SDK + "firebase-app-check.js"));
    return Promise.all(mods).then(function (m) {
      var app = m[0].initializeApp(CONFIG, "website");
      if (APP_CHECK_SITE_KEY) m[2].initializeAppCheck(app, { provider: new m[2].ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
      db = { fs: m[1], db: m[1].getFirestore(app) };
      return db;
    });
  }

  function submit(f) {
    return connect().then(function (c) {
      var rec = {
        name: f.name, email: f.email, organization: f.organization, message: f.message,
        page: location.pathname.slice(0, 300), lang: "en-GB", consent: f.consent === true, createdAt: c.fs.serverTimestamp()
      };
      Object.keys(rec).forEach(function (k) { if (rec[k] === "" || rec[k] == null) delete rec[k]; });   // only filled fields
      return c.fs.setDoc(c.fs.doc(c.fs.collection(c.db, PATH)), rec);
    });
  }

  var form = document.getElementById("contact-form");
  if (!form) return;
  var status = form.querySelector(".status");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (form.website.value) return;   // filled by bots only
    if (!form.checkValidity()) { form.reportValidity(); return; }
    var btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    status.className = "status"; status.textContent = "";
    submit({
      name: (form.first.value.trim() + " " + form.last.value.trim()).trim().slice(0, 200),
      email: form.email.value.trim().slice(0, 200), organization: form.organization.value.trim().slice(0, 200),
      message: form.message.value.trim().slice(0, 5000), consent: form.consent.checked
    }).then(function () {
      status.className = "status ok"; status.textContent = status.getAttribute("data-ok"); form.reset();
    }).catch(function (err) {
      console.error(err); status.className = "status err"; status.textContent = status.getAttribute("data-err");
    }).then(function () { btn.disabled = false; });
  });
})();
