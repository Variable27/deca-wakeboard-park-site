// Sessions listing: live from the Bookings services store, with filters + load more + JSON-LD.
import { createServicesStore, OTHER_LOCATIONS_ID } from "/js/wix/services-store.js";
import { servicesJsonLd, jsonLdText } from "/js/wix/services-core.js";
import { serviceCardHTML, esc } from "/js/cards.js";

var grid = document.getElementById("services");
var filtersEl = document.getElementById("filters");
var moreEl = document.getElementById("more");
var ldEl = null;

var shop = createServicesStore();

filtersEl.addEventListener("click", function (e) {
  var b = e.target.closest("button[data-cat],button[data-loc]");
  if (!b) return;
  if (b.dataset.cat !== undefined) shop.setActiveCategoryId(b.dataset.cat || null);
  if (b.dataset.loc !== undefined) shop.setActiveLocationId(b.dataset.loc || null);
});
moreEl.addEventListener("click", function () { shop.loadMore(); });

function chip(label, active, attr, val) {
  return '<button class="chipbtn" ' + attr + '="' + esc(val) + '" aria-pressed="' + (active ? "true" : "false") + '">' + esc(label) + "</button>";
}

function renderFilters(s) {
  var html = "";
  if (s.categories && s.categories.length > 1) {
    html += chip("All sessions", !s.activeCategoryId, "data-cat", "");
    s.categories.forEach(function (c) {
      html += chip(c.name, s.activeCategoryId === c.id, "data-cat", c.id);
    });
  }
  if (s.locations && s.locations.length > 1) {
    html += chip("All locations", !s.activeLocationId, "data-loc", "");
    s.locations.forEach(function (l) {
      html += chip(l.name, s.activeLocationId === l.id, "data-loc", l.id);
    });
    if (s.hasOtherLocations) html += chip("Other locations", s.activeLocationId === OTHER_LOCATIONS_ID, "data-loc", OTHER_LOCATIONS_ID);
  }
  filtersEl.innerHTML = html;
  filtersEl.hidden = html === "";
}

function render(s) {
  renderFilters(s);
  moreEl.hidden = !s.hasMore;
  moreEl.textContent = s.loadingMore ? "Loading…" : "Show more";

  if (s.error) {
    grid.innerHTML = '<div class="error-box">We couldn\'t load sessions just now. Please refresh the page or try again shortly.</div>';
    return;
  }
  if (s.services === null) {
    grid.innerHTML = '<div class="loading">Loading sessions…</div>';
    return;
  }
  if (s.services.length === 0) {
    grid.innerHTML = '<div class="empty">No sessions match that filter yet.</div>';
    return;
  }
  grid.innerHTML = s.services.map(serviceCardHTML).join("");

  // JSON-LD ItemList for search engines, refreshed when the page changes.
  try {
    var data = jsonLdText(servicesJsonLd(s.services, function (slug) {
      return location.origin + "/service.html?slug=" + encodeURIComponent(slug);
    }));
    if (!ldEl) { ldEl = document.createElement("script"); ldEl.type = "application/ld+json"; document.head.appendChild(ldEl); }
    ldEl.textContent = data;
  } catch (e) { /* non-critical */ }
}

shop.subscribe(render);
render(shop.getState());
shop.start();
