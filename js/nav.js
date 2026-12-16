(function () {
  var header = document.querySelector("header");
  if (!header) return;

  if (!document.getElementById("nsl-coupon")) {
    var CODE = "HOLIDAY10";
    var ENDS = Date.parse("2026-12-26T04:59:59.000Z");
    var hidden = false;
    try { hidden = localStorage.getItem("nsl-coupon-hide") === CODE; } catch (e) {}
    if (!hidden && Date.now() <= ENDS) {
      var bar = document.createElement("div");
      bar.id = "nsl-coupon";
      bar.className = "nsl-coupon";
      var msg = document.createElement("p");
      msg.style.margin = "0";
      msg.appendChild(document.createTextNode("Code "));
      var codeLink = document.createElement("a");
      codeLink.href = "/shop/?code=HOLIDAY10";
      codeLink.textContent = CODE;
      msg.appendChild(codeLink);
      msg.appendChild(document.createTextNode(" takes 10% off through December 25."));
      bar.appendChild(msg);
      var close = document.createElement("button");
      close.type = "button";
      close.className = "nsl-coupon-x";
      close.setAttribute("aria-label", "Dismiss offer");
      close.textContent = "\u00d7";
      close.addEventListener("click", function () {
        try { localStorage.setItem("nsl-coupon-hide", CODE); } catch (e) {}
        bar.remove();
      });
      bar.appendChild(close);
      header.insertBefore(bar, header.firstChild);
    }
  }

  if (!document.getElementById("nsl-paynote")) {
    var note = document.createElement("div");
    note.id = "nsl-paynote";
    note.className = "nsl-paynote";
    var track = document.createElement("div");
    track.className = "nsl-paynote-track";
    function line(hidden, mode) {
      var p = document.createElement("p");
      if (hidden) p.setAttribute("aria-hidden", "true");
      if (mode === "bitcoin" || mode === "monero") {
        p.appendChild(document.createTextNode("Pay through the secure crypto checkout in "));
        var shop = document.createElement("a");
        shop.href = "/shop/";
        shop.textContent = "the shop";
        p.appendChild(shop);
        p.appendChild(document.createTextNode(mode === "monero" ? ". The invoice offers Bitcoin and Monero." : ". Bitcoin checkout is active. Monero checkout is not enabled yet; contact us before attempting an XMR payment."));
      } else {
        p.appendChild(document.createTextNode("Payment is not automatic yet. "));
        var emailShop = document.createElement("a");
        emailShop.href = "/shop/";
        emailShop.textContent = "The shop";
        p.appendChild(emailShop);
        p.appendChild(document.createTextNode(" sends an email request. Do not send Bitcoin or Monero until we reply."));
      }
      return p;
    }
    function fill(mode) {
      track.textContent = "";
      track.appendChild(line(false, mode));
      track.appendChild(line(true, mode));
    }
    fill("email");
    fetch("/api/checkout", { headers: { "accept": "application/json" } }).then(function (r) {
      return r.json();
    }).then(function (d) {
      if (d && d.enabled) fill(d.moneroEnabled ? "monero" : "bitcoin");
    }).catch(function () {});
    note.appendChild(track);
    header.insertBefore(note, header.firstChild);
  }


  var tools = header.querySelector(".nsl-tools");
  if (tools && !tools.querySelector(".nsl-socials")) {
    var socials = document.createElement("div");
    socials.className = "nsl-socials";
    socials.innerHTML = ''
      + '<a class="nsl-iconbtn nsl-social" href="https://x.com/NexusSeqLabs" target="_blank" rel="noopener noreferrer" aria-label="Nexus Sequence Labs on X">'
      + '<svg class="nsl-x" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 10.4 21.9 2h-2.1l-6.2 7.2L8.3 2H2.2l7.6 11L2.2 22h2.1l6.7-7.7L15.6 22h6.1l-7-11.6Zm-2.4 2.7-.8-1.1L5 3.6h2.6l5 7.2.8 1.1 6.5 9.4h-2.6l-5-7.2Z"/></svg></a>'
      + '<a class="nsl-iconbtn nsl-social" href="https://www.instagram.com/NexusSequenceLabs/" target="_blank" rel="noopener noreferrer" aria-label="Nexus Sequence Labs on Instagram">'
      + '<svg class="nsl-ig" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle class="nsl-ig-dot" cx="17.2" cy="6.8" r="0.9"/></svg></a>';
    var cartLink = tools.querySelector(".nsl-cartlink");
    if (cartLink) tools.insertBefore(socials, cartLink);
    else tools.appendChild(socials);
  }

  var existingCart = tools.querySelector(".nsl-cartlink");
  if (tools && !existingCart) {
    var cartLink = document.createElement("a");
    cartLink.className = "nsl-iconbtn nsl-cartlink";
    cartLink.href = "/cart/";
    cartLink.setAttribute("aria-label", "Cart");
    cartLink.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h15l-1.5 9h-12z"/><path d="M6 6L5 3H2"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span class="nsl-badge" hidden>0</span>';
    tools.appendChild(cartLink);
  }

  var nav = header.querySelector("nav");
  if (!nav) return;

  // Keep customer access available from every public page and the account page.
  if (!nav.querySelector('a[href="/account/"]')) {
    var accountLink = document.createElement("a");
    accountLink.href = "/account/";
    accountLink.textContent = "Account";
    if (location.pathname === "/account" || location.pathname === "/account/") accountLink.setAttribute("aria-current", "page");
    nav.appendChild(accountLink);
  }
  var footer = document.querySelector("footer");
  if (footer && !footer.querySelector('a[href="/account/"]')) {
    var helpHeading = Array.prototype.find.call(footer.querySelectorAll("h4"), function (el) { return el.textContent.trim() === "Help"; });
    if (helpHeading) { var accountFooter = document.createElement("a"); accountFooter.href = "/account/"; accountFooter.textContent = "Customer Account"; helpHeading.parentNode.appendChild(document.createElement("br")); helpHeading.parentNode.appendChild(accountFooter); }
  }
  if (!document.querySelector(".nsl-skip-link")) {
    var skip = document.createElement("a"); skip.className = "nsl-skip-link"; skip.href = "#main-content"; skip.textContent = "Skip to main content";
    header.parentNode.insertBefore(skip, header);
    var main = document.querySelector("main"); if (main && !main.id) main.id = "main-content";
  }

  var toggle = header.querySelector(".nsl-nav-toggle");
  var cart = header.querySelector(".nsl-cartlink");

  if (toggle) {
    var burger = header.querySelector(".nsl-burger");
    if (burger) {
      burger.setAttribute("role", "button");
      burger.setAttribute("tabindex", "0");
      burger.setAttribute("aria-controls", "site-nav");
      burger.setAttribute("aria-expanded", toggle.checked ? "true" : "false");
      burger.setAttribute("aria-label", toggle.checked ? "Close menu" : "Open menu");
      toggle.tabIndex = -1;
      toggle.setAttribute("aria-hidden", "true");
      burger.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle.checked = !toggle.checked; toggle.dispatchEvent(new Event("change", { bubbles: true })); }
      });
    }
    toggle.addEventListener("change", function () {
      header.classList.toggle("nav-open", toggle.checked);
      if (burger) { burger.setAttribute("aria-expanded", toggle.checked ? "true" : "false"); burger.setAttribute("aria-label", toggle.checked ? "Close menu" : "Open menu"); }
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        toggle.checked = false;
        toggle.dispatchEvent(new Event("change", { bubbles: true }));
        header.classList.remove("nav-open");
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.checked) {
        toggle.checked = false;
        toggle.dispatchEvent(new Event("change", { bubbles: true }));
        header.classList.remove("nav-open");
        if (burger) burger.focus();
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

