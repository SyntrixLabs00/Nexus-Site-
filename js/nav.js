(function () {
  var header = document.querySelector("header");
  if (!header) return;

  if (!document.getElementById("nsl-paynote")) {
    var note = document.createElement("div");
    note.id = "nsl-paynote";
    note.className = "nsl-paynote";
    var track = document.createElement("div");
    track.className = "nsl-paynote-track";
    function line(hidden) {
      var p = document.createElement("p");
      if (hidden) p.setAttribute("aria-hidden", "true");
      p.appendChild(document.createTextNode("Payments via the shop for Bitcoin and Monero are currently experiencing connectivity issues. Please "));
      var link = document.createElement("a");
      link.href = "mailto:admin@nexussequencelabs.com";
      link.textContent = "email for your order";
      p.appendChild(link);
      p.appendChild(document.createTextNode("."));
      return p;
    }
    track.appendChild(line(false));
    track.appendChild(line(true));
    note.appendChild(track);
    header.insertBefore(note, header.firstChild);
  }

  var nav = header.querySelector("nav");
  if (!nav) return;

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
  
  // Add a customer account link consistently across site pages.
  if (!nav.querySelector('a[href="/account/"]')) {
    var accountLink = document.createElement("a");
    accountLink.href = "/account/";
    accountLink.textContent = "Account";
    if (window.location.pathname.indexOf("/account") === 0) {
      accountLink.setAttribute("aria-current", "page");
    }
    nav.appendChild(accountLink);
  }
})();
