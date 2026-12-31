// Declarations of booking-errors-core.ts: what this file exports, their arguments and what they return.
// export interface BookingFailure {
//     code: string;
//     message: string;
//     violation?: string;
//     formViolations?: Record<string, any>[];
//     fieldViolations?: Record<string, any>[];
// }
// export interface BookingFailureContext {
//     maxParticipantsPerBooking?: number | null;
// }
// export declare const UNKNOWN_BOOKING_ERROR = "UNKNOWN";
// export declare const DEFAULT_BOOKING_ERROR_MESSAGE = "There's a problem booking this right now. Please refresh and try again, or check back later.";
// export declare function bookingErrorMessage(code: string, { violation, maxParticipantsPerBooking }?: BookingFailureContext & {
//     violation?: string;
// }): string;
// export declare function toBookingFailure(error: unknown, context?: BookingFailureContext): BookingFailure;
// export declare function phoneViolationTargets(failure: BookingFailure | null | undefined, phoneTargets: readonly string[]): string[];
// export declare class BookingFailedError extends Error {
//     readonly code: string;
//     readonly failure: BookingFailure;
//     constructor(failure: BookingFailure, cause?: unknown);
// }
// export declare function bookingFailedError(error: unknown, service: {
//     maxParticipantsPerBooking?: number | null;
// }): BookingFailedError;
// What the visitor reads when Book fails. Any error thrown by createBooking, the cart, place order or
// the checkout redirect → { code, message }, on BOTH transports: the SDK's error (details.applicationError,
// or response.data.details), the REST layer's WixApiError (details), a raw response body, and
// data.details. The texts are Wix Bookings' own (the app.server-errors.* messages). No imports.
export const UNKNOWN_BOOKING_ERROR = "UNKNOWN";
export const DEFAULT_BOOKING_ERROR_MESSAGE = "There's a problem booking this right now. Please refresh and try again, or check back later.";
const NOT_ENOUGH_SPOTS = "There aren't enough spots left to book this session. Try choosing another session.";
const NOT_AVAILABLE_ONLINE = "Sorry, this service is not yet available for online bookings. Please contact us for more information.";
const MESSAGES = {
    SESSION_CAPACITY_EXCEEDED: NOT_ENOUGH_SPOTS,
    SCHEDULE_CAPACITY_EXCEEDED: NOT_ENOUGH_SPOTS,
    SLOT_NOT_AVAILABLE: "The slot you chose is no longer available. Please go back and choose another session.",
    BOOKING_POLICY_VIOLATION: "Booking wasn't created due to the booking policy for this service. Try choosing another time or service.",
    INVALID_CHOICES: "The selected option isn't available for this service. Choose another option.",
    NON_SUFFICIENT_FUNDS: "Your plan doesn't have enough credits to make this booking. Please buy another plan or choose a different payment option.",
    PREMIUM_REQUIRED: NOT_AVAILABLE_ONLINE,
    SITE_NOT_ACCEPTING_PAYMENTS: NOT_AVAILABLE_ONLINE,
    // A waiver or intake form the service requires before booking has no valid submission for this client.
    NO_VALID_INTAKE_FORM_SUBMISSION: "This service needs a signed waiver before booking. Contact us to complete it, then book again.",
    // Add to cart: the visitor's cart already holds bookings at another business location (one cart, one location).
    CART_IS_ALREADY_ASSOCIATED_WITH_DIFFERENT_LOCATION: "This service is in a different location from other services in your cart. You can book it separately while your existing cart is saved, or proceed to your cart without this service.",
};
const asWrapped = (e) => (e && typeof e === "object" ? e : undefined);
// The SDK's message is the response as JSON text; read it when nothing else carries the details.
function parsedMessage(e) {
    const m = asWrapped(e)?.message;
    if (typeof m !== "string" || !m.trimStart().startsWith("{"))
        return undefined;
    try {
        return asWrapped(JSON.parse(m));
    }
    catch {
        return undefined;
    }
}
function detailsOf(e) {
    const read = (c) => {
        const w = asWrapped(c);
        if (!w)
            return undefined;
        if (w.applicationError)
            return { applicationError: w.applicationError };
        if (w.details?.applicationError || w.details?.validationError)
            return w.details;
        return w.data?.details?.applicationError || w.data?.details?.validationError ? w.data.details : undefined;
    };
    const w = asWrapped(e);
    return read(w?.response) ?? read(e) ?? read(parsedMessage(e));
}
const records = (v) => Array.isArray(v) && v.length ? v.filter((x) => !!x && typeof x === "object") : undefined;
/** The visitor's sentence for a code. A code without one gets the default. */
export function bookingErrorMessage(code, { violation, maxParticipantsPerBooking } = {}) {
    if (code === "VIOLATIONS_WITH_ERROR_SEVERITY" && violation)
        return violation;
    if (code === "EXCEEDED_ALLOWED_MAX_NUMBER_OF_PARTICIPANTS" && maxParticipantsPerBooking) {
        const n = maxParticipantsPerBooking === 1 ? "1 participant" : `${maxParticipantsPerBooking} participants`;
        return `You can only book up to ${n} at a time. Please refresh and try again.`;
    }
    return Object.prototype.hasOwnProperty.call(MESSAGES, code) ? MESSAGES[code] : DEFAULT_BOOKING_ERROR_MESSAGE;
}
/** Any thrown booking/checkout/order error → its code and the visitor's message. Never the raw error. */
export function toBookingFailure(error, context = {}) {
    if (error instanceof BookingFailedError)
        return error.failure;
    const details = detailsOf(error);
    const app = details?.applicationError;
    const code = typeof app?.code === "string" && app.code ? app.code : UNKNOWN_BOOKING_ERROR;
    const desc = app?.data?.violations?.[0]?.description;
    const violation = typeof desc === "string" && desc ? desc : undefined;
    const formViolations = records(app?.data?.formViolations);
    const fieldViolations = records(details?.validationError?.fieldViolations);
    return {
        code,
        message: bookingErrorMessage(code, { ...context, violation }),
        ...(violation ? { violation } : {}),
        ...(formViolations ? { formViolations } : {}),
        ...(fieldViolations ? { fieldViolations } : {}),
    };
}
// One violation entry's field path and type, whichever keys it uses (Create Booking sends
// { fieldName, ruleName }; Forms nests entries in data.errors[]).
function violationEntries(failure) {
    const all = [...(failure.formViolations ?? []), ...(failure.fieldViolations ?? [])];
    return all
        .flatMap((v) => (Array.isArray(v?.data?.errors) ? v.data.errors : [v]))
        .map((e) => ({
        path: String(e?.fieldName ?? e?.errorPath ?? e?.fieldPath ?? e?.path ?? e?.field ?? e?.target ?? ""),
        type: String(e?.errorType ?? e?.errorCode ?? e?.code ?? e?.ruleName ?? ""),
    }));
}
/**
 * The phone fields a failed booking refused, from its formViolations / fieldViolations: an entry
 * whose `fieldName` or path ends with the field's target ("phone", "formSubmission.phone",
 * "submission.submissions.phone"), or an INVALID_PHONE_COUNTRY_CODE_ERROR without a path (only a
 * phone has a country code; it then names every phone field), also when that is the error's own
 * code and it carries no violations. Show PHONE_ERROR_MESSAGE under each.
 */
export function phoneViolationTargets(failure, phoneTargets) {
    if (!failure || !phoneTargets.length)
        return [];
    const entries = violationEntries(failure);
    if (!entries.length && failure.code === "INVALID_PHONE_COUNTRY_CODE_ERROR")
        return [...phoneTargets];
    const hit = new Set();
    for (const { path, type } of entries) {
        const last = path.split(/[./]/).filter(Boolean).pop() ?? "";
        const named = phoneTargets.find((t) => t === last || t === path);
        if (named)
            hit.add(named);
        else if (!path && type === "INVALID_PHONE_COUNTRY_CODE_ERROR")
            phoneTargets.forEach((t) => hit.add(t));
    }
    return phoneTargets.filter((t) => hit.has(t));
}
/** What bookService throws: `message` is the visitor's, `code` the server's, `cause` the raw error. */
export class BookingFailedError extends Error {
    code;
    failure;
    constructor(failure, cause) {
        super(failure.message);
        this.name = "BookingFailedError";
        this.code = failure.code;
        this.failure = failure;
        this.cause = cause;
    }
}
/** The transports' catch: logs the raw error for the developer once, returns the error to throw. */
export function bookingFailedError(error, service) {
    if (error instanceof BookingFailedError)
        return error;
    console.error("Booking failed", error);
    return new BookingFailedError(toBookingFailure(error, { maxParticipantsPerBooking: service.maxParticipantsPerBooking }), error);
}
