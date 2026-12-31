// Declarations of services-store.ts: what this file exports, their arguments and what they return.
// import { OTHER_LOCATIONS_ID } from "./services.js";
// import type { BookingCategory, LocationOption, ServiceSummary, Slot } from "./bookings-types.js";
// export { OTHER_LOCATIONS_ID };
// export interface ServicesStoreOptions {
//     initialServices?: ServiceSummary[];
//     initialHasMore?: boolean;
//     initialCategories?: BookingCategory[];
//     initialLocations?: {
//         locations: LocationOption[];
//         hasOtherLocations: boolean;
//     };
//     initialCategoryId?: string | null;
//     initialLocationId?: string | null;
//     pageSize?: number;
//     syncUrl?: boolean;
//     nextAvailable?: boolean;
//     nextAvailableConcurrency?: number;
// }
// export interface ServicesState {
//     services: ServiceSummary[] | null;
//     categories: BookingCategory[];
//     locations: LocationOption[];
//     hasOtherLocations: boolean;
//     activeCategoryId: string | null;
//     activeLocationId: string | null;
//     nextAvailable: Record<string, Slot | null>;
//     hasMore: boolean;
//     loadingMore: boolean;
//     error: string | null;
// }
// export interface ServicesStore {
//     getState(): ServicesState;
//     subscribe(listener: (state: ServicesState) => void): () => void;
//     start(): void;
//     stop(): void;
//     setActiveCategoryId(id: string | null): void;
//     setActiveLocationId(id: string | null): void;
//     loadMore(): Promise<void>;
// }
// export declare function createServicesStore({ initialServices, initialHasMore, initialCategories, initialLocations, initialCategoryId, initialLocationId, pageSize, syncUrl, nextAvailable: withNextAvailable, nextAvailableConcurrency, }?: ServicesStoreOptions): ServicesStore;
// The services listing as a framework-free store — the logic behind useServices, usable from React
// (useServices wraps it with useSyncExternalStore), from a static page or Vue/Svelte (subscribe and
// render), or as the specification for a port. State, actions, subscribe/getState, emit after every
// change. Category and location filters are applied by Wix (a fresh first page per selection, as its
// own service list does), pages are 20 long with `hasMore`/`loadMore()`, and the selection lives in
// the URL (`?category=`, `?location=`) so a filtered list is a link. After every page ONE batched
// calendar call fills `offeredDays` on the classes and courses of that page. Opt in with
// `nextAvailable: true` and each card that can show one gets its next bookable time (one call per
// service, a few at a time) — at the filtered location while a business location is picked, so the
// card's link opens on a time the service page can pick there.
// SSR-friendly: seed with `initialServices` (+ `initialHasMore`, `initialCategories`, `initialLocations`)
// and nothing is fetched for the first paint; without them `start()` loads everything.
// One store per mounted listing: createServicesStore(), not a singleton.
import { fetchBookingsSettings, fetchNextAvailableSlots, fetchOfferedDays, resolveDisplayTimeZone } from "./booking.js";
import { runBounded, showsNextAvailabilityOnCard } from "./booking-core.js";
import { OTHER_LOCATIONS_ID, SERVICES_PAGE_SIZE, fetchBookingCategories, fetchLocations, fetchServices } from "./services.js";
export { OTHER_LOCATIONS_ID };
const CATEGORY_PARAM = "category";
const LOCATION_PARAM = "location";
const readParam = (name) => {
    if (typeof window === "undefined")
        return null;
    try {
        return new URL(window.location.href).searchParams.get(name) || null;
    }
    catch {
        return null;
    }
};
const writeParams = (values) => {
    if (typeof window === "undefined" || typeof history === "undefined")
        return;
    try {
        const url = new URL(window.location.href);
        for (const [k, v] of Object.entries(values))
            v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
        history.replaceState(history.state, "", url.toString());
    }
    catch {
        /* an unusual URL — the selection still applies, it just isn't shareable */
    }
};
export function createServicesStore({ initialServices, initialHasMore = false, initialCategories, initialLocations, initialCategoryId = null, initialLocationId = null, pageSize = SERVICES_PAGE_SIZE, syncUrl = true, nextAvailable: withNextAvailable = false, nextAvailableConcurrency = 4, } = {}) {
    let services = initialServices ?? null;
    let categories = initialCategories ?? [];
    let locations = initialLocations?.locations ?? [];
    let hasOtherLocations = initialLocations?.hasOtherLocations ?? false;
    let activeCategoryId = initialCategoryId;
    let activeLocationId = initialLocationId;
    let hasMore = initialHasMore;
    let loadingMore = false;
    let error = null;
    let nextAvailable = {};
    let nextRequested = new Set(); // asked for (answered or in flight) — each service once
    let nextRun = 0; // a stop or a new location drops the answers of calls made before it
    let displayZone = null;
    let started = false;
    let generation = 0;
    const listeners = new Set();
    let snapshot = null;
    const emit = () => {
        snapshot = null;
        for (const fn of listeners)
            fn();
    };
    function getState() {
        if (snapshot)
            return snapshot;
        snapshot = { services, categories, locations, hasOtherLocations, activeCategoryId, activeLocationId, nextAvailable, hasMore, loadingMore, error };
        return snapshot;
    }
    // One batched MASTER-events call per page: the weekdays every class/course on it meets (appointments have none).
    function fillOfferedDays(items, id) {
        const scheduleIds = [...new Set(items.filter((s) => s.type !== "APPOINTMENT").map((s) => s.scheduleId).filter((x) => !!x))];
        if (!scheduleIds.length)
            return;
        fetchOfferedDays(scheduleIds).then((days) => {
            if (!started || generation !== id || !services)
                return;
            services = services.map((s) => (s.scheduleId && days[s.scheduleId] ? { ...s, offeredDays: days[s.scheduleId] } : s));
            emit();
        });
    }
    // The business location the next times are asked at: the active filter, unless it is none or "other locations".
    const nextLocationId = () => (activeLocationId && activeLocationId !== OTHER_LOCATIONS_ID ? activeLocationId : undefined);
    // A new location filter: the times asked at the old one no longer hold (a card's link keeps the
    // filter's location, so a time elsewhere wouldn't be picked there). Late answers are dropped.
    function resetNextAvailable() {
        nextAvailable = {};
        nextRequested = new Set();
        nextRun++;
    }
    // Opt-in: each eligible card's next bookable time, in the zone the site shows times in, at the
    // filtered location, a few calls at a time. Answers are kept by service id for the current location,
    // so a category change or "load more" never asks for a service twice.
    function fillNextAvailable(items) {
        if (!withNextAvailable || !started)
            return;
        const todo = items.filter((s) => showsNextAvailabilityOnCard(s) && !nextRequested.has(s.id));
        if (!todo.length)
            return;
        for (const s of todo)
            nextRequested.add(s.id);
        const run = nextRun;
        const locationId = nextLocationId();
        displayZone ??= fetchBookingsSettings().then(resolveDisplayTimeZone);
        void displayZone.then((timeZone) => runBounded(todo, nextAvailableConcurrency, async (s) => {
            let slot = null;
            try {
                slot = (await fetchNextAvailableSlots(s, { limit: 1, timeZone, locationId })).slots[0] ?? null;
            }
            catch {
                slot = null; // informational: no line on the card
            }
            if (!started || run !== nextRun)
                return;
            nextAvailable = { ...nextAvailable, [s.id]: slot };
            emit();
        }, undefined));
    }
    // The selection changed: a fresh first page from Wix (the filter is applied there, never to a page in hand).
    function loadFirstPage() {
        if (!started)
            return;
        const id = ++generation;
        services = null;
        hasMore = false;
        loadingMore = false; // an in-flight loadMore belongs to the old selection
        error = null;
        emit();
        fetchServices({ limit: pageSize, offset: 0, categoryId: activeCategoryId, locationId: activeLocationId })
            .then((page) => {
            if (!started || generation !== id)
                return; // superseded — drop it
            services = page.items;
            hasMore = page.hasMore;
            emit();
            fillOfferedDays(page.items, id);
            fillNextAvailable(page.items);
        })
            .catch((e) => {
            if (!started || generation !== id)
                return;
            services = [];
            error = e instanceof Error ? e.message : String(e);
            emit();
        });
    }
    return {
        getState,
        subscribe(fn) {
            const listener = () => { try {
                fn(getState());
            }
            catch (e) {
                console.error("services-store listener failed", e);
            } };
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        start() {
            if (started)
                return;
            started = true;
            // The URL is the source of truth for the selection; a seeded page fetched with a different one is stale.
            const urlCategory = syncUrl ? readParam(CATEGORY_PARAM) : null;
            const urlLocation = syncUrl ? readParam(LOCATION_PARAM) : null;
            const selectionChanged = syncUrl && ((urlCategory ?? null) !== activeCategoryId || (urlLocation ?? null) !== activeLocationId);
            if (selectionChanged) {
                if ((urlLocation ?? null) !== activeLocationId)
                    resetNextAvailable();
                activeCategoryId = urlCategory;
                activeLocationId = urlLocation;
            }
            if (!initialServices || selectionChanged)
                loadFirstPage();
            else {
                fillOfferedDays(initialServices, generation);
                fillNextAvailable(initialServices);
            }
            if (!initialCategories)
                fetchBookingCategories().then((c) => { if (started) {
                    categories = c;
                    emit();
                } });
            if (!initialLocations)
                fetchLocations().then((l) => { if (started) {
                    locations = l.locations;
                    hasOtherLocations = l.hasOtherLocations;
                    emit();
                } });
        },
        stop() {
            started = false;
            generation++;
            nextRun++;
            // What was in flight is dropped, so it is asked again after a restart.
            nextRequested = new Set(Object.keys(nextAvailable));
        },
        setActiveCategoryId(id) {
            if (id === activeCategoryId)
                return;
            activeCategoryId = id;
            if (syncUrl)
                writeParams({ [CATEGORY_PARAM]: id });
            loadFirstPage();
        },
        setActiveLocationId(id) {
            if (id === activeLocationId)
                return;
            activeLocationId = id;
            resetNextAvailable();
            if (syncUrl)
                writeParams({ [LOCATION_PARAM]: id });
            loadFirstPage();
        },
        async loadMore() {
            if (!started || loadingMore || !hasMore || !services)
                return;
            const id = generation;
            loadingMore = true;
            emit();
            try {
                const page = await fetchServices({ limit: pageSize, offset: services.length, categoryId: activeCategoryId, locationId: activeLocationId });
                if (!started || generation !== id)
                    return;
                services = [...services, ...page.items];
                hasMore = page.hasMore;
                fillOfferedDays(page.items, id);
                fillNextAvailable(page.items);
            }
            catch (e) {
                if (!started || generation !== id)
                    return;
                error = e instanceof Error ? e.message : String(e);
            }
            finally {
                if (generation === id)
                    loadingMore = false;
                emit();
            }
        },
    };
}
