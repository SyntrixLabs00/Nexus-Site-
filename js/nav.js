(function () {
  var header = document.querySelector("header");
  var nav = header && header.querySelector("nav");
  if (!header || !nav || header.querySelector(".nsl-tools")) return;

  var tools = document.createElement("div");
  tools.className = "nsl-tools";

  var cart = document.createElement("a");
  cart.className = "nsl-iconbtn nsl-cartlink";
  cart.href = document.getElementById("cart-box") ? "#cart-box" : "/shop/#cart-box";
  cart.setAttribute("aria-label", "Cart");
  cart.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><path d="M6 6L5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span class="nsl-badge" hidden>0</span>';

  var burger = document.createElement("button");
  burger.type = "button";
  burger.className = "nsl-iconbtn nsl-burger";
  burger.setAttribute("aria-label", "Menu");
  burger.setAttribute("aria-expanded", "false");
  burger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

  tools.appendChild(cart);
  tools.appendChild(burger);
  header.appendChild(tools);

  function setOpen(open) {
    header.classList.toggle("nav-open", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    burger.setAttribute("aria-label", open ? "Close menu" : "Menu");
    burger.innerHTML = open
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  }

  burger.addEventListener("click", function () {
    setOpen(!header.classList.contains("nav-open"));
  });
  nav.addEventListener("click", function (e) {
    if (e.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") setOpen(false);
  });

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
if (!header || !nav || header.querySelector(".nsl-tools")) return;
  var brand = header.querySelector(".brand");
  if (!brand) {
    var img = header.querySelector("img");
    if (img) brand = img.closest("a") || img.parentElement;
  }
  if (brand && !brand.querySelector(".brand-name")) {
    var name = document.createElement("span");
    name.className = "brand-name";
    name.innerHTML = "<span>Nexus</span><span>Sequence</span><span>Labs</span>";
    brand.appendChild(name);
  }
