(function () {
  "use strict";
  var button = document.querySelector(".nsl-product-add");
  if (!button) return;
  var field = document.getElementById("nsl-product-qty");
  var feedback = document.getElementById("nsl-product-feedback");
  button.addEventListener("click", function () {
    var qty = Number.parseInt(field && field.value, 10);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
      if (feedback) feedback.textContent = "Choose a quantity from 1 to 99.";
      if (field) field.focus();
      return;
    }
    var id = button.getAttribute("data-id");
    var item = {
      name: button.getAttribute("data-name"),
      size: button.getAttribute("data-size"),
      price: Number(button.getAttribute("data-price")),
      qty: qty
    };
    if (!id || !item.name || !item.size || !Number.isFinite(item.price)) {
      if (feedback) feedback.textContent = "This listing could not be added. Please use the shop page.";
      return;
    }
    var cart = {};
    try {
      var saved = JSON.parse(localStorage.getItem("nsl-cart")) || {};
      if (saved && typeof saved === "object" && !Array.isArray(saved)) cart = saved;
    } catch (error) {}
    var current = cart[id] && Number.parseInt(cart[id].qty, 10);
    item.qty = Math.min(99, (Number.isInteger(current) && current > 0 ? current : 0) + qty);
    cart[id] = item;
    try {
      localStorage.setItem("nsl-cart", JSON.stringify(cart));
      var badge = document.querySelector(".nsl-badge");
      if (badge) {
        var count = Object.keys(cart).reduce(function (sum, key) {
          var n = Number.parseInt(cart[key] && cart[key].qty, 10);
          return sum + (Number.isInteger(n) && n > 0 ? n : 0);
        }, 0);
        badge.hidden = count === 0;
        badge.textContent = String(Math.min(99, count));
      }
      if (feedback) feedback.textContent = "Added to your cart. You can continue reviewing the research or view your cart.";
      field.value = "1";
    } catch (error) {
      if (feedback) feedback.textContent = "Your browser could not save the cart. Please use the shop page.";
    }
  });
})();