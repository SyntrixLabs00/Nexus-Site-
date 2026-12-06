(function () {
  if (document.getElementById("age-gate")) return;
  var KEY = "nsl-age-ok";
  var gate = document.createElement("div");
  gate.className = "age-gate";
  gate.id = "age-gate";
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.setAttribute("aria-labelledby", "age-title");
  gate.innerHTML =
    '<div class="age-gate-box">' +
      '<h2 id="age-title">21+ Research Access</h2>' +
      '<p>This site is for researchers 21 or older. Materials are supplied for laboratory research only. They are not for human use, veterinary use, or any use outside a research setting.</p>' +
      '<label><input type="checkbox" id="age-check"> ' +
      '<span>I am 21 or older. I understand these materials are for laboratory research only, and not for human or veterinary use.</span></label>' +
      '<button type="button" id="age-enter" disabled>Enter</button>' +
    '</div>';
  document.body.insertBefore(gate, document.body.firstChild);

  var box = document.getElementById("age-check");
  var btn = document.getElementById("age-enter");

  function others() {
    return Array.prototype.filter.call(document.body.children, function (node) {
      return node !== gate;
    });
  }
  function lock() {
    document.body.style.overflow = "hidden";
    others().forEach(function (node) { node.setAttribute("inert", ""); });
  }
  function unlock() {
    document.body.style.overflow = "";
    others().forEach(function (node) { node.removeAttribute("inert"); });
  }
  function closeGate() {
    try { localStorage.setItem(KEY, "1"); } catch (e) {}
    gate.classList.add("hidden");
    unlock();
  }

  try {
    if (localStorage.getItem(KEY) === "1") {
      gate.classList.add("hidden");
      return;
    }
  } catch (e) {}

  lock();
  box.focus();
  box.addEventListener("change", function () { btn.disabled = !box.checked; });
  btn.addEventListener("click", function () { if (box.checked) closeGate(); });
  gate.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      e.preventDefault();
      return;
    }
    if (e.key === "Enter") {
      if (!box.checked) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      closeGate();
      return;
    }
    if (e.key !== "Tab") return;
    var list = gate.querySelectorAll("input, button:not(:disabled)");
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
})();
