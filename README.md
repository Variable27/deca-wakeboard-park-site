# Deca Wakeboard Park Iloilo — Website

Front-end source for the **Deca Wakeboard Park Iloilo** website — a cable wakeboarding park in Pavia, Iloilo, Philippines.

Live site: https://deca-wakeboard-park-jpbantillo27-130c.wix-site-host.com

## What this is

Hand-written static pages (HTML/CSS/JS) built on **Wix Headless** Bookings modules. The marketing
content is static; the service listings, booking flow and checkout read live data from the Wix
backend through the modules in `js/wix/`.

## Pages

- `index.html` — home (marketing + featured ride passes)
- `services.html` — all ride passes (live listing)
- `service.html?slug=…` — single pass + booking surface → Wix Checkout
- `thank-you.html` — post-booking confirmation

## Structure

- `css/` — site styles
- `js/` — page scripts (`cards.js`, `home.js`, `services.js`, `service.js`) + `js/wix/` headless modules
- `_wix/` — Wix headless config (page manifest)

## Backend dependency

The dynamic parts (services, booking, checkout) depend on the Wix site this was built for
(Bookings app + a Wix headless OAuth client). To host these files on another domain, that domain
must be added to the Wix app's allowed origins. To move ownership entirely, transfer the Wix site
in the Wix dashboard.

## Ride passes

- 2-Hour Ride Pass — ₱300
- 4-Hour Ride Pass — ₱500
- Whole-Day Pass — ₱800

All include helmet, basic board, vest and basic training.

Open Tuesday–Sunday, 9:00 AM – 5:00 PM (closed Mondays).
