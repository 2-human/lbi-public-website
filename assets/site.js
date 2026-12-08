// LBI Consulting design proposal: the menu on small screens, and video players that load only when asked.
(function () {
  var nav = document.getElementById("nav"), btn = nav && nav.querySelector(".menu-btn");
  if (btn) btn.addEventListener("click", function () { var o = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", String(o)); });
  // an episode's YouTube player loads only after a click, so a page view sends nothing to YouTube
  document.querySelectorAll(".embed-slot[data-embed]").forEach(function (slot) {
    var b = slot.querySelector("button");
    if (!b) return;
    b.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = slot.getAttribute("data-embed").replace("www.youtube.com", "www.youtube-nocookie.com") + "&autoplay=1";
      f.title = slot.getAttribute("data-title") || "Video";
      f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
      slot.innerHTML = ""; slot.appendChild(f);
    });
  });
})();
