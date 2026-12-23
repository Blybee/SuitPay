/**
 * Parser estricto de cobros BBVA Empresas (aviso Android).
 * Solo cuenta como entrada la frase "<nombre> te hizo un pago de S/ <monto>".
 * El título ("Cobro con QR") no es el pagador. No hay código de seguridad.
 * Cualquier otro texto, aunque traiga "S/", queda unknown y no se vincula.
 */

import { parsePeruvianNumber } from './yape-parse.ts';
import type { ParsedYapeNotification, YapeNotificationText } from './yape-parse.ts';

const AMOUNT =
    "(\\d{1,3}(?:[.,]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";

/** Frase completa, sin texto extra antes del nombre ni después del monto. */
const COBRO = new RegExp(
    "^(.+?)\\s+te\\s+hizo\\s+un\\s+pago\\s+de\\s+S\\s*/\\s*" + AMOUNT + "\\s*$",
    "i"
);

const UNKNOWN: ParsedYapeNotification = {
    amount: null,
    payerName: null,
    securityCode: null,
    direction: "unknown",
};

function matchCobro(raw: string): ParsedYapeNotification | null {
    const match = raw.match(COBRO);
    if (!match) return null;
    const nombreCrudo = match[1];
    const montoCrudo = match[2];
    if (nombreCrudo === undefined || montoCrudo === undefined) return null;
    const payerName = nombreCrudo.replace(/\s+/g, " ").trim();
    if (payerName.length < 2 || payerName.length > 80) return null;
    if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(payerName)) return null;
    const amount = parsePeruvianNumber(montoCrudo);
    if (amount == null) return null;
    return {
        amount,
        payerName,
        securityCode: null,
        direction: "incoming",
    };
}

export function parseBbvaNotification(
    input: YapeNotificationText
): ParsedYapeNotification {
    const bodies = [input.bigText, input.text];
    for (const body of bodies) {
        if (typeof body !== "string") continue;
        const parsed = matchCobro(body.trim());
        if (parsed) return parsed;
    }
    return UNKNOWN;
}
