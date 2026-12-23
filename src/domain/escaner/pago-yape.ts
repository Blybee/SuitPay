import { limaDateString, limaTimeHm } from './fecha-lima.ts';
import type { YapeWallet } from './yape-match.ts';

export interface YapeDailyPaymentInput {
    amount: number;
    sucursal: "lampa" | "paruro";
    userId: string;
    payerName: string | null;
    securityCode: string | null;
    notificationId: string;
    postTimeMs: number;
    rawText: string;
    nowMs: number;
    /** Billetera del aviso. Sin dato (documentos viejos) queda en yape. */
    wallet?: YapeWallet;
}

/**
 * Campos del daily_payments creado solo por Admin SDK (source yape_notif).
 * La fecha civil sale del postTime de la notificación, en America/Lima.
 */
export function ocrTransactionCodeIsEmpty(code: string | null | undefined): boolean {
    const trimmed = (code ?? "").trim();
    return trimmed.length === 0 || trimmed.toUpperCase() === "N/A";
}

/**
 * Verificación de un OCR ya guardado. No pisa monto, hora, imagen ni confianza.
 * El código del aviso entra solo si el OCR no trajo uno.
 */
export function buildOcrVerificationPatch(input: {
    existingTransactionCode: string | null;
    payerName: string | null;
    securityCode: string | null;
    notificationId: string;
}): Record<string, unknown> {
    const patch: Record<string, unknown> = {
        source: "yape_notif",
        yapeVerification: "confirmada",
        yapeNotificationId: input.notificationId,
        payerName: input.payerName || "",
    };
    if (
        ocrTransactionCodeIsEmpty(input.existingTransactionCode) &&
        input.securityCode
    ) {
        patch.transactionCode = input.securityCode;
    }
    return patch;
}

export function buildYapeDailyPaymentData(
    input: YapeDailyPaymentInput
): Record<string, unknown> {
    return {
        imageUrl: "",
        amount: input.amount,
        paymentMethod: input.wallet === "bbva" ? "bbva" : "yape",
        transactionCode: input.securityCode || "N/A",
        paymentTime: limaTimeHm(input.postTimeMs),
        ocrRawText: input.rawText.slice(0, 4000),
        confidence: 100,
        paymentDate: limaDateString(input.postTimeMs),
        sucursal: input.sucursal,
        userId: input.userId,
        source: "yape_notif",
        destinatarioIdentificado: true,
        yapeVerification: "confirmada",
        payerName: input.payerName || "",
        yapeNotificationId: input.notificationId,
    };
}
