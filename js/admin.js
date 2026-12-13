(function () {
  "use strict";
  var config = window.NEXUS_SUPABASE_CONFIG;
  var $ = function (id) { return document.getElementById(id); };
  var login = $("admin-login"), dashboard = $("admin-dashboard"), detail = $("customer-detail");
  if (!config || !window.supabase) {
    message("admin-login-message", "Account services are temporarily unavailable.", "error");
    return;
  }
  var client = window.supabase.createClient(config.url, config.publishableKey);
  var snapshot = null;
  var currentSession = null;
  var currentOrderId = null;

  function message(id, text, kind) {
    var el = $(id); if (!el) return;
    el.textContent = text || "";
    el.dataset.kind = kind || "info";
    el.style.display = text ? "block" : "none";
  }
  function cell(row, value) {
    var td = document.createElement("td");
    td.textContent = value == null || value === "" ? "—" : String(value);
    row.appendChild(td);
    return td;
  }
  function date(value) {
    return value ? new Date(value).toLocaleDateString() : "—";
  }
  function money(value, currency) {
    var n = Number(value);
    return Number.isFinite(n) ? n.toFixed(2) + " " + (currency || "USD") : "—";
  }
  function consentFor(customerId) {
    var events = snapshot.consents.filter(function (e) { return e.customer_id === customerId; });
    events.sort(function (a,b) { return new Date(b.recorded_at) - new Date(a.recorded_at); });
    return events.length ? events[0] : null;
  }
  function currentOptInCount() {
    var latest = new Map();
    snapshot.consents.forEach(function (event) {
      var prior = latest.get(event.customer_id);
      if (!prior || new Date(event.recorded_at) > new Date(prior.recorded_at)) latest.set(event.customer_id, event);
    });
    return Array.from(latest.values()).filter(function (event) { return event.opted_in === true; }).length;
  }
  function customerRows() {
    var tbody = $("customer-rows");
    tbody.replaceChildren();
    var q = $("customer-search").value.trim().toLowerCase();
    var users = snapshot.users.filter(function (u) {
      var p = snapshot.profiles.find(function (x) { return x.id === u.id; }) || {};
      return ((p.full_name || u.user_metadata && u.user_metadata.full_name || "") + " " + (u.email || "")).toLowerCase().includes(q);
    });
    if (!users.length) {
      var empty = document.createElement("tr"); cell(empty, "No matching customers."); empty.firstChild.colSpan = 5; tbody.appendChild(empty); return;
    }
    users.forEach(function (u) {
      var p = snapshot.profiles.find(function (x) { return x.id === u.id; }) || {};
      var name = p.full_name || u.user_metadata && u.user_metadata.full_name || "Unnamed customer";
      var consent = consentFor(u.id);
      var tr = document.createElement("tr"); tr.dataset.customerId = u.id; tr.tabIndex = 0; tr.setAttribute("role","button"); tr.setAttribute("aria-label","View customer " + name);
      cell(tr, name + " · " + (u.email || "No email"));
      cell(tr, date(p.created_at || u.created_at));
      cell(tr, u.email_confirmed_at ? "Confirmed" : "Pending");
      cell(tr, ordersForCustomer(u.id).length);
      cell(tr, consent ? (consent.opted_in ? "Opted in" : "Not opted in") : "No record");
      tr.addEventListener("click", function () { showCustomer(u.id); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showCustomer(u.id); } });
      tbody.appendChild(tr);
    });
  }
  function addDefinition(dl, label, value) {
    var dt=document.createElement("dt"), dd=document.createElement("dd");
    dt.textContent=label; dd.textContent=value == null || value === "" ? "—" : String(value);
    dl.append(dt,dd);
  }
  function showCustomer(id) {
    var u = snapshot.users.find(function (x) { return x.id === id; });
    var p = snapshot.profiles.find(function (x) { return x.id === id; }) || {};
    if (!u) return;
    $("detail-name").textContent = p.full_name || u.user_metadata && u.user_metadata.full_name || "Customer";
    $("detail-email").textContent = u.email || "";
    var dl=$("detail-account"); dl.replaceChildren();
    addDefinition(dl,"Customer ID",u.id);
    addDefinition(dl,"Registered",date(p.created_at || u.created_at));
    addDefinition(dl,"Email confirmed",u.email_confirmed_at ? date(u.email_confirmed_at) : "No");
    addDefinition(dl,"Profile last updated",date(p.updated_at));
    var consentBox=$("detail-consent"); consentBox.replaceChildren();
    var events=snapshot.consents.filter(function(e){return e.customer_id===id;}).sort(function(a,b){return new Date(b.recorded_at)-new Date(a.recorded_at);});
    if (!events.length) consentBox.textContent="No consent events recorded.";
    events.forEach(function(e){
      var line=document.createElement("p");
      line.textContent=(e.opted_in ? "Opted in" : "Opted out")+" · "+date(e.recorded_at)+" · "+e.consent_source+" · "+e.consent_text_version;
      consentBox.appendChild(line);
    });
    var orders=$("detail-orders"); orders.replaceChildren();
    var ownOrders=ordersForCustomer(id);
    if(!ownOrders.length){var r=document.createElement("tr");cell(r,"No order records.");r.firstChild.colSpan=6;orders.appendChild(r);}
    ownOrders.forEach(function(o){var r=document.createElement("tr");cell(r,o.order_number);cell(r,date(o.created_at));cell(r,o.items_summary);cell(r,o.shipping_address);cell(r,money(o.order_total,o.currency));cell(r,o.order_status);orders.appendChild(r);});
    var rewards=$("detail-rewards"); rewards.replaceChildren();
    var ownRewards=snapshot.rewards.filter(function(x){return x.customer_id===id;});
    if(!ownRewards.length){var r2=document.createElement("tr");cell(r2,"No reward records.");r2.firstChild.colSpan=4;rewards.appendChild(r2);}
    ownRewards.forEach(function(x){var r=document.createElement("tr");cell(r,x.reward_type);cell(r,money(x.reward_value,""));cell(r,x.reward_status);cell(r,date(x.issued_at));rewards.appendChild(r);});
    detail.classList.remove("nsl-admin-hidden");
    detail.scrollIntoView({behavior:"smooth",block:"start"});
  }

  function showOrder(id) {
    var o = snapshot.orders.find(function(x){ return x.id === id; });
    if (!o) return;
    $("order-detail-number").textContent = o.order_number || "Order details";
    $("order-detail-summary").textContent = (o.items_summary || "Order items unavailable") + " · " + money(o.order_total,o.currency);
    var info = $("order-detail-info"); info.replaceChildren();
    addDefinition(info,"Order number",o.order_number);
    addDefinition(info,"Created",o.created_at ? new Date(o.created_at).toLocaleString() : "—");
    addDefinition(info,"Last updated",o.updated_at ? new Date(o.updated_at).toLocaleString() : "—");
    addDefinition(info,"Items",o.items_summary);
    addDefinition(info,"Subtotal / total",money(o.order_total,o.currency));
    addDefinition(info,"Currency",o.currency);
    addDefinition(info,"Order status",o.order_status);
    addDefinition(info,"Order record ID",o.id);
    var customer = $("order-detail-customer"); customer.replaceChildren();
    addDefinition(customer,"Customer name",o.buyer_name || "—");
    addDefinition(customer,"Customer email",o.buyer_email || (o.customer_id ? customerEmail(o.customer_id) : "—"));
    addDefinition(customer,"Customer account ID",o.customer_id || "Guest checkout");
    addDefinition(customer,"Shipping address",o.shipping_address);
    var payment = $("order-detail-payment"); payment.replaceChildren();
    addDefinition(payment,"BTCPay invoice ID",o.btcpay_invoice_id);
    addDefinition(payment,"Payment status",o.order_status);
    currentOrderId = o.id;
    $("fulfillment-status").value = o.fulfillment_status || "not_started";
    $("fulfillment-carrier").value = o.shipping_carrier || "";
    $("fulfillment-tracking").value = o.tracking_number || "";
    $("fulfillment-notes").value = o.internal_notes || "";
    $("order-fulfillment-current").textContent = $("fulfillment-status").selectedOptions[0].textContent;
    loadFulfillmentHistory(o.id);
    $("admin-order-detail").classList.remove("nsl-admin-hidden");
    $("admin-order-detail").scrollIntoView({behavior:"smooth",block:"start"});
  }

  function customerEmail(id) {
    var user = snapshot.users.find(function (u) { return u.id === id; });
    return user && user.email ? user.email : "Unknown customer";
  }
  function ordersForCustomer(id) {
    var user = snapshot.users.find(function (u) { return u.id === id; });
    var email = user && user.email ? user.email.toLowerCase() : "";
    return snapshot.orders.filter(function (o) {
      return o.customer_id === id || (email && String(o.buyer_email || "").toLowerCase() === email);
    });
  }
  function orderCustomer(order) {
    if (order.customer_id) return customerEmail(order.customer_id);
    return (order.buyer_name || "Guest checkout") + (order.buyer_email ? " · " + order.buyer_email : "");
  }
  function renderGlobalRecords() {
    function fill(id, rows, emptyText, span) {
      var body = $(id); body.replaceChildren();
      if (!rows.length) {
        var tr = document.createElement("tr"), td = document.createElement("td");
        td.colSpan = span; td.textContent = emptyText; tr.appendChild(td); body.appendChild(tr); return;
      }
      rows.forEach(function (values) {
        var tr = document.createElement("tr");
        values.forEach(function (value) { cell(tr, value); });
        body.appendChild(tr);
      });
    }
    var orderBody = $("admin-order-rows"); 
    orderBody.replaceChildren();
    if (!snapshot.orders.length) {
      var emptyOrder = document.createElement("tr"), emptyCell = document.createElement("td");
      emptyCell.colSpan = 7; emptyCell.textContent = "No order records yet."; emptyOrder.appendChild(emptyCell); orderBody.appendChild(emptyOrder);
    } else {
      snapshot.orders.forEach(function (o) {
        var tr = document.createElement("tr");
        tr.tabIndex = 0; tr.setAttribute("role", "button");
        tr.setAttribute("aria-label", "Open order " + (o.order_number || ""));
        tr.className = "nsl-admin-order-row";
        [o.order_number, orderCustomer(o), o.items_summary, o.shipping_address, date(o.created_at), money(o.order_total,o.currency), o.order_status].forEach(function(v){ cell(tr,v); });
        tr.addEventListener("click", function(){ showOrder(o.id); });
        tr.addEventListener("keydown", function(e){ if(e.key === "Enter" || e.key === " "){ e.preventDefault(); showOrder(o.id); } });
        orderBody.appendChild(tr);
      });
    }
    fill("admin-reward-rows", snapshot.rewards.map(function (r) {
      return [customerEmail(r.customer_id), r.reward_type, money(r.reward_value,""), r.reward_status, date(r.issued_at), date(r.expires_at)];
    }), "No reward records yet.", 6);
    fill("admin-marketing-rows", snapshot.consents.slice().sort(function(a,b) {
      return new Date(b.recorded_at)-new Date(a.recorded_at);
    }).map(function (e) {
      return [customerEmail(e.customer_id), e.opted_in ? "Opted in" : "Opted out", date(e.recorded_at), e.consent_source, e.consent_text_version];
    }), "No marketing consent records yet. Customers are not subscribed by default.", 5);
  }
  async function loadAdmin(session) {
    login.classList.add("nsl-admin-hidden");
    dashboard.classList.remove("nsl-admin-hidden");
    $("admin-identity").textContent = session.user.email || "Authorized administrator";
    message("admin-message","Loading protected customer records…","info");
    try {
      var response=await fetch("/api/admin/data",{method:"GET",headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"});
      var data=await response.json().catch(function(){return {};});
      if(!response.ok){
        dashboard.classList.add("nsl-admin-hidden");
        login.classList.remove("nsl-admin-hidden");
        message("admin-login-message",response.status===403 ? "This account is signed in but does not have administrator permission yet." : (data.error || "Unable to verify administrator access."),"error");
        return;
      }
      snapshot=data;
      $("stat-customers").textContent=data.users.length;
      $("stat-orders").textContent=data.orders.length;
      $("stat-rewards").textContent=data.rewards.length;
      $("stat-optins").textContent=currentOptInCount();
      customerRows();
      renderGlobalRecords();
      message("admin-message","Protected records loaded. Order fulfillment can be managed from each order record.","success");
    } catch(e) {
      message("admin-message","Could not load customer records. Please refresh and try again.","error");
    }
  }

  function fulfillmentLabel(value) {
    return ({not_started:"Not started",processing:"Processing",shipped:"Shipped",completed:"Completed",on_hold:"On hold"})[value] || value || "Not started";
  }
  async function loadFulfillmentHistory(orderId) {
    var box = $("fulfillment-history");
    box.textContent = "Loading activity…";
    try {
      var sessionResult = await client.auth.getSession();
      var session = sessionResult.data && sessionResult.data.session;
      if (!session) throw new Error("Sign in again to view activity.");
      var response = await fetch("/api/admin/order-fulfillment?id=" + encodeURIComponent(orderId), {
        headers: { Authorization: "Bearer " + session.access_token }, cache: "no-store"
      });
      var data = await response.json().catch(function(){ return {}; });
      if (!response.ok) throw new Error(data.error || "History unavailable.");
      if (currentOrderId !== orderId) return;
      box.replaceChildren();
      if (!data.events || !data.events.length) { box.textContent = "No changes recorded."; return; }
      data.events.forEach(function(event) {
        var article = document.createElement("article");
        var heading = document.createElement("strong");
        heading.textContent = new Date(event.created_at).toLocaleString() + " · Fulfillment updated";
        article.appendChild(heading);
        var oldValues = event.old_values || {}, newValues = event.new_values || {};
        ["fulfillment_status","shipping_carrier","tracking_number","internal_notes"].forEach(function(key) {
          if ((oldValues[key] || "") === (newValues[key] || "")) return;
          var line = document.createElement("p");
          var label = ({fulfillment_status:"Status",shipping_carrier:"Carrier",tracking_number:"Tracking",internal_notes:"Internal note"})[key];
          var before = key === "fulfillment_status" ? fulfillmentLabel(oldValues[key]) : (oldValues[key] || "—");
          var after = key === "fulfillment_status" ? fulfillmentLabel(newValues[key]) : (newValues[key] || "—");
          line.textContent = label + ": " + before + " → " + after;
          article.appendChild(line);
        });
        box.appendChild(article);
      });
    } catch (error) {
      box.textContent = error.message || "History unavailable.";
    }
  }
  async function saveFulfillment() {
    if (!currentOrderId) return;
    var button = $("save-fulfillment");
    button.disabled = true;
    message("fulfillment-message","Saving fulfillment changes…","info");
    try {
      var sessionResult = await client.auth.getSession();
      var session = sessionResult.data && sessionResult.data.session;
      if (!session) throw new Error("Your session expired. Sign in again.");
      var response = await fetch("/api/admin/order-fulfillment", {
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: currentOrderId,
          fulfillment_status: $("fulfillment-status").value,
          shipping_carrier: $("fulfillment-carrier").value.trim(),
          tracking_number: $("fulfillment-tracking").value.trim(),
          internal_notes: $("fulfillment-notes").value
        })
      });
      var data = await response.json().catch(function(){ return {}; });
      if (!response.ok) throw new Error(data.error || "Fulfillment could not be saved.");
      var order = data.order;
      var existing = snapshot.orders.find(function(item){ return item.id === currentOrderId; });
      if (existing) Object.assign(existing, order);
      $("order-fulfillment-current").textContent = fulfillmentLabel(order.fulfillment_status);
      message("fulfillment-message","Fulfillment changes saved.","success");
      await loadFulfillmentHistory(currentOrderId);
      renderGlobalRecords();
    } catch (error) {
      message("fulfillment-message",error.message || "Fulfillment could not be saved.","error");
    } finally {
      button.disabled = false;
    }
  }

  $("admin-login-form").addEventListener("submit",async function(e){
    e.preventDefault();
    var button=this.querySelector("button"); button.disabled=true;
    message("admin-login-message","Verifying sign-in…","info");
    var result=await client.auth.signInWithPassword({email:$("admin-email").value.trim(),password:$("admin-password").value});
    button.disabled=false;
    if(result.error){message("admin-login-message","Sign-in failed. Check your email and password.","error");return;}
    await loadAdmin(result.data.session);
  });
  $("admin-signout").addEventListener("click",async function(){
    await client.auth.signOut(); snapshot=null; dashboard.classList.add("nsl-admin-hidden"); detail.classList.add("nsl-admin-hidden"); login.classList.remove("nsl-admin-hidden"); $("admin-password").value=""; message("admin-login-message","You have been signed out.","success");
  });

  var adminNavLinks = Array.prototype.slice.call(document.querySelectorAll(".nsl-admin-nav"));
  var overviewSections = [
    $("overview"),
    document.querySelector(".nsl-admin-section-heading"),
    document.querySelector(".nsl-admin-stats"),
    $("customers")
  ];
  var dataSections = ["admin-orders", "admin-rewards", "admin-marketing"].map(function (id) { return $(id); });

  function activateAdminSection(targetId) {
    var isDataSection = dataSections.some(function (section) { return section.id === targetId; });
    overviewSections.forEach(function (section) {
      if (section) section.classList.toggle("nsl-admin-hidden", isDataSection);
    });
    dataSections.forEach(function (section) {
      section.classList.toggle("nsl-admin-hidden", section.id !== targetId);
    });
    if (isDataSection) detail.classList.add("nsl-admin-hidden");
    adminNavLinks.forEach(function (link) {
      var active = link.getAttribute("href") === "#" + targetId;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  adminNavLinks.forEach(function (link) {
    link.addEventListener("click", function () {
      activateAdminSection(link.getAttribute("href").slice(1));
    });
  });
  window.addEventListener("hashchange", function () {
    var targetId = window.location.hash.slice(1);
    if (targetId) activateAdminSection(targetId);
  });
  activateAdminSection(window.location.hash.slice(1) || "overview");
  $("customer-search").addEventListener("input",function(){if(snapshot)customerRows();});
  $("close-detail").addEventListener("click",function(){detail.classList.add("nsl-admin-hidden");});
  $("close-order-detail").addEventListener("click",function(){currentOrderId=null;$("admin-order-detail").classList.add("nsl-admin-hidden");});
  $("save-fulfillment").addEventListener("click",saveFulfillment);
  $("fulfillment-status").addEventListener("change",function(){$("order-fulfillment-current").textContent=fulfillmentLabel(this.value);});
  client.auth.getSession().then(function(r){if(r.data.session)loadAdmin(r.data.session);});
  client.auth.onAuthStateChange(function(event,session){if(event==="SIGNED_OUT"){snapshot=null;dashboard.classList.add("nsl-admin-hidden");login.classList.remove("nsl-admin-hidden");}});
})();