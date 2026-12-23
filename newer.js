/* A newer version of the app. deploy/web-build.mjs writes the version in the page and in version.js. This page asks version.js now and then,
   and offers the new one when they differ. It never loads by itself, and never while something typed or not saved would be lost.
   In the Mac app, and in web/ as it is, there is no version, so nothing here runs. */
(function () {
  var mine = (document.querySelector('meta[name="app-version"]') || {}).content || ""; if (!mine || window.top !== window.self) return;
  var KEY = "eventive-loaded", box = null, newest = "", last = Date.now(), waitT = 0, quiet = 0;
  function ask() {
    if (Date.now() - last < 60000 || document.hidden) return; last = Date.now();
    /* the page may talk to its database only, so the version comes as a script of the app's own folder, past any copy the browser keeps */
    var s = document.createElement("script"); s.src = "version.js?t=" + Date.now(); s.onload = function () { s.remove(); newest = String(window.EVENTIVE_NEWEST || ""); offer(); }; s.onerror = function () { s.remove(); }; document.head.appendChild(s);
  }
  /* loaded a moment ago and still the old one: the host gives out the new page a few minutes late */
  function tooSoon() { try { var x = JSON.parse(sessionStorage.getItem(KEY) || "null"); return !!x && x.v === newest && Date.now() - x.at < 600000; } catch (e) { return false; } }
  function offer() {
    if (!newest || newest === mine) { if (box) { box.remove(); box = null; } return; } if (box || tooSoon() || Date.now() < quiet) return;
    box = document.createElement("div"); box.className = "lvn lvn-ok lvn-new"; box.setAttribute("role", "status");
    box.innerHTML = '<i class=i-info></i><div class="lvn-b"><b>New version</b><span></span></div><div class="lvn-a"><button class="btn btn-sm" type="button">Load it</button><button class="x" type="button" aria-label="Close this message"><i class=i-x></i></button></div>';
    say("The app was updated. What you saved is safe."); box.querySelector(".btn").addEventListener("click", function (e) { e.stopPropagation(); load(0); });
    /* closed: it comes back after an hour */
    box.querySelector(".x").addEventListener("click", function (e) { e.stopPropagation(); clearTimeout(waitT); box.remove(); box = null; quiet = Date.now() + 3600000; }); document.body.appendChild(box);
  }
  function say(t) { box.querySelector("span").textContent = t; }
  function unsaved() { try { return !!LIVE.unsaved(); } catch (e) { return false; } }
  /* Something of the person can still be brought back, but only on this page: it asks first, and the next press goes on. asked: what the last press was told about */
  var asked = "", askedAt = 0;
  function left() { try { return LIVE.leftOver(); } catch (e) { return ""; } }
  function load(n) {
    clearTimeout(waitT); if (!box) return; var b = box.querySelector(".btn");
    if (unsaved()) {
      /* a change on its way is saved within a moment; something half typed waits for the person */
      if (n < 25) { b.disabled = true; say("Saving first"); waitT = setTimeout(function () { load(n + 1); }, 200); return; }
      b.disabled = false; say("Something is not saved yet. Save it or clear it, then load the new version."); return;
    }
    b.disabled = false; var l = left(); if (l && (l !== asked || Date.now() - askedAt > 60000)) {
      asked = l; askedAt = Date.now(); if (l === "form") toast("What you typed in the form is still here.", true, true);
      say(l === "form" ? "You closed a form without saving it. Bring it back first, or press Load it again to lose it." : "A message with your own work is still open. Answer it first, or press Load it again to lose it."); return;
    }
    try { sessionStorage.setItem(KEY, JSON.stringify({ v: newest, at: Date.now() })); } catch (e) { } location.reload();
  }
  setInterval(ask, 15 * 60000); window.addEventListener("focus", ask); document.addEventListener("visibilitychange", ask);
})();
