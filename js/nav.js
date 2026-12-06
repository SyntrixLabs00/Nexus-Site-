(function () {
  var header = document.querySelector("header");
  var nav = header && header.querySelector("nav");
  if (!header || !nav) return;

  var toggle = header.querySelector(".nsl-nav-toggle");
  var cart = header.querySelector(".nsl-cartlink");

  if (toggle) {
    toggle.addEventListener("change", function () {
      header.classList.toggle("nav-open", toggle.checked);
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        toggle.checked = false;
        header.classList.remove("nav-open");
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.checked) {
        toggle.checked = false;
        header.classList.remove("nav-open");
        toggle.focus();
      }
    });
  }

  if (!cart) return;
  if (document.getElementById("cart-box")) cart.href = "#cart-box";

  function count() {
    var n = 0;
    try {
      var data = JSON.parse(localStorage.getItem("nsl-cart")) || {};
      Object.keys(data).forEach(function (id) { n += data[id].qty || 0; });
    } catch (e) {}
    return n;
  }
  function paint() {
    var n = count();
    var badge = cart.querySelector(".nsl-badge");
    if (!badge) return;
    if (n > 0) {
      badge.hidden = false;
      badge.textContent = n > 99 ? "99" : String(n);
    } else {
      badge.hidden = true;
    }
  }
  paint();
  document.addEventListener("click", function () { setTimeout(paint, 0); });
  window.addEventListener("storage", paint);
})();
