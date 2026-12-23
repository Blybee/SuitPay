/**
 * Fecha y hora civiles en America/Lima a partir de un instante UTC.
 * No usa toISOString().split ni getFullYear() del huso del servidor.
 */

const LIMA = "America/Lima";

function pick(
    parts: Intl.DateTimeFormatPart[],
    type: Intl.DateTimeFormatPartTypes
): string {
    return parts.find((part) => part.type === type)?.value ?? "";
}

/** YYYY-MM-DD del instante en America/Lima. */
export function limaDateString(epochMs: number): string {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: LIMA,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date(epochMs));
    return `${pick(parts, "year")}-${pick(parts, "month")}-${pick(parts, "day")}`;
}

/** HH:mm (24 h) del instante en America/Lima. */
export function limaTimeHm(epochMs: number): string {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: LIMA,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(new Date(epochMs));
    const hour = pick(parts, "hour") === "24" ? "00" : pick(parts, "hour");
    const minute = pick(parts, "minute") || "00";
    return `${hour}:${minute}`;
}
