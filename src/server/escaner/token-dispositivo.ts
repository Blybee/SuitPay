import { createHash, timingSafeEqual } from "node:crypto";

/** sha256 hex del token en claro (openssl rand -hex 32, 64 caracteres). */
export function hashDeviceToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
}

export function tokenMatches(token: string, storedHash: unknown): boolean {
    if (typeof storedHash !== "string" || !/^[a-f0-9]{64}$/i.test(storedHash)) {
        return false; // pragma: allowlist secret
    }
    const actual = Buffer.from(hashDeviceToken(token), "utf8");
    const expected = Buffer.from(storedHash.toLowerCase(), "utf8");
    if (actual.length !== expected.length) return false; // pragma: allowlist secret
    return timingSafeEqual(actual, expected);
}

/** Id estable de la notificación para no procesar el mismo aviso dos veces. */
export function notificationDedupeId(input: {
    deviceId: string;
    key?: string;
    postTime: number;
    title: string;
    text: string;
    bigText: string;
}): string {
    const material = input.key
        ? `${input.deviceId}|${input.key}|${input.postTime}`
        : `${input.deviceId}|${input.postTime}|${input.title}|${input.text}|${input.bigText}`;
    return hashDeviceToken(material);
}
