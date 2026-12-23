/**
 * Decisiones puras de vínculo entre una intención de caja y notificaciones Yape.
 * La sucursal sale de la intención (cajero), nunca de la notificación.
 */

import { isRecognizedAmount } from './monto.ts';

export const YAPE_PENDING_TTL_MS = 10 * 60 * 1000;
export const YAPE_LOOKBACK_MS = 10 * 60 * 1000;
export const YAPE_FUTURE_SKEW_MS = 2 * 60 * 1000;

export type YapeWallet = "yape" | "bbva";

export interface YapeCandidate {
    id: string;
    payerName: string | null;
    securityCode: string | null;
    postTime: number;
    amount: number;
    wallet: YapeWallet;
}

export type IngestMatchDecision =
    | { action: "libre" }
    | { action: "link"; pendingId: string }
    | { action: "duda"; pendingIds: string[] };

export type CreateMatchDecision =
    | { action: "waiting" }
    | { action: "matched"; notificationId: string }
    | {
          action: "doubt";
          notificationIds: string[];
          pendingIdsToDoubt: string[];
      };

export function amountsEqual(a: number, b: number): boolean {
    return Math.round(a * 100) === Math.round(b * 100);
}

export function notificationInPendingWindow(
    pending: { createdAtMs: number; expiresAtMs: number },
    postTimeMs: number
): boolean {
    return (
        postTimeMs >= pending.createdAtMs - YAPE_LOOKBACK_MS &&
        postTimeMs <= pending.expiresAtMs + YAPE_FUTURE_SKEW_MS
    );
}

export function notificationInCreateWindow(postTimeMs: number, nowMs: number): boolean {
    return (
        postTimeMs >= nowMs - YAPE_LOOKBACK_MS &&
        postTimeMs <= nowMs + YAPE_FUTURE_SKEW_MS
    );
}

/**
 * 1 intención en espera y ninguna otra notificación abierta → vincular.
 * 0 intenciones → libre.
 * N intenciones, o ya hay otra notificación del mismo monto → duda.
 */
export function decideIngestMatch(input: {
    openPendings: { id: string; status: "waiting" | "doubt" }[];
    openNotifications: { id: string }[];
}): IngestMatchDecision {
    if (input.openPendings.length === 0) return { action: "libre" };
    const sole = input.openPendings.length === 1 ? input.openPendings[0] : null;
    if (sole && sole.status === "waiting" && input.openNotifications.length === 0) {
        return { action: "link", pendingId: sole.id };
    }
    return {
        action: "duda",
        pendingIds: input.openPendings.map((pending) => pending.id),
    };
}

/**
 * Al crear la intención: 1 notificación libre y nadie más esperando → match.
 * Varias notificaciones o varias cajas → duda para que el cajero elija.
 * Sin notificación todavía → waiting (aunque haya otra caja: la duda nace al llegar el aviso).
 */
export function decideCreatePending(input: {
    otherPendings: { id: string }[];
    notifications: { id: string; matchStatus: "libre" | "duda" }[];
}): CreateMatchDecision {
    if (input.notifications.length === 0) return { action: "waiting" };
    const unica = input.notifications.length === 1 ? input.notifications[0] : undefined;
    if (
        input.otherPendings.length === 0 &&
        unica !== undefined &&
        unica.matchStatus === "libre"
    ) {
        return { action: "matched", notificationId: unica.id };
    }
    return {
        action: "doubt",
        notificationIds: input.notifications.map((notification) => notification.id),
        pendingIdsToDoubt: input.otherPendings.map((pending) => pending.id),
    };
}

export function toCandidate(input: {
    id: string;
    amount: number;
    payerName: string | null;
    securityCode: string | null;
    postTime: number;
    wallet: YapeWallet;
}): YapeCandidate {
    return {
        id: input.id,
        amount: input.amount,
        payerName: input.payerName,
        securityCode: input.securityCode,
        postTime: input.postTime,
        wallet: input.wallet === "bbva" ? "bbva" : "yape",
    };
}

/** Lo que ve el cajero al resolver una duda. Incluye la billetera. */
export function publicCandidate(candidate: YapeCandidate) {
    return {
        id: candidate.id,
        payerName: candidate.payerName,
        securityCode: candidate.securityCode,
        postTime: candidate.postTime,
        amount: candidate.amount,
        wallet: candidate.wallet === "bbva" ? "bbva" : "yape",
    };
}

export function mergeCandidates(
    current: YapeCandidate[],
    extra: YapeCandidate[]
): YapeCandidate[] {
    const map = new Map<string, YapeCandidate>();
    for (const candidate of current) map.set(candidate.id, candidate);
    for (const candidate of extra) map.set(candidate.id, candidate);
    return Array.from(map.values()).sort((a, b) => a.postTime - b.postTime);
}

export function dropCandidate(
    candidates: YapeCandidate[],
    notificationId: string
): YapeCandidate[] {
    return candidates.filter((candidate) => candidate.id !== notificationId);
}

export function enrichCandidate(
    candidate: YapeCandidate,
    notificationId: string,
    patch: { payerName: string | null; securityCode: string | null }
): YapeCandidate {
    if (candidate.id !== notificationId) return candidate;
    return {
        ...candidate,
        payerName: candidate.payerName || patch.payerName,
        securityCode: candidate.securityCode || patch.securityCode,
    };
}

/** Notificaciones que ya nadie referencia y pueden volver a libre. */
export function unreferencedNotificationIds(
    ids: string[],
    remaining: { candidates: { id: string }[] }[]
): string[] {
    const referenced = new Set<string>();
    for (const pending of remaining) {
        for (const candidate of pending.candidates) referenced.add(candidate.id);
    }
    return ids.filter((id) => !referenced.has(id));
}

export function shouldEnrichParse(
    prev: { securityCode: string | null; payerName: string | null; amount: number | null },
    next: { securityCode: string | null; payerName: string | null; amount: number | null }
): boolean {
    const codeGained = !prev.securityCode && Boolean(next.securityCode);
    const nameGained = !prev.payerName && Boolean(next.payerName);
    const amountGained = prev.amount == null && next.amount != null;
    return codeGained || nameGained || amountGained;
}

export function closePendingStatus(
    nowMs: number,
    expiresAtMs: number
): "expired" | "cancelled" {
    return nowMs >= expiresAtMs ? "expired" : "cancelled";
}

/**
 * Un Yape o BBVA con monto entra a la cola, lo haya leído el OCR o la IA.
 * El resto de métodos no abre espera.
 */
export function shouldEnqueueOcrVerification(input: {
    mode: string;
    paymentMethod: string;
    amount: number;
}): boolean {
    if (input.mode !== "ocr" && input.mode !== "ai") return false; // pragma: allowlist secret
    if (input.paymentMethod !== "yape" && input.paymentMethod !== "bbva") return false; // pragma: allowlist secret
    return isRecognizedAmount(input.amount);
}

/** Si el pending ya apunta a un daily_payments, el vínculo lo actualiza. */
export function paymentCommitForLink(
    dailyPaymentId: string | null | undefined
): { kind: "update"; id: string } | { kind: "create" } {
    if (typeof dailyPaymentId === "string" && dailyPaymentId.length > 0) {
        return { kind: "update", id: dailyPaymentId };
    }
    return { kind: "create" };
}

/**
 * Duda o aviso sin pending: no se toca daily_payments.
 * Link con id previo: update. Link del flujo por monto: create.
 */
export function paymentMutationForIngest(
    decision: IngestMatchDecision,
    pending: { id: string; dailyPaymentId: string | null } | null
): { kind: "none" } | { kind: "update"; id: string } | { kind: "create" } {
    if (decision.action !== "link" || !pending || decision.pendingId !== pending.id) {
        return { kind: "none" };
    }
    return paymentCommitForLink(pending.dailyPaymentId);
}
