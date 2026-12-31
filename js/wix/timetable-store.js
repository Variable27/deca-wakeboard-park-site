// Declarations of timetable-store.ts: what this file exports, their arguments and what they return.
// import { type TimetableView } from "./timetable-core.js";
// import type { LocationOption, TimetableDay } from "./bookings-types.js";
// export type { TimetableView };
// export interface TimetableStoreOptions {
//     view?: TimetableView;
//     serviceHref?: (slug: string) => string;
//     initialLocations?: LocationOption[];
// }
// export interface TimetableState {
//     days: TimetableDay[] | null;
//     windowStart: Date;
//     view: TimetableView;
//     locations: LocationOption[];
//     locationId: string | null;
//     staff: {
//         id: string;
//         name: string;
//     }[];
//     staffId: string | null;
//     timeZone: string | null;
//     timeZoneLabel: string;
//     error: string | null;
// }
// export interface TimetableStore {
//     getState(): TimetableState;
//     subscribe(listener: (state: TimetableState) => void): () => void;
//     start(): void;
//     stop(): void;
//     next(): void;
//     prev(): void;
//     jumpTo(dayKey: string): void;
//     setView(view: TimetableView): void;
//     setLocationId(id: string | null): void;
//     setStaffId(id: string | null): void;
// }
// export declare function createTimetableStore({ view: initialView, serviceHref, initialLocations }?: TimetableStoreOptions): TimetableStore;
// The class timetable as a framework-free store — every service's class sessions for a day or a week,
// the logic behind useTimetable, usable from React (useTimetable wraps it), from a static page, from
// Vue/Svelte, or as the specification for a port. State, actions, subscribe/getState, emit after every
// change. The window pages by its own length (a day or a week, never before today); the location and
// staff filters are applied by Wix (a fresh window per selection); times are in the zone the site
// shows (its bookings settings). Each session links to its service page with the session picked
// (`?date=&time=`, plus `&location=`), where the booking flow opens on it. A late response from a
// superseded window is dropped. One store per mounted timetable: createTimetableStore(), not a singleton.
import { fetchBookingsSettings, resolveDisplayTimeZone } from "./booking.js";
import { timeZoneLabel } from "./booking-core.js";
import { fetchLocations } from "./services.js";
import { fetchTimetable } from "./timetable.js";
import { TIMETABLE_VIEW_DAYS, staffOptionsOf, timetableDays, toTimetableSessions } from "./timetable-core.js";
const startOfToday = () => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
export function createTimetableStore({ view: initialView = "week", serviceHref = (slug) => `/services/${slug}`, initialLocations } = {}) {
    let view = initialView in TIMETABLE_VIEW_DAYS ? initialView : "week";
    let windowStart = startOfToday();
    let days = null;
    let locations = initialLocations ?? [];
    let locationId = null;
    let staff = [];
    let staffId = null;
    let requestZone;
    let timeZone = null;
    let error = null;
    let started = false;
    let zoneKnown = false;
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
        snapshot = { days, windowStart, view, locations, locationId, staff, staffId, timeZone, timeZoneLabel: timeZoneLabel(timeZone, windowStart), error };
        return snapshot;
    }
    // The window or a filter changed: a fresh window from Wix; a late answer for the old one is dropped.
    function load() {
        if (!started || !zoneKnown)
            return;
        const id = ++generation;
        const length = TIMETABLE_VIEW_DAYS[view];
        const from = windowStart;
        days = null;
        error = null;
        emit();
        fetchTimetable({ from, days: length, timeZone: requestZone, staffId, locationId })
            .then((page) => {
            if (!started || generation !== id)
                return;
            const sessions = toTimetableSessions(page.slots, page.services, serviceHref);
            days = timetableDays(from, length, sessions);
            timeZone = page.timeZone ?? requestZone ?? null;
            // The staff filter's options grow from what Wix returns while no one is picked.
            if (!staffId)
                staff = staffOptionsOf(sessions, staff);
            emit();
        })
            .catch((e) => {
            if (!started || generation !== id)
                return;
            days = [];
            error = e instanceof Error ? e.message : String(e);
            emit();
        });
    }
    const moveTo = (day) => {
        const today = startOfToday();
        windowStart = day < today ? today : day;
        load();
    };
    const shift = (by) => new Date(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate() + by);
    return {
        getState,
        subscribe(fn) {
            const listener = () => { try {
                fn(getState());
            }
            catch (e) {
                console.error("timetable-store listener failed", e);
            } };
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        start() {
            if (started)
                return;
            started = true;
            // The zone policy first: the sessions are listed in the zone the owner chose.
            fetchBookingsSettings().then((s) => {
                if (!started)
                    return;
                requestZone = resolveDisplayTimeZone(s);
                zoneKnown = true;
                load();
            });
            if (!initialLocations)
                fetchLocations().then((l) => { if (started) {
                    locations = l.locations;
                    emit();
                } });
        },
        stop() {
            started = false;
            zoneKnown = false;
            generation++;
        },
        next() {
            moveTo(shift(TIMETABLE_VIEW_DAYS[view]));
        },
        prev() {
            moveTo(shift(-TIMETABLE_VIEW_DAYS[view]));
        },
        jumpTo(dayKey) {
            const day = new Date(`${dayKey}T12:00:00`);
            if (Number.isNaN(day.getTime()))
                return;
            moveTo(new Date(day.getFullYear(), day.getMonth(), day.getDate()));
        },
        setView(next) {
            if (next === view || !(next in TIMETABLE_VIEW_DAYS))
                return;
            view = next;
            load();
        },
        setLocationId(id) {
            const next = id || null;
            if (next === locationId)
                return;
            locationId = next;
            load();
        },
        setStaffId(id) {
            const next = id || null;
            if (next === staffId)
                return;
            staffId = next;
            load();
        },
    };
}
