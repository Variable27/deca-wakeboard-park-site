// Declarations of timetable.ts: what this file exports, their arguments and what they return.
// import { type TimetableWindow } from "./timetable-core.js";
// import type { ServiceSummary, Slot } from "./bookings-types.js";
// export interface TimetablePage {
//     slots: Slot[];
//     services: ServiceSummary[];
//     timeZone: string | null;
// }
// export declare function fetchTimetable(window?: TimetableWindow): Promise<TimetablePage>;
// The timetable read over REST — the twin of app/wix/bookings/timetable.ts. Same export, same DTOs; the
// body comes from timetable-core (the SAME file the SDK transport uses, deployed flat next to this
// one), so this file is only the transport. Safe from a browser with a visitor token.
// docs: https://dev.wix.com/docs/api-reference/business-solutions/bookings/time-slots/time-slots-v2/list-event-time-slots.md
// docs: https://dev.wix.com/docs/api-reference/business-solutions/bookings/services/services-v2/query-services.md
import { wixRequest } from "./client.js";
import { nextSlotsCursor, toSlot } from "./booking-core.js";
import { fetchServicesByIds } from "./services.js";
import { timetableRequest } from "./timetable-core.js";
/**
 * The class sessions of every service in the window, following the cursor, and the services they
 * belong to.
 *   POST /service-availability/v2/time-slots/event  { fromLocalDate, toLocalDate, timeZone?, includeNonBookable: true, cursorPaging, eventFilter? }  (no serviceIds: every service)
 *   POST /bookings/v2/services/query                { query: { filter: { appId, hidden: false, id: { $in } } } }
 */
export async function fetchTimetable(window = {}) {
    const raws = [];
    let timeZone = null;
    let cursor;
    do {
        const res = await wixRequest("/service-availability/v2/time-slots/event", { body: timetableRequest({ ...window, cursor }) });
        raws.push(...(res?.timeSlots ?? []));
        timeZone ??= res?.timeZone ?? null;
        cursor = nextSlotsCursor(res) ?? undefined;
    } while (cursor);
    const slots = raws.map(toSlot);
    const services = await fetchServicesByIds(slots.map((s) => s.serviceId ?? ""));
    return { slots, services, timeZone };
}
