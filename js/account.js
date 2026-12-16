(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var config = window.NEXUS_SUPABASE_CONFIG;
  if (!config || !config.url || !config.publishableKey || !window.supabase) {
    showMessage("nsl-auth-message", "Account services are temporarily unavailable. Please try again later.", "error");
    return;
  }
  var client = window.supabase.createClient(config.url, config.publishableKey);
  var authPanel = $("nsl-auth-panel"), authLayout = $("nsl-auth-layout"), dashboard = $("nsl-dashboard");
  var signinForm = $("nsl-signin-form"), signupForm = $("nsl-signup-form"), resetForm = $("nsl-reset-form");
  var recoveryMode = false;

  function showMessage(id, message, kind) {
    var el = $(id); if (!el) return;
    el.textContent = message || "";
    el.dataset.kind = kind || "info";
    el.style.display = message ? "block" : "none";
  }
  function setBusy(form, busy) {
    if (!form) return;
    form.querySelectorAll("button").forEach(function (b) { b.disabled = busy; });
  }
  function switchMode(mode) {
    signinForm.classList.toggle("nsl-account-hidden", mode !== "signin");
    signupForm.classList.toggle("nsl-account-hidden", mode !== "signup");
    resetForm.classList.toggle("nsl-account-hidden", mode !== "reset");
    $("nsl-tab-signin").setAttribute("aria-pressed", mode === "signin" ? "true" : "false");
    $("nsl-tab-signup").setAttribute("aria-pressed", mode === "signup" ? "true" : "false");
    $("nsl-tab-signin").classList.toggle("nsl-account-hidden", mode === "reset");
    $("nsl-tab-signup").classList.toggle("nsl-account-hidden", mode === "reset");
    showMessage("nsl-auth-message", "", "");
  }
  function showDashboard(user) {
    authLayout.classList.add("nsl-account-hidden");
    authPanel.classList.add("nsl-account-hidden");
    dashboard.classList.remove("nsl-account-hidden");
    $("nsl-welcome").textContent = "Welcome, " + ((user.user_metadata && user.user_metadata.full_name) || "Researcher");
    $("nsl-account-email").textContent = user.email || "";
    // Auth callbacks and the initial session lookup can both fire for one login.
    // Load account data once per signed-in user to avoid overlapping requests.
    if (dashboard.dataset.userId !== user.id) {
      dashboard.dataset.userId = user.id;
      // Defer database requests until after the auth-state callback completes.
      window.setTimeout(function () {
        if (dashboard.dataset.userId === user.id) loadAccountData(user).catch(function () { showMessage("nsl-dashboard-message", "Account information could not be loaded. Please refresh or contact support.", "error"); });
      }, 0);
    }
  }
  function showAuth() {
    dashboard.classList.add("nsl-account-hidden");
    authLayout.classList.remove("nsl-account-hidden");
    authPanel.classList.remove("nsl-account-hidden");
  }
  async function loadAccountData(user) {
    showMessage("nsl-dashboard-message", "", "");
    var profile = await client.from("customer_profiles").select("full_name,first_name,last_name,phone,organization").eq("id", user.id).maybeSingle();
    if (profile.error) {
      showMessage("nsl-dashboard-message", "We couldn't load your profile right now. Please refresh or contact support.", "error");
    } else {
      var saved = profile.data || {};
      var metadataName = (user.user_metadata && user.user_metadata.full_name) || saved.full_name || "";
      var nameParts = String(metadataName).trim().split(/\s+/);
      $("nsl-profile-first-name").value = saved.first_name || nameParts.shift() || "";
      $("nsl-profile-last-name").value = saved.last_name || nameParts.join(" ");
      $("nsl-profile-phone").value = saved.phone || "";
      $("nsl-profile-organization").value = saved.organization || "";
      $("nsl-profile-email").value = user.email || "";
    }
    var orders = await client.from("customer_orders")
      .select("order_number,order_total,currency,order_status,created_at,buyer_name,buyer_email,items_summary,shipping_address,fulfillment_status,shipping_carrier,tracking_number")
      // Database RLS scopes this result to the signed-in customer by customer_id
      // or authenticated email, preserving both linked and legacy orders.
      .order("created_at", { ascending: false }).limit(25);
    var orderBox = $("nsl-orders-list");
    if (orders.error) {
      orderBox.textContent = "Order history is temporarily unavailable.";
    } else if (!orders.data || !orders.data.length) {
      orderBox.textContent = "No order records are currently associated with this account.";
    } else {
      var list = document.createElement("div");
      list.className = "nsl-customer-order-list";
      function node(tag, className, value) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (value !== undefined && value !== null) el.textContent = String(value);
        return el;
      }
      function detail(parent, label, value) {
        if (value === null || value === undefined || String(value).trim() === "") return;
        var row = node("div", "nsl-customer-order-detail");
        row.append(node("span", "nsl-customer-order-detail-label", label), node("span", "nsl-customer-order-detail-value", value));
        parent.appendChild(row);
      }
      function paymentText(status) {
        var labels = {
          pending: "Awaiting payment",
          paid: "Payment received",
          processing: "Payment received",
          shipped: "Payment received",
          completed: "Payment received",
          cancelled: "Payment not completed",
          refunded: "Refund recorded"
        };
        return labels[String(status || "").toLowerCase()] || "Status unavailable";
      }
      function orderStatusLabel(status) {
        var labels = {
          pending: "Pending",
          paid: "Paid",
          processing: "Processing",
          shipped: "Shipped",
          completed: "Completed",
          cancelled: "Cancelled",
          refunded: "Refunded"
        };
        return labels[String(status || "").toLowerCase()] || "Status unavailable";
      }
      function fulfillmentText(status) {
        var labels = { not_started: "Not yet started", processing: "Processing", shipped: "Shipped", completed: "Completed", on_hold: "On hold" };
        return labels[String(status || "not_started").toLowerCase()] || "Not yet started";
      }
      function addTimeline(parent, orderStatus, fulfillmentStatus) {
        var normalizedStatus = String(orderStatus || "").toLowerCase();
        var cancelled = normalizedStatus === "cancelled";
        var refunded = normalizedStatus === "refunded";
        var paid = ["paid", "processing", "shipped", "completed"].indexOf(normalizedStatus) !== -1;
        var fulfillment = String(fulfillmentStatus || "not_started").toLowerCase();
        var shipped = fulfillment === "shipped" || fulfillment === "completed";
        var completed = fulfillment === "completed";
        var timeline = node("div", "nsl-order-timeline" + (cancelled ? " is-cancelled" : ""));
        timeline.appendChild(node("h4", "nsl-order-section-title", (cancelled || refunded) ? "Order outcome" : "Order progress"));
        if (cancelled || refunded) {
          var stop = node("div", "nsl-order-cancelled-step" + (refunded ? " is-refunded" : ""));
          stop.append(node("span", "nsl-order-step-mark", refunded ? "↺" : "×"), node("span", "", refunded ? "Refund recorded" : "Order cancelled"));
          timeline.appendChild(stop);
          timeline.appendChild(node("p", "nsl-order-timeline-note", refunded
            ? "A refund has been recorded for this order. Contact support if you need assistance with its processing."
            : "Payment was not completed, so this order will not be fulfilled or shipped."));
        } else {
          var steps = [
            { label: "Order placed", done: true },
            { label: "Payment confirmed", done: paid },
            { label: "Processing", done: ["processing", "shipped", "completed"].indexOf(fulfillment) !== -1 },
            { label: "Shipped", done: shipped },
            { label: "Completed", done: completed }
          ];
          var track = node("div", "nsl-order-steps");
          steps.forEach(function (step, index) {
            var item = node("div", "nsl-order-step" + (step.done ? " is-done" : ""));
            item.append(node("span", "nsl-order-step-dot", step.done ? "✓" : String(index + 1)), node("span", "nsl-order-step-label", step.label));
            track.appendChild(item);
          });
          timeline.appendChild(track);
        }
        parent.appendChild(timeline);
      }
      orders.data.forEach(function (o) {
        var status = String(o.order_status || "pending").toLowerCase();
        var cancelled = status === "cancelled";
        var card = node("details", "nsl-customer-order" + (cancelled ? " is-cancelled" : ""));
        var summary = node("summary", "nsl-customer-order-summary");
        var identity = node("span", "nsl-customer-order-identity");
        identity.append(node("span", "nsl-order-kicker", "ORDER REFERENCE"), node("strong", "nsl-customer-order-number", o.order_number || "Order"));
        identity.appendChild(node("small", "nsl-customer-order-date", o.created_at ? "Placed " + new Date(o.created_at).toLocaleDateString() : "Date unavailable"));
        var amount = node("span", "nsl-customer-order-amount");
        amount.append(node("small", "", "ORDER TOTAL"), node("strong", "", Number(o.order_total || 0).toFixed(2) + " " + (o.currency || "USD")));
        var stateClass = cancelled ? "state-cancelled" : status === "refunded" ? "state-refunded" : ["paid", "processing", "shipped", "completed"].indexOf(status) !== -1 ? "state-paid" : "state-pending";
        var state = node("span", "nsl-order-state " + stateClass, orderStatusLabel(status));
        var action = node("span", "nsl-customer-order-toggle", "View order");
        summary.append(identity, amount, state, action);
        card.appendChild(summary);

        var panel = node("div", "nsl-customer-order-panel");
        var top = node("div", "nsl-order-panel-heading");
        top.append(node("span", "nsl-order-kicker", "ORDER DETAILS"), node("span", "nsl-order-panel-reference", o.order_number || ""));
        panel.appendChild(top);
        addTimeline(panel, status, o.fulfillment_status);

        var columns = node("div", "nsl-order-detail-columns");
        var purchase = node("section", "nsl-order-detail-card");
        purchase.appendChild(node("h4", "nsl-order-section-title", "Purchase summary"));
        detail(purchase, "Order number", o.order_number);
        detail(purchase, "Date placed", o.created_at ? new Date(o.created_at).toLocaleString() : "");
        detail(purchase, "Payment status", paymentText(status));
        detail(purchase, "Order total", Number(o.order_total || 0).toFixed(2) + " " + (o.currency || "USD"));
        if (o.items_summary) {
          purchase.appendChild(node("h5", "nsl-order-subheading", "Items ordered"));
          purchase.appendChild(node("p", "nsl-customer-order-copy", o.items_summary));
        }
        columns.appendChild(purchase);

        var delivery = node("section", "nsl-order-detail-card");
        delivery.appendChild(node("h4", "nsl-order-section-title", "Delivery"));
        detail(delivery, "Fulfillment", fulfillmentText(o.fulfillment_status));
        if (o.shipping_address) delivery.appendChild(node("p", "nsl-customer-order-copy nsl-order-address", o.shipping_address));
        else delivery.appendChild(node("p", "nsl-order-muted", "Shipping information will appear here when available."));
        if (o.shipping_carrier || o.tracking_number) {
          delivery.appendChild(node("h5", "nsl-order-subheading", "Tracking information"));
          detail(delivery, "Carrier", o.shipping_carrier);
          detail(delivery, "Tracking number", o.tracking_number);
        }
        columns.appendChild(delivery);
        panel.appendChild(columns);

        var note = node("p", "nsl-customer-order-note");
        note.textContent = cancelled
          ? "This invoice expired or was invalidated before payment was completed. No shipment will be sent for this order."
          : status === "refunded"
            ? "A refund is recorded for this order. Please contact support if you have questions about its processing."
            : status === "pending"
              ? "Your order is awaiting payment confirmation. Fulfillment begins after payment is confirmed."
              : "This information reflects the latest order and fulfillment status recorded by Nexus Sequence Labs.";
        panel.appendChild(note);
        card.appendChild(panel);
        card.addEventListener("toggle", function () {
          action.textContent = card.open ? "Close details" : "View order";
        });
        list.appendChild(card);
      });
      orderBox.replaceChildren(list);
    }
    // RLS limits rewards to the signed-in customer; this explicit ownership filter
    // also keeps the browser request narrowly scoped.
    var rewards = await client.from("customer_rewards")
      .select("reward_type,reward_value,reward_status,issued_at,expires_at")
      .eq("customer_id", user.id)
      .order("issued_at", { ascending: false }).limit(25);
    var rewardBox = $("nsl-rewards-list");
    if (rewardBox) {
      if (rewards.error) rewardBox.textContent = "Rewards information is temporarily unavailable.";
      else if (!rewards.data || !rewards.data.length) rewardBox.textContent = "No rewards are currently associated with this account.";
      else {
        rewardBox.textContent = "";
        rewards.data.forEach(function (reward) {
          var item = document.createElement("div");
          item.className = "nsl-reward-item";
          var description = document.createElement("span");
          description.textContent = String(reward.reward_type || "Reward") + (reward.reward_value ? " — " + reward.reward_value : "");
          var status = document.createElement("span");
          status.textContent = String(reward.reward_status || "Status unavailable");
          item.append(description, status);
          rewardBox.appendChild(item);
        });
      }
    }

  }

  $("nsl-tab-signin").addEventListener("click", function () { switchMode("signin"); });
  $("nsl-tab-signup").addEventListener("click", function () { switchMode("signup"); });
  $("nsl-forgot-password").addEventListener("click", function () {
    switchMode("signin");
    var email = $("nsl-signin-email").value.trim();
    if (!email) { showMessage("nsl-auth-message", "Enter your email address above, then choose Forgot your password.", "info"); return; }
    client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/account/" }).then(function (r) {
      showMessage("nsl-auth-message", r.error ? r.error.message : "If an account exists for that address, a password-reset email has been sent.", r.error ? "error" : "success");
    });
  });

  signinForm.addEventListener("submit", async function (e) {
    e.preventDefault(); setBusy(signinForm, true);
    var r = await client.auth.signInWithPassword({ email: $("nsl-signin-email").value.trim(), password: $("nsl-signin-password").value });
    setBusy(signinForm, false);
    if (r.error) showMessage("nsl-auth-message", r.error.message, "error");
    else showDashboard(r.data.user);
  });

  signupForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    var name=$("nsl-signup-name").value.trim(), email=$("nsl-signup-email").value.trim();
    var password=$("nsl-signup-password").value, confirm=$("nsl-signup-confirm").value;
    if (password.length < 8) { showMessage("nsl-auth-message", "Use a password with at least 8 characters.", "error"); return; }
    if (password !== confirm) { showMessage("nsl-auth-message", "The passwords do not match.", "error"); return; }
    setBusy(signupForm, true);
    var r=await client.auth.signUp({ email:email, password:password, options:{ data:{ full_name:name }, emailRedirectTo:window.location.origin+"/account/" } });
    setBusy(signupForm, false);
    if (r.error) showMessage("nsl-auth-message", r.error.message, "error");
    else if (r.data.session) showDashboard(r.data.user);
    else showMessage("nsl-auth-message", "Registration received. Check your email for a confirmation link. After confirming your address, return here and sign in.", "success");
  });

  resetForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    var p=$("nsl-new-password").value, c=$("nsl-new-password-confirm").value;
    if (p.length < 8 || p !== c) { showMessage("nsl-auth-message", p !== c ? "The passwords do not match." : "Use at least 8 characters.", "error"); return; }
    setBusy(resetForm, true);
    var r=await client.auth.updateUser({ password:p });
    setBusy(resetForm, false);
    if (r.error) showMessage("nsl-auth-message", r.error.message, "error");
    else { recoveryMode=false; switchMode("signin"); showMessage("nsl-auth-message", "Password updated. You can now sign in with your new password.", "success"); await client.auth.signOut(); }
  });

  $("nsl-profile-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var firstName=$("nsl-profile-first-name").value.trim();
    var lastName=$("nsl-profile-last-name").value.trim();
    var phone=$("nsl-profile-phone").value.trim();
    var organization=$("nsl-profile-organization").value.trim();
    if (!firstName || !lastName) { showMessage("nsl-dashboard-message", "Please enter both your first and last name.", "error"); return; }
    var session=await client.auth.getUser();
    if (!session.data.user) { showAuth(); return; }
    var name=firstName+" "+lastName;
    var r=await client.from("customer_profiles").update({
      full_name:name, first_name:firstName, last_name:lastName,
      phone:phone || null, organization:organization || null, updated_at:new Date().toISOString()
    }).eq("id", session.data.user.id).select("id").single();
    if (r.error) showMessage("nsl-dashboard-message", "Your profile could not be saved. Please try again.", "error");
    else {
      var authUpdate=await client.auth.updateUser({ data:{ full_name:name } });
      $("nsl-welcome").textContent="Welcome, "+firstName;
      showMessage("nsl-dashboard-message", authUpdate.error ? "Profile saved. Your sign-in display name could not be refreshed yet." : "Profile updated.", authUpdate.error ? "info" : "success");
    }
  });

  $("nsl-signout").addEventListener("click", async function () {
    var r=await client.auth.signOut();
    if (r.error) showMessage("nsl-dashboard-message", "Unable to sign out. Please try again.", "error");
    else { dashboard.dataset.userId = ""; showAuth(); switchMode("signin"); showMessage("nsl-auth-message", "You have been signed out.", "success"); }
  });

  var accountNavLinks = Array.prototype.slice.call(document.querySelectorAll(".nsl-customer-nav"));
  var accountViews = Array.prototype.slice.call(document.querySelectorAll(".nsl-customer-view"));
  function activateAccountView(target) {
    var id = target && document.getElementById(target.replace(/^#/, ""));
    if (!id || !id.classList.contains("nsl-customer-view")) id = document.getElementById("account-overview");
    accountViews.forEach(function (view) { view.classList.toggle("is-active", view === id); });
    accountNavLinks.forEach(function (link) {
      var active = link.getAttribute("href") === "#" + id.id;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }
  accountNavLinks.forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
      var target = link.getAttribute("href");
      if (window.location.hash !== target) window.history.replaceState(null, "", target);
      activateAccountView(target);
    });
  });
  window.addEventListener("hashchange", function () { activateAccountView(window.location.hash); });
  activateAccountView(window.location.hash || "#account-overview");

  window.addEventListener("unhandledrejection", function () {
    document.querySelectorAll(".nsl-account-form button").forEach(function (button) { button.disabled = false; });
    showMessage("nsl-auth-message", "The account service did not respond. Please try again.", "error");
    showMessage("nsl-dashboard-message", "The account service did not respond. Please try again.", "error");
  });

  client.auth.onAuthStateChange(function (event, session) {
    if (event === "PASSWORD_RECOVERY") { recoveryMode=true; showAuth(); switchMode("reset"); }
    else if (session && session.user) showDashboard(session.user);
    else if (!recoveryMode) { dashboard.dataset.userId = ""; showAuth(); }
  });
  client.auth.getSession().then(function (r) {
    if (r.data.session && r.data.session.user) showDashboard(r.data.session.user);
    else if (!recoveryMode) showAuth();
  }).catch(function () {
    showMessage("nsl-auth-message", "We could not check your sign-in status. Refresh the page and try again.", "error");
  });
})();
