/**
 * Parser de notificaciones de recepción Yape (bandeja Android).
 * Formatos cubiertos: "te yapó/yapeó", "te envió un pago", "recibiste",
 * bloque S/ + nombre + código de seguridad (3 dígitos, 2025) y salidas
 * ("Yapeaste" / "enviaste"), que no se vinculan.
 */

export type YapeDirection = "incoming" | "outgoing" | "unknown";

export interface ParsedYapeNotification {
    amount: number | null;
    payerName: string | null;
    securityCode: string | null;
    direction: YapeDirection;
}

export interface YapeNotificationText {
    title?: string | null;
    text?: string | null;
    bigText?: string | null;
}

const MAX_AMOUNT = 20000;

const OUTGOING =
    /(?:^|[^\p{L}])(yapeaste|enviaste|transferiste|pago enviado)(?![\p{L}])/iu;

const NAME_CHARS = "[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ .'-]{1,80}?";
const NAME_END = "(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])";

const NAME_PATTERNS: RegExp[] = [
    new RegExp("(" + NAME_CHARS + ")\\s+te\\s+yap[oó]" + NAME_END, "i"),
    new RegExp("(" + NAME_CHARS + ")\\s+te\\s+yape[oó]" + NAME_END, "i"),
    new RegExp("(" + NAME_CHARS + ")\\s+te\\s+envi[oó](?:\\s+un\\s+pago)?" + NAME_END, "i"),
    /recibiste\s+un\s+yape\s+de\s+(.+?)\s+por\s+S\s*\//i,
    /recibiste\s+S\s*\/\s*[\d.,]+\s+de\s+(.+)/i,
    /pago\s+recibido:\s*S\s*\/\s*[\d.,]+\s+de\s+(.+)/i,
    /(?:^|\n)\s*de\s*:\s*(.+)/i,
];

export function normalizeAmount(value: number): number | null {
    if (!Number.isFinite(value) || value <= 0 || value > MAX_AMOUNT) return null;
    const cents = Math.round(value * 100);
    if (cents <= 0) return null;
    return cents / 100;
}

export function parsePeruvianNumber(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    let normalized = trimmed;
    if (normalized.includes(",") && normalized.includes(".")) {
        normalized = normalized.replace(/,/g, "");
    } else if (normalized.includes(",")) {
        const parts = normalized.split(",");
        const entero = parts[0];
        const decimal = parts[1];
        if (parts.length === 2 && entero !== undefined && decimal !== undefined && decimal.length > 0 && decimal.length <= 2) {
            normalized = entero.replace(/\./g, "") + "." + decimal;
        } else {
            normalized = normalized.replace(/,/g, "");
        }
    }
    return normalizeAmount(Number(normalized));
}

function cleanName(raw: string): string | null {
    const name = raw.replace(/\s+/g, " ").replace(/[.,;:]+$/g, "").trim();
    if (name.length < 2 || name.length > 80) return null;
    if (/s\s*\//i.test(name)) return null;
    if (/c[oó]digo/i.test(name)) return null;
    if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(name)) return null;
    return name;
}

function lineLooksLikeName(line: string): boolean {
    const name = cleanName(line);
    if (!name) return false; // pragma: allowlist secret
    if (/\d/.test(name)) return false; // pragma: allowlist secret
    if (/^(te|recibiste|yape|pago|c[oó]digo)\b/i.test(name)) return false; // pragma: allowlist secret
    return name.split(" ").length >= 2;
}

function extractSecurityCode(combined: string): string | null {
    const match = combined.match(
        /c[oó]d(?:igo)?\.?\s*(?:de\s*)?seguridad\s*[:-]?\s*((?:\d\s*){3})/i
    );
    const grupo = match?.[1];
    if (grupo === undefined) return null;
    const digits = grupo.replace(/\s/g, "");
    return digits.length === 3 ? digits : null;
}

function extractAmount(combined: string): number | null {
    const pattern =
        /S\s*\/\s*(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/gi;
    const matches = combined.matchAll(pattern);
    for (const match of matches) {
        const crudo = match[1];
        if (crudo === undefined) continue;
        const amount = parsePeruvianNumber(crudo);
        if (amount != null) return amount;
    }
    return null;
}

function extractPayerName(combined: string): string | null {
    for (const pattern of NAME_PATTERNS) {
        const match = combined.match(pattern);
        if (!match) continue;
        const crudo = match[1];
        if (crudo === undefined) continue;
        const name = cleanName(crudo);
        if (name) return name;
    }
    const lines = combined.split(/\n+/);
    for (const line of lines) {
        if (lineLooksLikeName(line)) return cleanName(line);
    }
    return null;
}

export function parseYapeNotification(
    input: YapeNotificationText
): ParsedYapeNotification {
    const chunks = [input.bigText, input.text, input.title]
        .map((chunk) => (typeof chunk === "string" ? chunk.trim() : ""))
        .filter((chunk) => chunk.length > 0);
    const combined = chunks.join("\n");
    if (!combined) {
        return {
            amount: null,
            payerName: null,
            securityCode: null,
            direction: "unknown",
        };
    }

    if (OUTGOING.test(combined)) {
        return {
            amount: extractAmount(combined),
            payerName: null,
            securityCode: extractSecurityCode(combined),
            direction: "outgoing",
        };
    }

    const amount = extractAmount(combined);
    const payerName = extractPayerName(combined);
    const securityCode = extractSecurityCode(combined);
    const direction: YapeDirection = amount != null ? "incoming" : "unknown";

    return { amount, payerName, securityCode, direction };
}

export function isMatchableIncoming(parsed: ParsedYapeNotification): boolean {
    return parsed.direction === "incoming" && parsed.amount != null;
}
