// Service page: live service detail + the Wix Bookings booking surface (books through Checkout & Orders).
import { fetchServiceBySlug } from "/js/wix/services.js";
import { isNotFound } from "/js/wix/services-core.js";
import { createBookingFlowStore } from "/js/wix/booking-flow-store.js";
import { phoneCountryOptions, phoneCountryLabel } from "/js/wix/phone-core.js";
import { esc } from "/js/cards.js";

var heroEl = document.getElementById("svc-hero");
var sectionEl = document.getElementById("booking-section");
var mainEl = document.getElementById("booking-main");
var asideEl = document.getElementById("booking-aside");
var notFoundEl = document.getElementById("notfound");

function typeWord(t) { return t === "APPOINTMENT" ? "Session" : t === "CLASS" ? "Class" : t === "COURSE" ? "Course" : "Booking"; }
function priceLine(s) { return s.price ? (s.priceFrom ? "From " : "") + s.price + (s.pricePer === "month" ? " / month" : "") : ""; }

(async function () {
  var slug = new URLSearchParams(location.search).get("slug");
  var service;
  try {
    service = await fetchServiceBySlug(slug);
  } catch (e) {
    heroEl.closest(".svc-hero").hidden = true;
    if (isNotFound(e)) { notFoundEl.hidden = false; }
    else { notFoundEl.hidden = false; notFoundEl.querySelector("p").textContent = "We couldn't load this session right now. Please try again shortly."; }
    return;
  }

  document.title = service.name + " — Deca Wakeboard Park Iloilo";
  var md = document.querySelector('meta[name="description"]');
  if (md) md.setAttribute("content", (service.tagLine || service.name) + " — book online at Deca Wakeboard Park Iloilo.");

  renderHero(service);
  sectionEl.hidden = false;
  buildMainShell();

  var store = createBookingFlowStore(service);
  var formSig = "";

  // Event delegation on stable containers.
  mainEl.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var d = b.dataset;
    if (d.day) store.pickDay(d.day);
    else if (d.week === "next") store.nextWeek();
    else if (d.week === "prev") store.prevWeek();
    else if (d.jump) store.jumpTo(d.jump);
    else if (d.slot) { var sl = findSlot(store.getState(), d.slot); if (sl) store.setSelectedSlot(sl); }
    else if (d.staff !== undefined) store.setStaffId(d.staff || undefined);
    else if (d.gender !== undefined) store.setRequestedGender(d.gender || null);
    else if (d.choice) store.setPriceChoice(d.choice);
    else if (d.pay) store.setPaymentOption(d.pay);
    else if (d.deposit !== undefined) store.setPayDeposit(d.deposit === "1");
    else if (d.addon) store.toggleAddOn(d.addon);
    else if (d.part === "inc") store.setParticipants(store.getState().participants + 1);
    else if (d.part === "dec") store.setParticipants(store.getState().participants - 1);
    else if (d.plan !== undefined) store.setPlanChoice(d.plan || null);
  });
  mainEl.addEventListener("input", function (e) {
    var t = e.target, d = t.dataset;
    if (d.list) store.toggleListValue(d.list, t.value);
    else if (d.addr) store.setAddressPart(d.addr, d.part, t.value);
    else if (d.field && t.type === "checkbox") store.setValue(d.field, t.checked ? "true" : "");
    else if (d.field) store.setValue(d.field, t.value);
  });
  mainEl.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.phoneCountry) store.setPhoneCountry(t.dataset.phoneCountry, t.value);
  });
  mainEl.addEventListener("submit", function (e) {
    e.preventDefault();
    var s = store.getState();
    if (s.planCta === "logInToBuyPlan") { location.href = "/login.html?returnTo=" + encodeURIComponent(s.planLoginReturnTo); return; }
    store.book().catch(function () {});
  });
  asideEl.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "do-book") mainEl.querySelector("#m-form").requestSubmit();
    else if (b.id === "do-cart") store.addToCart().catch(function () {});
    else if (b.id === "do-checkout") store.checkoutCart().catch(function () {});
  });

  function render(s) {
    if (s.confirmed) { renderDone(s); return; }
    renderWhen(s);
    renderChoices(s);
    syncForm(s);
    renderAside(s);
  }
  store.subscribe(render);
  render(store.getState());
  store.start();

  // ---------- builders ----------
  function buildMainShell() {
    mainEl.innerHTML =
      '<div id="m-desc"></div>' +
      '<div id="m-when"></div>' +
      '<div id="m-choices"></div>' +
      '<form id="m-form" novalidate></form>' +
      '<p id="m-error" class="booking-error" role="alert"></p>';
    var desc = mainEl.querySelector("#m-desc");
    if (service.description) {
      desc.innerHTML = '<div class="step">About this ' + esc(typeWord(service.type).toLowerCase()) + '</div><div class="desc-html">' + service.description + "</div>";
    }
  }

  function renderWhen(s) {
    var el = mainEl.querySelector("#m-when");
    if (s.ctaState === "notBookableOnline") {
      el.innerHTML = '<div class="notice">Online booking isn\'t available for this one right now — message us on Facebook to arrange your ride.</div>';
      return;
    }
    if (s.ctaState === "bookingNotOpenYet") {
      el.innerHTML = '<div class="notice">Booking for this course opens soon. Check back to reserve your place.</div>';
      return;
    }
    if (service.type === "COURSE") { el.innerHTML = renderCourse(s); return; }

    var html = '<div class="step">1 · Pick a day &amp; time</div>';
    var days = s.days;
    if (days === null) { el.innerHTML = html + '<div class="loading">Loading available times…</div>'; return; }
    if (!days.length) {
      html += '<p class="muted">No times in this week.</p>';
      html += weekbar(s, true);
      html += nextAvailable(s);
      el.innerHTML = html;
      return;
    }
    html += weekbar(s, false);
    var active = days.find(function (d) { return d.dayKey === s.activeDayKey; }) || days[0];
    html += '<div class="slots">';
    (active.slots || []).forEach(function (sl) {
      var pressed = s.selectedSlot && s.selectedSlot.key === sl.key;
      var cap = "";
      if (sl.bookable && sl.remainingCapacity != null && sl.remainingCapacity <= 5) cap = '<span class="cap">' + sl.remainingCapacity + " left</span>";
      else if (!sl.bookable && sl.waitlistCapacity) cap = '<span class="cap">Waitlist</span>';
      html += '<button type="button" class="slot" data-slot="' + esc(sl.key) + '"' + (sl.bookable ? "" : " disabled") +
        ' aria-pressed="' + (pressed ? "true" : "false") + '">' + esc(sl.label) + cap + "</button>";
    });
    html += "</div>";
    if (!(active.slots || []).some(function (x) { return x.bookable; })) html += nextAvailable(s);
    el.innerHTML = html;
  }

  function weekbar(s, onlyArrows) {
    var days = s.days || [];
    var chips = onlyArrows ? "" : days.map(function (d) {
      var active = (d.dayKey === s.activeDayKey) || (!s.activeDayKey && d === days[0]);
      var parts = String(d.dayLabel || "").split(" ");
      var top = parts.length > 1 ? parts[0] : "";
      var bottom = parts.length > 1 ? parts.slice(1).join(" ") : d.dayLabel;
      return '<button type="button" class="day" data-day="' + esc(d.dayKey) + '" aria-pressed="' + (active ? "true" : "false") + '">' +
        (top ? "<small>" + esc(top) + "</small>" : "") + esc(bottom) + "</button>";
    }).join("");
    return '<div class="weekbar"><button type="button" class="arrow" data-week="prev" aria-label="Previous week">‹</button>' +
      '<div class="days">' + chips + "</div>" +
      '<button type="button" class="arrow" data-week="next" aria-label="Next week">›</button></div>';
  }

  function nextAvailable(s) {
    if (!s.nextAvailable || !s.nextAvailable.length) return "";
    var slot = s.nextAvailable[0];
    return '<div class="notice">Next available: <b>' + esc(slot.label) + '</b> · <button type="button" class="slot" data-jump="' + esc(slot.dayKey) + '">Jump to it</button></div>';
  }

  function renderCourse(s) {
    var html = '<div class="step">Course schedule</div>';
    if (s.courseEnded) html += '<div class="notice">This course has finished. Follow us on Facebook for the next intake.</div>';
    var c = s.course;
    if (c) {
      if (c.full) html += '<div class="notice">This course is fully booked.</div>';
      else if (c.spotsLeft != null) html += '<p class="muted"><b>' + c.spotsLeft + "</b> place" + (c.spotsLeft === 1 ? "" : "s") + " left.</p>";
    }
    var sessions = s.sessions;
    if (sessions && sessions.length) {
      html += '<div class="sessions-list">';
      sessions.forEach(function (ss) {
        html += '<div class="session-row"><b>' + esc(ss.dayLabel || ss.label) + "</b><span>" + esc(ss.label) + "</span></div>";
      });
      html += "</div>";
      if (s.hasMoreSessions) html += '<p class="muted" style="margin-top:10px">More sessions in this course.</p>';
    }
    return html;
  }

  function renderChoices(s) {
    var el = mainEl.querySelector("#m-choices");
    if (s.ctaState === "notBookableOnline" || s.ctaState === "bookingNotOpenYet") { el.innerHTML = ""; return; }
    var html = "";

    // Participants (group appointments / classes allowing more than one)
    if (s.maxParticipants > 1) {
      html += '<div class="step" style="margin-top:20px">Guests</div>';
      html += '<div class="choices"><button type="button" class="choice" data-part="dec" aria-label="Fewer">−</button>' +
        '<span class="choice" aria-hidden="true" style="min-width:48px;text-align:center">' + s.participants + "</span>" +
        '<button type="button" class="choice" data-part="inc" aria-label="More">+</button></div>';
    }

    // Price option (CUSTOM / DURATION / STAFF_MEMBER)
    if (s.priceOption && s.priceOption.choices && s.priceOption.choices.length) {
      var po = s.priceOption;
      html += '<div class="step" style="margin-top:20px">' + esc(po.name || (po.type === "STAFF_MEMBER" ? "Choose staff" : "Choose an option")) + "</div>";
      html += '<div class="choices">';
      po.choices.forEach(function (c) {
        var pressed = s.priceChoiceId === c.id;
        html += '<button type="button" class="choice" data-choice="' + esc(c.id) + '" aria-pressed="' + (pressed ? "true" : "false") + '">' +
          esc(c.label) + (c.price ? " · " + esc(c.price) : "") + "</button>";
      });
      html += "</div>";
    } else if (service.staff && service.staff.length > 1) {
      // Staff choice (only when the service lists more than one, and price isn't by staff)
      html += '<div class="step" style="margin-top:20px">Choose your coach</div><div class="choices">';
      html += '<button type="button" class="choice" data-staff="" aria-pressed="' + (!s.staffId ? "true" : "false") + '">Anyone</button>';
      service.staff.forEach(function (m) {
        html += '<button type="button" class="choice" data-staff="' + esc(m.id) + '" aria-pressed="' + (s.staffId === m.id ? "true" : "false") + '">' + esc(m.name) + "</button>";
      });
      (s.genderOptions || []).forEach(function (g) {
        var label = g === "ANY_FEMALE" ? "Any female staff" : g === "ANY_MALE" ? "Any male staff" : g;
        html += '<button type="button" class="choice" data-gender="' + esc(g) + '" aria-pressed="' + (s.requestedGender === g ? "true" : "false") + '">' + esc(label) + "</button>";
      });
      html += "</div>";
    }

    // Payment option toggle (online / in person)
    if (s.planChoice == null && service.paymentOptions && service.paymentOptions.length > 1) {
      html += '<div class="step" style="margin-top:20px">How you\'ll pay</div><div class="pay-opts">';
      ["ONLINE", "OFFLINE"].forEach(function (opt) {
        if (service.paymentOptions.indexOf(opt) === -1) return;
        html += '<button type="button" class="pay-opt" data-pay="' + opt + '" aria-pressed="' + (s.paymentOption === opt ? "true" : "false") + '">' +
          (opt === "ONLINE" ? "Pay online" : "Pay in person") + "</button>";
      });
      html += "</div>";
    }

    // Deposit choice
    if (service.deposit && service.deposit.fullUpfrontAllowed && s.paymentOption === "ONLINE") {
      html += '<div class="step" style="margin-top:20px">Payment</div><div class="pay-opts">' +
        '<button type="button" class="pay-opt" data-deposit="1" aria-pressed="' + (s.payDeposit ? "true" : "false") + '">Deposit ' + esc(service.deposit.amount) + "</button>" +
        '<button type="button" class="pay-opt" data-deposit="0" aria-pressed="' + (!s.payDeposit ? "true" : "false") + '">Pay in full</button></div>';
    }

    // Add-ons
    (s.addOnGroups || []).forEach(function (g) {
      html += '<div class="step" style="margin-top:20px">' + esc(g.prompt || g.name) + "</div><div class=\"choices\">";
      (g.addOns || []).forEach(function (a) {
        var on = s.addOns && s.addOns[a.id];
        html += '<button type="button" class="choice" data-addon="' + esc(a.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
          esc(a.name) + (a.price ? " · " + esc(a.price) : "") + "</button>";
      });
      html += "</div>";
    });

    // Plan rows
    if (s.planRows && s.planRows.length) {
      html += '<div class="step" style="margin-top:20px">Pay with a pass</div><div class="plan-rows">';
      s.planRows.forEach(function (r) {
        html += '<button type="button" class="plan-row" data-plan="' + esc(r.id) + '"' + (r.disabled ? " disabled" : "") +
          ' aria-pressed="' + (s.planChoice === r.id ? "true" : "false") + '"><b>' + esc(r.label) +
          (r.cost ? " · " + esc(r.cost) : "") + "</b><span>" + esc(r.disabled ? r.disabledReason : r.detail) + "</span></button>";
      });
      if (s.planChoice) html += '<button type="button" class="plan-row" data-plan="" aria-pressed="false"><b>Pay as you go</b><span>Don\'t use a pass</span></button>';
      html += "</div>";
    }

    el.innerHTML = html;
  }

  function syncForm(s) {
    var form = mainEl.querySelector("#m-form");
    if (s.ctaState === "notBookableOnline" || s.ctaState === "bookingNotOpenYet" || service.type === "COURSE" && s.courseEnded) { form.hidden = true; return; }
    form.hidden = false;
    var fields = s.formFields || [];
    var sig = fields.map(function (f) { return f.target + ":" + f.type + ":" + ((f.options || []).length); }).join("|");
    if (sig !== formSig) { buildForm(fields); formSig = sig; }
    // Update only errors + phone flag on each render (never overwrite inputs the visitor is typing).
    fields.forEach(function (f) {
      var errEl = form.querySelector('[data-err="' + cssq(f.target) + '"]');
      if (errEl) errEl.textContent = s.fieldErrors[f.target] || "";
      if (f.type === "PHONE") {
        var flag = form.querySelector('[data-flag="' + cssq(f.target) + '"]');
        if (flag) flag.textContent = phoneCountryLabel(s.phoneCountries[f.target]);
      }
    });
  }

  function buildForm(fields) {
    var form = mainEl.querySelector("#m-form");
    if (!fields.length) { form.innerHTML = '<div class="step" style="margin-top:20px">Your details</div><p class="muted">Loading booking form…</p>'; return; }
    var html = '<div class="step" style="margin-top:22px">Your details</div>';
    fields.forEach(function (f) {
      var req = f.required ? ' <span class="req">*</span>' : "";
      var id = "f_" + f.target.replace(/[^a-z0-9]/gi, "_");
      if (f.type === "PHONE") {
        html += '<div class="field phone"><label for="' + id + '">' + esc(f.label) + req + '</label>' +
          '<div class="phone-box"><span class="phone-country"><span class="phone-flag" data-flag="' + esc(f.target) + '" aria-hidden="true"></span>' +
          '<span aria-hidden="true">▾</span><select class="phone-select" aria-label="Country code" data-phone-country="' + esc(f.target) + '">' +
          phoneCountryOptions(f.allowedCountries).map(function (c) { return '<option value="' + esc(c.iso2) + '">' + esc(c.label) + "</option>"; }).join("") +
          '</select></span><input id="' + id + '" type="tel" autocomplete="tel-national" data-field="' + esc(f.target) + '"></div>' +
          '<p class="phone-error" data-err="' + esc(f.target) + '" role="alert"></p></div>';
      } else if (f.type === "BOOLEAN") {
        html += '<div class="field"><label class="check"><input type="checkbox" data-field="' + esc(f.target) + '"> <span>' + esc(f.label) + req + "</span></label>" +
          '<p class="phone-error" data-err="' + esc(f.target) + '"></p></div>';
      } else if (f.type === "ARRAY") {
        html += '<div class="field"><label>' + esc(f.label) + req + '</label><div class="checks">';
        (f.options || []).forEach(function (o) {
          html += '<label class="check"><input type="checkbox" data-list="' + esc(f.target) + '" value="' + esc(o.value) + '"> <span>' + esc(o.label) + "</span></label>";
        });
        html += '</div><p class="phone-error" data-err="' + esc(f.target) + '"></p></div>';
      } else if (f.type === "STRING" && f.control === "radio" && f.options) {
        html += '<div class="field"><label>' + esc(f.label) + req + '</label><div class="checks">';
        f.options.forEach(function (o) {
          html += '<label class="check"><input type="radio" name="' + id + '" data-field="' + esc(f.target) + '" value="' + esc(o.value) + '"> <span>' + esc(o.label) + "</span></label>";
        });
        html += '</div><p class="phone-error" data-err="' + esc(f.target) + '"></p></div>';
      } else if ((f.type === "STRING" && f.control === "dropdown" && f.options)) {
        html += '<div class="field"><label for="' + id + '">' + esc(f.label) + req + '</label><select id="' + id + '" data-field="' + esc(f.target) + '"><option value="">Select…</option>' +
          f.options.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("") +
          '</select><p class="phone-error" data-err="' + esc(f.target) + '"></p></div>';
      } else {
        var itype = f.type === "EMAIL" ? "email" : f.type === "NUMBER" ? "number" : f.type === "URL" ? "url" : f.type === "DATE" ? "date" : "text";
        html += '<div class="field"><label for="' + id + '">' + esc(f.label) + req + '</label>' +
          '<input id="' + id + '" type="' + itype + '" data-field="' + esc(f.target) + '"><p class="phone-error" data-err="' + esc(f.target) + '"></p></div>';
      }
    });
    form.innerHTML = html;
  }

  function renderAside(s) {
    var sum = s.summary || {};
    var lines = "";
    function line(label, val) { if (val) lines += '<div class="line"><span>' + esc(label) + "</span><b>" + esc(val) + "</b></div>"; }
    line("Session", sum.serviceName || service.name);
    line("When", sum.dateTime);
    line("Location", sum.location);
    if (service.staff && service.staff.length > 1) line("Coach", sum.staff);
    line("Duration", sum.duration || service.durationLabel);
    if (sum.participants && sum.participants > 1) line("Guests", String(sum.participants));
    (sum.addOns || []).forEach(function (a) { line(a.label, a.price); });
    if (sum.discountName) line("Offer", sum.discountName);

    var priceStr = sum.price || priceLine(service);
    var from = sum.priceFrom || service.priceFrom;
    var total = priceStr
      ? '<div class="total"><span>' + (sum.priceCovers === "booking" ? "Total" : "Price") + (from ? ' <span class="from">from</span>' : "") +
        '</span><span class="amt">' + esc(priceStr) + "</span></div>"
      : "";
    if (sum.cartTotals && sum.cartTotals.total) {
      total = '<div class="total"><span>Cart total</span><span class="amt">' + esc(sum.cartTotals.total) + "</span></div>";
    }

    var btnLabel = s.booking ? "Booking…"
      : s.planCta === "buyPlanAndBook" ? "Buy pass & book"
      : s.planCta === "buyPlan" ? "Buy pass"
      : s.planCta === "logInToBuyPlan" ? "Log in to buy pass"
      : s.ctaState === "requestToBook" ? "Request to book"
      : s.ctaState === "viewCourse" ? "Fully booked"
      : s.ctaState === "notBookableOnline" ? "Not bookable online"
      : "Book now";
    var bookDisabled = s.planCta === "logInToBuyPlan" ? false : (!s.canBook || s.booking);
    var closed = s.ctaState === "notBookableOnline";

    var actions = "";
    if (!closed) {
      if (s.addedToCart) {
        actions += '<div class="notice" style="margin-top:0">Added to your cart.</div>';
        actions += '<button type="button" class="btn btn-primary" id="do-checkout">Checkout now</button>';
        actions += '<a class="btn btn-ghost" href="/services.html">Keep browsing</a>';
      } else {
        actions += '<button type="button" class="btn btn-primary" id="do-book"' + (bookDisabled ? " disabled" : "") + ">" + esc(btnLabel) + "</button>";
        if (s.canAddToCart) actions += '<button type="button" class="btn btn-ghost" id="do-cart"' + (s.addingToCart ? " disabled" : "") + ">" + (s.addingToCart ? "Adding…" : "Add to cart") + "</button>";
      }
    } else {
      actions += '<a class="btn btn-primary" href="https://www.facebook.com/decawakeboardparkiloilo/" target="_blank" rel="noopener">Message us to book</a>';
    }

    var notice = "";
    if (s.cartNotice) notice += '<div class="notice">' + esc(s.cartNotice) + "</div>";
    if (!closed && s.paymentOption === "ONLINE" && !s.addedToCart) notice += '<div class="notice">You\'ll complete payment through Wix\'s secure checkout.</div>';
    if (service.policyText) notice += '<p class="policy">' + esc(service.policyText) + "</p>";

    var errMsg = s.cartConflict || s.error || "";

    asideEl.innerHTML =
      '<div class="panel">' +
        '<div class="step">Booking summary</div>' +
        lines + total +
        '<div class="actions">' + actions + "</div>" +
        '<p class="booking-error" role="alert">' + esc(errMsg) + "</p>" +
        notice +
      "</div>";
  }

  function renderDone(s) {
    mainEl.querySelector("#m-when") && (mainEl.innerHTML = "");
    sectionEl.querySelector(".booking-grid").style.gridTemplateColumns = "1fr";
    asideEl.innerHTML = "";
    mainEl.innerHTML =
      '<div class="done-box">' +
        '<svg class="ico" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2"/><path d="M8 12.5l2.5 2.5L16 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        "<h3>You're booked in!</h3>" +
        "<p>We've got your " + esc(typeWord(service.type).toLowerCase()) + " reserved. See you on the water at Deca Wakeboard Park Iloilo.</p>" +
        '<p style="margin-top:16px"><a class="btn btn-ocean" href="/services.html">Book another</a></p>' +
      "</div>";
  }

  function findSlot(s, key) {
    var days = s.days || [];
    for (var i = 0; i < days.length; i++) {
      var sl = (days[i].slots || []).find(function (x) { return x.key === key; });
      if (sl) return sl;
    }
    if (s.nextAvailable) { var n = s.nextAvailable.find(function (x) { return x.key === key; }); if (n) return n; }
    return null;
  }
  function cssq(v) { return String(v).replace(/"/g, '\\"'); }

  function renderHero(service) {
    var facts = [];
    facts.push('<span class="chip"><svg class="ico" viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' + esc(typeWord(service.type)) + "</span>");
    if (service.durationLabel) facts.push('<span class="chip"><svg class="ico" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' + esc(service.durationLabel) + "</span>");
    if (service.groupSize) facts.push('<span class="chip">Up to ' + esc(service.groupSize) + " people</span>");
    var loc = (service.locations || []).find(function (l) { return l.name; });
    if (loc && loc.type === "BUSINESS") facts.push('<span class="chip">' + esc(loc.name) + "</span>");
    var price = priceLine(service);
    heroEl.innerHTML =
      '<div>' +
        '<a class="backlink" href="/services.html"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>All sessions</a>' +
        '<h1>' + esc(service.name) + "</h1>" +
        (service.tagLine ? '<p class="tl">' + esc(service.tagLine) + "</p>" : "") +
        '<div class="facts">' + facts.join("") + "</div>" +
        (price ? '<div class="svc-price">' + (service.priceFrom ? '<span class="from">from </span>' : "") + esc(price) + "</div>" : "") +
      "</div>" +
      '<div class="media"' + (service.imageUrl ? ' style="background-image:url(\'' + esc(service.imageUrl) + '\')"' : "") + ' role="img" aria-label="' + esc(service.name) + '"></div>';
  }
})();
