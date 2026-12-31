// Declarations of embedded-checkout.ts: what this file exports, their arguments and what they return.
// export type { CheckoutFlow } from "./embedded-checkout-core.js";
// declare const host: import("./embedded-checkout-core.js").EmbeddedCheckoutHost;
// export declare const warmCheckout: typeof host.warm;
// export declare const openCheckout: (checkoutId: string, flow?: import("./embedded-checkout-core.js").CheckoutFlow) => boolean;
// export declare const checkoutCartChanged: () => void;
// export declare const checkoutThankYouUrl: () => string;
// The embedded checkout over REST — the twin of app/wix/embedded-checkout/embedded-checkout.ts.
// Same exports; the rules from embedded-checkout-core (the SAME file the SDK transport uses).
// ./embedded-checkout-sdk.js is @wix/headless-embedded-checkout as one file, for a site with no
// bundler.
// POST /headless/v1/redirect-session  { ecomCheckoutPreload: {}, callbacks, preferences }
import { wixRequest } from "./client.js";
import { embeddedCheckoutHost } from "./embedded-checkout-core.js";
import { createEmbeddedCheckout } from "./embedded-checkout-sdk.js";
/** The site's thank-you page: an order returns here with `?orderId=`. */
// Derive the deployment base path from the current page's directory so this works
// whether the site is served at the domain root (Wix host) or under a subpath
// (e.g. GitHub Pages at /deca-wakeboard-park-site/). Edited from the generated default.
const BASE_PATH = typeof window === "undefined"
    ? "/"
    : window.location.pathname.replace(/[^/]*$/, "");
const THANK_YOU_PATH = BASE_PATH + "thank-you.html";
// A site without that page returns an order to its home (the deployment base).
let thankYouPath = BASE_PATH;
const thankYouPageChecked = typeof window === "undefined"
    ? Promise.resolve()
    : fetch(THANK_YOU_PATH, { method: "HEAD" })
        .then((response) => {
        if (response.ok)
            thankYouPath = THANK_YOU_PATH;
    })
        .catch(() => { });
const host = embeddedCheckoutHost({
    create: createEmbeddedCheckout,
    createRedirectSession: (request) => wixRequest("/headless/v1/redirect-session", { body: request }),
    thankYouPath: () => thankYouPath,
});
export const warmCheckout = (flow) => {
    void thankYouPageChecked.then(() => host.warm(flow));
};
export const openCheckout = host.open;
export const checkoutCartChanged = host.cartChanged;
export const checkoutThankYouUrl = host.thankYouUrl;
