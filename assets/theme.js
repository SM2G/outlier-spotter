// Runs before the page paints: dark by default, light if the user chose it.
(function () {
  var KEY = "outlierSpotter.theme";
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  var theme = saved === "light" ? "light" : "dark";
  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.add("preload"); // no transitions until the app has set its state
  try {
    if (localStorage.getItem("outlierSpotter.keys") || sessionStorage.getItem("outlierSpotter.keys"))
      root.classList.add("keys-ready"); // start with step 1 folded, no flash
  } catch (e) { /* storage blocked */ }

  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("theme-toggle");
    if (!btn) return;
    function label() {
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      btn.textContent = "";
      var icon = document.createElement("span");
      icon.className = "theme-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = dark ? "☀" : "☾";
      var text = document.createElement("span");
      text.className = "theme-label";
      text.textContent = dark ? "Light mode" : "Dark mode";
      btn.append(icon, text);
      btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    }
    label();
    btn.addEventListener("click", function () {
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* ignore */ }
      label();
    });
  });
})();
