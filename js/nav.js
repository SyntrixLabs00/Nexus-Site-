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
      p.appendChild(document.createTextNode("Monero is currently experiencing issues as of December 8, 2026. Bitcoin is available on "));
      var shop = document.createElement("a");
      shop.href = "/shop/";
      shop.textContent = "the shop";
      p.appendChild(shop);
      p.appendChild(document.createTextNode(", or please "));
      var msg = document.createElement("a");
      msg.href = "/contact/";
      msg.textContent = "message us";
      p.appendChild(msg);
      p.appendChild(document.createTextNode(" for Monero orders."));
      return p;
    }
    track.appendChild(line(false));
    track.appendChild(line(true));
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
})();

