/* Runs before anything else on the page. 3 small things that the rest of the app does not need to know about. */
(function () {
  var root = document.documentElement;

  /* 1. The app never works inside another page: a strange page could lay itself over it and catch the presses. The host cannot send the rule for this,
     so the page holds it itself. Inside a frame the app gets no address for its database, and says so. */
  var framed = true; try { framed = window.top !== window.self; } catch (e) { }
  if (framed) {
    root.style.display = "none"; try { Object.defineProperty(window, "EVENTIVE", { value: Object.freeze({ url: "", key: "" }), writable: false, configurable: false }); } catch (e) { }
    window.addEventListener("load", function () { setTimeout(function () {
      var b = document.getElementById("gateBody"), a = document.createElement("a"), h = document.createElement("h1"), p = document.createElement("p"); if (!b) return;
      h.textContent = "Open the app by itself"; p.className = "gate-say"; p.textContent = "For safety it does not work inside another page."; a.className = "btn btn-primary gate-go"; a.href = location.href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Open the app";
      b.textContent = ""; b.appendChild(h); b.appendChild(p); b.appendChild(a); root.style.display = "";
    }, 50); });
    return;
  }

  /* 2. Scroll bars that take room (Windows, and a Mac with a mouse): the page keeps that room free, so nothing moves when a bar comes or goes. See "scroll bars that take room" in app.css */
  function bars() {
    var d = document.createElement("div"); d.style.cssText = "position:absolute;top:-99px;width:60px;height:60px;overflow:scroll"; root.appendChild(d); var w = d.offsetWidth - d.clientWidth; d.remove();
    if (w > 0) root.setAttribute("data-bars", w); else root.removeAttribute("data-bars");
  }
  document.addEventListener("DOMContentLoaded", bars); window.addEventListener("resize", bars);

  /* 3. The colour of the window bar (installed app) and of the phone's top bar follows the look that is on */
  function tint() { var m = document.querySelector('meta[name="theme-color"]'), c = getComputedStyle(root).getPropertyValue("--bar").trim(); if (m && /^#/.test(c) && m.content !== c) m.content = c; }
  document.addEventListener("DOMContentLoaded", function () { tint(); new MutationObserver(tint).observe(root, { attributes: true, attributeFilter: ["data-theme"] }); });
  try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { setTimeout(tint, 0); }); } catch (e) { }
})();
