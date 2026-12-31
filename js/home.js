// Home page: show the first page of live Bookings services (read from Wix).
import { createServicesStore } from "/js/wix/services-store.js";
import { serviceCardHTML } from "/js/cards.js";

var grid = document.getElementById("services");

function render(s) {
  if (s.error) {
    grid.innerHTML = '<div class="error-box">We couldn\'t load sessions just now. Please try again shortly, or visit the <a href="/services.html">sessions page</a>.</div>';
    return;
  }
  if (s.services === null) {
    grid.innerHTML = '<div class="loading">Loading sessions…</div>';
    return;
  }
  if (s.services.length === 0) {
    grid.innerHTML = '<div class="empty">Sessions are being set up — check back soon.</div>';
    return;
  }
  grid.innerHTML = s.services.slice(0, 3).map(serviceCardHTML).join("");
}

var shop = createServicesStore();
shop.subscribe(render);
render(shop.getState());
shop.start();
