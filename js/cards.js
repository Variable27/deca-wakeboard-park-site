// Shared helpers for rendering Bookings service cards from the services store.
export function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function typeLabel(type) {
  if (type === "APPOINTMENT") return "Session";
  if (type === "CLASS") return "Class";
  if (type === "COURSE") return "Course";
  return "Booking";
}

export function priceText(s) {
  if (!s.price) return "";
  return (s.priceFrom ? "From " : "") + s.price + (s.pricePer === "month" ? " / month" : "");
}

// A card is a link to the service's own page (DESIGN floor: a card that shows a thing links to it).
export function serviceCardHTML(s) {
  var href = "/service.html?slug=" + encodeURIComponent(s.slug || "");
  var meta = [];
  if (s.durationLabel) meta.push(esc(s.durationLabel));
  if (s.offeredDays) meta.push(esc(s.offeredDays));
  if (s.groupSize) meta.push("Up to " + esc(s.groupSize) + " people");
  var price = priceText(s);
  var priceRow = price
    ? '<div class="price"><span class="amt">' + esc(price) + "</span>"
        + (s.basePrice ? ' <span class="from"><s>' + esc(s.basePrice) + "</s></span>" : "")
        + "</div>"
        + (s.discountName ? '<p class="note">' + esc(s.discountName) + "</p>" : "")
    : '<div class="price"><span class="from">See details to book</span></div>';
  var img = s.imageUrl ? ' style="background-image:url(\'' + esc(s.imageUrl) + '\')"' : "";
  return (
    '<a class="svc-card" href="' + href + '">' +
      '<div class="media"' + img + '><span class="tag">' + esc(typeLabel(s.type)) + "</span></div>" +
      '<div class="body">' +
        "<h3>" + esc(s.name) + "</h3>" +
        (s.tagLine ? '<p class="tl">' + esc(s.tagLine) + "</p>" : "") +
        (meta.length ? '<div class="meta">' + meta.join(" · ") + "</div>" : "") +
        priceRow +
        '<span class="btn btn-ocean go">Book now</span>' +
      "</div>" +
    "</a>"
  );
}
