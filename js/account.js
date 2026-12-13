(function () {
  "use strict";
  var config = window.NEXUS_SUPABASE_CONFIG;
  if (!config || !config.url || !config.publishableKey || !window.supabase) {
    showMessage("nsl-auth-message", "Account services are temporarily unavailable. Please try again later.", "error");
    return;
  }
  var client = window.supabase.createClient(config.url, config.publishableKey);
  var $ = function (id) { return document.getElementById(id); };
  var authPanel = $("nsl-auth-panel"), dashboard = $("nsl-dashboard");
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
    authPanel.classList.add("nsl-account-hidden");
    dashboard.classList.remove("nsl-account-hidden");
    $("nsl-welcome").textContent = "Welcome, " + ((user.user_metadata && user.user_metadata.full_name) || "Researcher");
    $("nsl-account-email").textContent = user.email || "";
    loadAccountData(user);
  }
  function showAuth() {
    dashboard.classList.add("nsl-account-hidden");
    authPanel.classList.remove("nsl-account-hidden");
  }
  async function loadAccountData(user) {
    showMessage("nsl-dashboard-message", "", "");
    var profile = await client.from("customer_profiles").select("full_name").eq("id", user.id).maybeSingle();
    if (profile.error) {
      showMessage("nsl-dashboard-message", "We couldn't load your profile right now. Please refresh or contact support.", "error");
    } else {
      $("nsl-profile-name").value = (profile.data && profile.data.full_name) || (user.user_metadata && user.user_metadata.full_name) || "";
    }
    var orders = await client.from("customer_orders").select("order_number,order_total,currency,order_status,created_at").order("created_at", { ascending: false }).limit(25);
    var orderBox = $("nsl-orders-list");
    if (orders.error) {
      orderBox.textContent = "Order history is temporarily unavailable.";
    } else if (!orders.data || !orders.data.length) {
      orderBox.textContent = "No order records are currently associated with this account.";
    } else {
      var table = document.createElement("table"); table.className = "nsl-account-data";
      var head = document.createElement("tr");
      ["Order","Date","Total","Status"].forEach(function (label) { var th=document.createElement("th"); th.textContent=label; head.appendChild(th); });
      var thead=document.createElement("thead"); thead.appendChild(head); table.appendChild(thead);
      var tbody=document.createElement("tbody");
      orders.data.forEach(function (o) {
        var tr=document.createElement("tr");
        [o.order_number, new Date(o.created_at).toLocaleDateString(), Number(o.order_total).toFixed(2)+" "+o.currency, o.order_status].forEach(function (v) { var td=document.createElement("td"); td.textContent=String(v == null ? "" : v); tr.appendChild(td); });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody); orderBox.replaceChildren(table);
    }
    var rewards = await client.from("customer_rewards").select("reward_type,reward_value,reward_status,issued_at,expires_at").order("issued_at", { ascending: false }).limit(25);
    var rewardBox = $("nsl-rewards-list");
    if (rewards.error) {
      rewardBox.textContent = "Rewards information is temporarily unavailable.";
    } else if (rewards.data && rewards.data.length) {
      var list=document.createElement("ul");
      rewards.data.forEach(function (r) { var li=document.createElement("li"); li.style.color="#ccc"; li.textContent=r.reward_type+": "+Number(r.reward_value).toFixed(2)+" ("+r.reward_status+")"; list.appendChild(li); });
      rewardBox.replaceChildren(list);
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
    var name=$("nsl-profile-name").value.trim();
    if (!name) { showMessage("nsl-dashboard-message", "Please enter your name.", "error"); return; }
    var session=await client.auth.getUser();
    if (!session.data.user) { showAuth(); return; }
    var r=await client.from("customer_profiles").update({ full_name:name, updated_at:new Date().toISOString() }).eq("id",session.data.user.id);
    if (r.error) showMessage("nsl-dashboard-message", "Your profile could not be saved. Please try again.", "error");
    else {
      await client.auth.updateUser({ data:{ full_name:name } });
      $("nsl-welcome").textContent="Welcome, "+name;
      showMessage("nsl-dashboard-message", "Profile updated.", "success");
    }
  });

  $("nsl-signout").addEventListener("click", async function () {
    var r=await client.auth.signOut();
    if (r.error) showMessage("nsl-dashboard-message", "Unable to sign out. Please try again.", "error");
    else { showAuth(); switchMode("signin"); showMessage("nsl-auth-message", "You have been signed out.", "success"); }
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

  client.auth.onAuthStateChange(function (event, session) {
    if (event === "PASSWORD_RECOVERY") { recoveryMode=true; showAuth(); switchMode("reset"); }
    else if (session && session.user) showDashboard(session.user);
    else if (!recoveryMode) showAuth();
  });
  client.auth.getSession().then(function (r) {
    if (r.data.session && r.data.session.user) showDashboard(r.data.session.user);
    else if (!recoveryMode) showAuth();
  });
})();
