(function () {
  if (document.getElementById("age-gate")) return;
  var KEY = "nsl-age-ok";
  var saved = false;
  try { saved = localStorage.getItem(KEY) === "1"; } catch (e) {}

  var gate = document.createElement("div");
  gate.className = saved ? "age-gate hidden" : "age-gate";
  gate.id = "age-gate";
  gate.tabIndex = -1;
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.setAttribute("aria-labelledby", "age-title");
  gate.setAttribute("aria-describedby", "age-copy");
  if (saved) gate.setAttribute("aria-hidden", "true");
  gate.innerHTML =
    '<div class="age-gate-box">' +
      '<h2 id="age-title">21+ Research Access</h2>' +
      '<p id="age-copy">This site is for researchers 21 or older. Materials are supplied for laboratory research only. They are not for human use, veterinary use, or any use outside a research setting. Checking the box is your own statement. It does not check your identity.</p>' +
      '<label><input type="checkbox" id="age-check"> ' +
      '<span>I am 21 or older. I understand these materials are for laboratory research only, and not for human or veterinary use.</span></label>' +
      '<button type="button" id="age-enter" disabled>Continue</button>' +
    '</div>';

  if (!document.body) return;
  document.body.insertBefore(gate, document.body.firstChild);
  if (saved) return;

  var box = document.getElementById("age-check");
  var btn = document.getElementById("age-enter");

  function pageNodes() {
    return Array.prototype.filter.call(document.body.children, function (node) {
      return node !== gate;
    });
  }
  function lock() {
    if (gate.classList.contains("hidden")) return;
    document.body.style.overflow = "hidden";
    pageNodes().forEach(function (node) { node.setAttribute("inert", ""); });
  }
  function unlock() {
    document.body.style.overflow = "";
    pageNodes().forEach(function (node) { node.removeAttribute("inert"); });
  }
  function closeGate() {
    if (!box.checked) return;
    try { localStorage.setItem(KEY, "1"); } catch (e) {}
    gate.classList.add("hidden");
    gate.setAttribute("aria-hidden", "true");
    unlock();
  }
  function focusables() {
    return gate.querySelectorAll("input:not(:disabled), button:not(:disabled)");
  }

  lock();
  document.addEventListener("DOMContentLoaded", lock);

  box.addEventListener("change", function () { btn.disabled = !box.checked; });
  btn.addEventListener("click", closeGate);

  document.addEventListener("focusin", function (e) {
    if (gate.classList.contains("hidden") || gate.contains(e.target)) return;
    var list = focusables();
    (list[0] || gate).focus();
  });

  gate.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      closeGate();
      return;
    }
    if (e.key !== "Tab") return;
    var list = focusables();
    if (!list.length) return;
    var first = list[0];
    var last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  gate.focus();
})();
