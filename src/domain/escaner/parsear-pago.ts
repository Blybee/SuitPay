/**
 * OCR text parsing shared by store scanner and public scanner Cloud Functions.
 */

export type PaymentMethod =
    | "yape"
    | "plin"
    | "lemon"
    | "bcp"
    | "nacion"
    | "interbank"
    | "bbva"
    | "pos"
    | "other";

export interface ParsedPaymentData {
    amount: number;
    paymentMethod: PaymentMethod;
    transactionCode: string;
    paymentTime: string;
    confidence: number;
}

function detectPaymentMethod(text: string): PaymentMethod {
    const lower = text.toLowerCase();

    if (lower.includes("yape")) return "yape";

    if (
        (lower.includes("bbva") || lower.includes("operación exitosa")) &&
        (lower.includes("plin") || lower.includes("qr plin"))
    ) {
        return "plin";
    }

    if (lower.includes("lemon") || lower.includes("lemoneaste")) return "lemon";

    if (lower.includes("plin") || lower.includes("sbp") || lower.includes("scotiabank")) return "plin";

    if (lower.includes("agente bcp") || lower.includes("monto cargado") || lower.includes("minimarket")) {
        return "bcp";
    }

    if (
        lower.includes("bcp") ||
        lower.includes("crédito del perú") ||
        lower.includes("cuenta digital") ||
        (lower.includes("transferencia exitosa") && !lower.includes("bbva") && !lower.includes("plin"))
    ) {
        return "bcp";
    }

    if (lower.includes("banco de la nación") || lower.includes("nación") || lower.includes("bn")) {
        return "nacion";
    }

    if (lower.includes("interbank")) return "interbank";

    if (lower.includes("bbva") || (lower.includes("operación exitosa") && lower.includes("transferencia"))) {
        return "bbva";
    }

    if (
        lower.includes("culqi") ||
        lower.includes("venta aprobada") ||
        (lower.includes("tarjeta") && (lower.includes("aprobado") || lower.includes("approved")))
    ) {
        return "pos";
    }

    return "other";
}

function convertTo24Hour(hour: string, minute: string, period: string): string {
    let h = parseInt(hour, 10);
    const m = minute;
    const p = period.toLowerCase().replace(/[\s.]/g, "");

    if (p.includes("p") && h !== 12) h += 12;
    if (p.includes("a") && h === 12) h = 0;

    return `${h.toString().padStart(2, "0")}:${m}`;
}

function cleanTransactionCode(code: string): string {
    return code.replace(/\D/g, "");
}

/**
 * Current calendar date in Peru (America/Lima), YYYY-MM-DD
 */
export function getPeruDateString(): string {
    const peruDate = new Date().toLocaleString("en-US", {
        timeZone: "America/Lima",
    });
    const date = new Date(peruDate);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

/** YYYY-MM in Peru timezone (billing month) */
export function getPeruYearMonth(): string {
    const peruDate = new Date().toLocaleString("en-US", {
        timeZone: "America/Lima",
    });
    const date = new Date(peruDate);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
}


function grupo(match: RegExpMatchArray | undefined, indice: number): string | undefined {
    return match?.[indice];
}

export function parsePaymentData(ocrText: string): ParsedPaymentData {
    const paymentMethod = detectPaymentMethod(ocrText);

    let amount = 0;
    let transactionCode = "N/A";
    let paymentTime = "00:00";
    const matches = { amount: false, code: false, time: false }; // pragma: allowlist secret

    if (paymentMethod === "yape") {
        const yapeSIPattern = /SI\s+(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi;
        const yapeSIMatches = [...ocrText.matchAll(yapeSIPattern)];
        if (yapeSIMatches.length > 0) {
            const firstMatch = yapeSIMatches[0];
            const crudo = grupo(firstMatch, 1);
            if (crudo !== undefined) {
            const numStr = crudo.replace(/,/g, "");
            const parsed = parseFloat(numStr);
            if (!isNaN(parsed) && parsed > 0 && parsed < 100000) {
                amount = parsed;
                matches.amount = true;
                console.log(`[Yape] Monto encontrado con patrón SI (prioritario): S/ ${amount}`);
            }
            }
        }
    }

    if (!matches.amount) {
        const amountPatternsList = [
            /(?:importe\s*enviado)[:\s\n\r]*[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
            /(?:importe\s*transferido|monto\s*cargado|monto|total)[:\s]*[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
            /[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
            /[S5]\/-?[\s\n\r]+(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
            /SI\s+(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
        ];

        for (const pattern of amountPatternsList) {
            const amountMatches = [...ocrText.matchAll(pattern)];
            if (amountMatches.length > 0) {
                const lastMatch = amountMatches[amountMatches.length - 1];
                const crudo = grupo(lastMatch, 1);
                if (crudo === undefined) continue;
                const numStr = crudo.replace(/,/g, "");
                const parsed = parseFloat(numStr);
                if (!isNaN(parsed) && parsed > 0) {
                    amount = parsed;
                    matches.amount = true;
                    break;
                }
            }
        }
    }

    if (paymentMethod === "plin" && !matches.amount) {
        const lower = ocrText.toLowerCase();
        const isBBVAPlin = lower.includes("bbva") || lower.includes("operación exitosa");

        if (isBBVAPlin) {
            const bbvaPlinPatterns = [
                /(?:importe\s*enviado)[:\s\n\r]*[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
                /(?:operación\s*exitosa)[:\s\n\r]*.*?[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
                /operación\s*exitosa[\s\S]{0,200}?[S5]\/-?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/gi,
            ];

            for (const pattern of bbvaPlinPatterns) {
                const bbvaMatches = [...ocrText.matchAll(pattern)];
                if (bbvaMatches.length > 0) {
                    const lastMatch = bbvaMatches[bbvaMatches.length - 1];
                    const crudo = grupo(lastMatch, 1);
                    if (crudo === undefined) continue;
                    const numStr = crudo.replace(/,/g, "");
                    const parsed = parseFloat(numStr);
                    if (!isNaN(parsed) && parsed > 0) {
                        amount = parsed;
                        matches.amount = true;
                        console.log(`[BBVA/Plin] Monto encontrado con patrón específico: S/ ${amount}`);
                        break;
                    }
                }
            }
        }
    }

    const timePatternsList = [
        /(\d{1,2})[:\s-](\d{2})\s*([ap][.\s]*m\.?)/gi,
        /(\d{2}):(\d{2})\s*h/gi,
        /\d{2}\/\d{2}\/\d{2,4}\s*-\s*(\d{1,2}):(\d{2})\s*([ap]m)/gi,
        /\d{1,2}\s+[a-záéíóúñ]+\s+\d{4}\s*-\s*(\d{1,2}):(\d{2})\s*([ap]\.?\s*m\.?)/gi,
    ];

    for (const pattern of timePatternsList) {
        const timeMatches = [...ocrText.matchAll(pattern)];
        if (timeMatches.length > 0) {
            const lastMatch = timeMatches[timeMatches.length - 1];
            const hour = grupo(lastMatch, 1);
            const minute = grupo(lastMatch, 2);
            const period = grupo(lastMatch, 3);
            if (hour === undefined || minute === undefined) continue;

            if (period && period.toLowerCase().includes("m")) {
                const hourNum = parseInt(hour, 10);
                if (!isNaN(hourNum) && hourNum > 12) {
                    paymentTime = `${hour.padStart(2, "0")}:${minute}`;
                } else {
                    paymentTime = convertTo24Hour(hour, minute, period);
                }
                matches.time = true;
                break;
            } else {
                paymentTime = `${hour.padStart(2, "0")}:${minute}`;
                matches.time = true;
                break;
            }
        }
    }

    const codePatternsList = [
        /(?:código\s*de\s*operación)[:\s]*([0-9.\s]+)/gi,
        /(?:número\s*de\s*operación)[:\s]*([0-9.\s]+)/gi,
        /(?:n[°º]?\s*de\s*operación)[:\s]*([0-9.\s]+)/gi,
        /(?:de\s*operacion)[:\s]*([0-9.\s]+)/gi,
        /(?:operación)[:\s]+([0-9.\s]+)/gi,
    ];

    for (const pattern of codePatternsList) {
        const codeMatches = [...ocrText.matchAll(pattern)];
        if (codeMatches.length > 0) {
            const lastMatch = codeMatches[codeMatches.length - 1];
            const codeStr = grupo(lastMatch, 1);
            if (codeStr === undefined) continue;
            const cleaned = cleanTransactionCode(codeStr);
            if (cleaned.length >= 4 && cleaned.length <= 20) {
                transactionCode = cleaned;
                matches.code = true;
                break;
            }
        }
    }

    if (paymentMethod === "pos" && !matches.code) {
        const cardMatch = ocrText.match(/\*+\s*(\d{4})/);
        if (cardMatch) {
            const cola = grupo(cardMatch, 1);
            if (cola === undefined) {
                transactionCode = "POS-APPROVED";
            } else {
            transactionCode = `CARD-${cola}`;
            }
            matches.code = true;
        } else {
            transactionCode = "POS-APPROVED";
            matches.code = true;
        }
    }

    if ((paymentMethod === "bbva" || paymentMethod === "plin") && !matches.code) {
        const lower = ocrText.toLowerCase();
        const isBBVAPlin =
            paymentMethod === "bbva" ||
            (lower.includes("bbva") || lower.includes("operación exitosa"));

        if (isBBVAPlin) {
            const bbvaMatches = [...ocrText.matchAll(/número\s*de\s*operación[:\s]*([0-9]+)/gi)];
            if (bbvaMatches.length > 0) {
                const crudo = grupo(bbvaMatches[0], 1);
                if (crudo !== undefined) {
                const cleaned = cleanTransactionCode(crudo);
                if (cleaned.length >= 4) {
                    transactionCode = cleaned;
                    matches.code = true;
                }
                }
            }
        }
    }

    const confidence = Math.round((Object.values(matches).filter(Boolean).length / 3) * 100);

    if (!matches.amount) {
        console.warn(`[parsePaymentData] No se encontró monto para método: ${paymentMethod}`);
        console.warn(`[parsePaymentData] Texto OCR (primeros 300 chars): ${ocrText.substring(0, 300)}`);
        const sMatches = ocrText.match(/[S5]\/-?\s*\d+/gi);
        if (sMatches) {
            console.warn(`[parsePaymentData] Posibles montos encontrados en texto: ${sMatches.join(", ")}`);
        }
    }

    return {
        amount,
        paymentMethod,
        transactionCode,
        paymentTime,
        confidence,
    };
}
