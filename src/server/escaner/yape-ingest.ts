import { FieldValue } from "firebase-admin/firestore";
import type {
    DocumentReference,
    DocumentSnapshot,
    Transaction,
} from "firebase-admin/firestore";
import { bd } from "../firebase/admin.ts";
import { notificationDedupeId, tokenMatches } from "./token-dispositivo.ts";
import {
    decideIngestMatch,
    enrichCandidate,
    mergeCandidates,
    notificationInPendingWindow,
    paymentMutationForIngest,
    shouldEnrichParse,
    toCandidate,
    YAPE_FUTURE_SKEW_MS,
} from "../../domain/escaner/yape-match.ts";
import { normalizeIngestPayload } from "../../domain/escaner/yape-payload.ts";
import type { IngestWallet } from "../../domain/escaner/yape-payload.ts";
import { buildOcrVerificationPatch } from "../../domain/escaner/pago-yape.ts";
import { parseInboundNotification } from "../../domain/escaner/yape-entrada.ts";
import { isMatchableIncoming } from "../../domain/escaner/yape-parse.ts";
import type { ParsedYapeNotification } from "../../domain/escaner/yape-parse.ts";
import {
    candidateFromNotification,
    collisionNotifications,
    deviceCol,
    notifCol,
    paymentCol,
    paymentWrite,
    pendingsForNotification,
    readOpenPendings,
    readRecentNotifications,
} from "./yape-repo.ts";
import type { NotificationRecord, PendingRecord } from "./yape-repo.ts";

/**
 * Contrato del listener Android (una sola cuenta Yape de la empresa):
 *
 * POST ingestYapeNotification
 * Authorization: Bearer <openssl rand -hex 32>
 * { "type": "heartbeat", "deviceId": "caja-yape-1" }
 * { "type": "notification", "deviceId": "caja-yape-1",
 *   "notification": { "key", "title", "text", "bigText", "postTime" } }
 *
 * El APK ya instalado manda type "yape_notification" con los campos en la
 * raíz (notificationKey, no key). normalizeIngestPayload acepta los dos.
 * El contrato objetivo del listener sigue siendo el anidado de arriba.
 *
 * packageName viaja en la raíz y elige el parser (yape o bbva). parsed.wallet
 * y el resto de claves extra no se leen.
 *
 * postTime es el millis de la notificación (no el huso del teléfono).
 * Reintentos con la misma key+postTime no crean otro pago; si el segundo
 * aviso trae código o nombre, se completan los campos ya guardados.
 * Enviar el texto expandido (bigText) cuando exista.
 */

interface IngestBody {
    status: number;
    body: Record<string, unknown>;
}

function readBearer(header: unknown): string | null {
    const raw = Array.isArray(header) ? header[0] : header;
    if (typeof raw !== "string") return null;
    const match = raw.match(/^Bearer\s+([A-Fa-f0-9]{64})\s*$/);
    return match?.[1] ?? null;
}

function notificationFields(input: {
    deviceId: string;
    title: string;
    text: string;
    bigText: string;
    postTime: number;
    wallet: IngestWallet;
    packageName: string;
    parsed: ParsedYapeNotification;
    matchStatus: "libre" | "vinculada" | "duda";
    nowMs: number;
    dailyPaymentId?: string;
    pendingId?: string;
}): Record<string, unknown> {
    const doc: Record<string, unknown> = {
        deviceId: input.deviceId,
        title: input.title,
        text: input.text,
        bigText: input.bigText,
        postTime: input.postTime,
        wallet: input.wallet,
        packageName: input.packageName,
        direction: input.parsed.direction,
        parsed: {
            amount: input.parsed.amount,
            payerName: input.parsed.payerName,
            securityCode: input.parsed.securityCode,
        },
        amount: input.parsed.amount,
        eligible: isMatchableIncoming(input.parsed),
        matchStatus: input.matchStatus,
    };
    if (input.dailyPaymentId) doc.dailyPaymentId = input.dailyPaymentId;
    if (input.pendingId) doc.pendingId = input.pendingId;
    return doc;
}

function rawText(title: string, text: string, bigText: string): string {
    return [title, text, bigText].filter((part) => part.length > 0).join("\n");
}

async function touchDevice(deviceId: string, kind: "heartbeat" | "notification"): Promise<void> {
    const patch: Record<string, unknown> = {
        lastHeartbeatAt: FieldValue.serverTimestamp(),
    };
    if (kind === "notification") {
        patch.lastNotificationAt = FieldValue.serverTimestamp();
    }
    await deviceCol().doc(deviceId).update(patch);
}

export async function responderIngestYape(request: Request): Promise<Response> {
    const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
    };
    if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
        return Response.json(
            { ok: false, error: "method-not-allowed" }, // pragma: allowlist secret
            { status: 405, headers },
        );
    }

    try {
        const result = await handleIngest(request);
        return Response.json(result.body, { status: result.status, headers });
    } catch (error) {
        console.error("ingestYapeNotification", error);
        return Response.json(
            { ok: false, error: "internal" }, // pragma: allowlist secret
            { status: 500, headers },
        );
    }
}

async function handleIngest(request: Request): Promise<IngestBody> {
    const token = readBearer(request.headers.get("authorization"));
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return { status: 400, body: { ok: false, error: "invalid-body" } }; // pragma: allowlist secret
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { status: 400, body: { ok: false, error: "invalid-body" } }; // pragma: allowlist secret
    }
    const payload = body as Record<string, unknown>;
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(deviceId)) {
        return { status: 400, body: { ok: false, error: "invalid-device" } }; // pragma: allowlist secret
    }
    if (!token) {
        return { status: 401, body: { ok: false, error: "unauthorized" } }; // pragma: allowlist secret
    }

    const deviceSnap = await deviceCol().doc(deviceId).get();
    const hash = deviceSnap.exists ? deviceSnap.get("tokenHash") : "";
    if (!deviceSnap.exists || deviceSnap.get("active") !== true || !tokenMatches(token, hash)) {
        return { status: 401, body: { ok: false, error: "unauthorized" } }; // pragma: allowlist secret
    }

    const normalized = normalizeIngestPayload(payload);
    if (normalized.type !== "heartbeat" && normalized.type !== "notification") {
        return { status: 400, body: { ok: false, error: normalized.type } }; // pragma: allowlist secret
    }
    if (normalized.type === "heartbeat") {
        await touchDevice(deviceId, "heartbeat");
        return { status: 200, body: { ok: true, type: "heartbeat" } };
    }

    const note = normalized.notification;
    const postTime = note.postTime;
    const nowMs = Date.now();
    if (postTime > nowMs + YAPE_FUTURE_SKEW_MS) {
        return { status: 400, body: { ok: false, error: "post-time-future" } }; // pragma: allowlist secret
    }

    const title = note.title;
    const text = note.text;
    const bigText = note.bigText;
    const key = note.key;
    const wallet = normalized.wallet;
    const packageName = normalized.packageName;
    const parsed = parseInboundNotification(wallet, { title, text, bigText });
    const dedupeId = notificationDedupeId({
        deviceId,
        key: key || undefined,
        postTime,
        title,
        text,
        bigText,
    });

    const outcome = await bd().runTransaction(async (tx) => {
        const notifRef = notifCol().doc(dedupeId);
        const existingSnap = await tx.get(notifRef);
        const amount = parsed.amount;
        const canQuery = amount != null && isMatchableIncoming(parsed);
        const openPendings = canQuery ? await readOpenPendings(tx, amount, nowMs) : [];
        const recent = canQuery ? await readRecentNotifications(tx, amount, nowMs) : [];

        if (existingSnap.exists) {
            return await enrichOrIgnore(tx, {
                existingSnap,
                parsed,
                title,
                text,
                bigText,
                postTime,
                wallet,
                packageName,
                deviceId,
                nowMs,
                openPendings,
                recent,
                dedupeId,
            });
        }

        return await applyFreshNotification(tx, {
            notifRef,
            dedupeId,
            parsed,
            title,
            text,
            bigText,
            postTime,
            wallet,
            packageName,
            deviceId,
            nowMs,
            openPendings,
            recent,
        });
    });

    await touchDevice(deviceId, "notification");
    return { status: 200, body: { ok: true, type: "notification", ...outcome } };
}

async function enrichOrIgnore(
    tx: Transaction,
    input: {
        existingSnap: DocumentSnapshot;
        parsed: ParsedYapeNotification;
        title: string;
        text: string;
        bigText: string;
        postTime: number;
        wallet: IngestWallet;
        packageName: string;
        deviceId: string;
        nowMs: number;
        openPendings: PendingRecord[];
        recent: NotificationRecord[];
        dedupeId: string;
    }
): Promise<Record<string, unknown>> {
    const prevAmount = typeof input.existingSnap.get("amount") === "number"
        ? input.existingSnap.get("amount")
        : null;
    const prevParsed = input.existingSnap.get("parsed") || {};
    const prevStatus = input.existingSnap.get("matchStatus");
    const matchStatus = prevStatus === "vinculada" || prevStatus === "duda" ? prevStatus : "libre";
    const enrich = shouldEnrichParse(
        {
            amount: prevAmount,
            payerName: typeof prevParsed.payerName === "string" ? prevParsed.payerName : null,
            securityCode: typeof prevParsed.securityCode === "string" ? prevParsed.securityCode : null,
        },
        input.parsed
    );
    const needsMatch = prevAmount == null && input.parsed.amount != null && matchStatus === "libre";

    if (!needsMatch) {
        if (enrich) {
            tx.update(input.existingSnap.ref, {
                title: input.title,
                text: input.text,
                bigText: input.bigText,
                wallet: input.wallet,
                packageName: input.packageName,
                parsed: {
                    amount: input.parsed.amount != null ? input.parsed.amount : prevAmount,
                    payerName: input.parsed.payerName || prevParsed.payerName || null,
                    securityCode: input.parsed.securityCode || prevParsed.securityCode || null,
                },
                payerName: input.parsed.payerName || prevParsed.payerName || null,
            });
            const dailyPaymentId = input.existingSnap.get("dailyPaymentId");
            if (matchStatus === "vinculada" && typeof dailyPaymentId === "string") {
                const patch: Record<string, unknown> = {};
                if (input.parsed.securityCode) patch.transactionCode = input.parsed.securityCode;
                if (input.parsed.payerName) patch.payerName = input.parsed.payerName;
                if (Object.keys(patch).length > 0) {
                    tx.update(paymentCol().doc(dailyPaymentId), patch);
                }
            }
            for (const pending of input.openPendings) {
                if (!pending.candidates.some((candidate) => candidate.id === input.dedupeId)) continue;
                tx.update(pending.ref, {
                    candidates: pending.candidates.map((candidate) =>
                        enrichCandidate(candidate, input.dedupeId, {
                            payerName: input.parsed.payerName,
                            securityCode: input.parsed.securityCode,
                        })
                    ),
                });
            }
        }
        return { duplicate: true, matchStatus };
    }

    const linked = await applyFreshNotification(tx, {
        notifRef: input.existingSnap.ref,
        dedupeId: input.dedupeId,
        parsed: input.parsed,
        title: input.title,
        text: input.text,
        bigText: input.bigText,
        postTime: input.postTime,
        wallet: input.wallet,
        packageName: input.packageName,
        deviceId: input.deviceId,
        nowMs: input.nowMs,
        openPendings: input.openPendings,
        recent: input.recent,
    });
    return { ...linked, duplicate: true };
}

async function applyFreshNotification(
    tx: Transaction,
    input: {
        notifRef: DocumentReference;
        dedupeId: string;
        parsed: ParsedYapeNotification;
        title: string;
        text: string;
        bigText: string;
        postTime: number;
        wallet: IngestWallet;
        packageName: string;
        deviceId: string;
        nowMs: number;
        openPendings: PendingRecord[];
        recent: NotificationRecord[];
    }
): Promise<Record<string, unknown>> {
    const base = {
        deviceId: input.deviceId,
        title: input.title,
        text: input.text,
        bigText: input.bigText,
        postTime: input.postTime,
        wallet: input.wallet,
        packageName: input.packageName,
        nowMs: input.nowMs,
        parsed: input.parsed,
    };

    if (!isMatchableIncoming(input.parsed) || input.parsed.amount == null) {
        tx.set(input.notifRef, notificationFields({ ...base, matchStatus: "libre" }));
        return { duplicate: false, matchStatus: "libre" }; // pragma: allowlist secret
    }

    const amount = input.parsed.amount;
    const matchedPendings = pendingsForNotification(
        input.openPendings,
        amount,
        input.postTime,
        input.nowMs
    );
    const others = collisionNotifications(input.recent, matchedPendings, input.dedupeId);
    const decision = decideIngestMatch({
        openPendings: matchedPendings.map((pending) => ({
            id: pending.id,
            status: pending.status === "doubt" ? "doubt" : "waiting",
        })),
        openNotifications: others,
    });

    if (decision.action === "link") {
        const pending = matchedPendings.find((item) => item.id === decision.pendingId);
        if (!pending) {
            tx.set(input.notifRef, notificationFields({ ...base, matchStatus: "libre" }));
            return { duplicate: false, matchStatus: "libre" }; // pragma: allowlist secret
        }
        const mutation = paymentMutationForIngest(
            { action: "link", pendingId: pending.id },
            { id: pending.id, dailyPaymentId: pending.dailyPaymentId }
        );
        if (mutation.kind === "none") {
            tx.set(input.notifRef, notificationFields({ ...base, matchStatus: "libre" }));
            return { duplicate: false, matchStatus: "libre" }; // pragma: allowlist secret
        }
        let dailyPaymentId: string;
        if (mutation.kind === "update") {
            const paySnap = await tx.get(paymentCol().doc(mutation.id));
            const existingCode =
                paySnap.exists && typeof paySnap.get("transactionCode") === "string"
                    ? paySnap.get("transactionCode")
                    : pending.ocrTransactionCode;
            tx.update(
                paymentCol().doc(mutation.id),
                buildOcrVerificationPatch({
                    existingTransactionCode: existingCode,
                    payerName: input.parsed.payerName,
                    securityCode: input.parsed.securityCode,
                    notificationId: input.dedupeId,
                })
            );
            dailyPaymentId = mutation.id;
        } else {
            const payRef = paymentCol().doc();
            tx.set(
                payRef,
                paymentWrite({
                    amount,
                    sucursal: pending.sucursal,
                    userId: pending.userId,
                    payerName: input.parsed.payerName,
                    securityCode: input.parsed.securityCode,
                    wallet: input.wallet,
                    notificationId: input.dedupeId,
                    postTimeMs: input.postTime,
                    rawText: rawText(input.title, input.text, input.bigText),
                    nowMs: input.nowMs,
                })
            );
            dailyPaymentId = payRef.id;
        }
        tx.set(
            input.notifRef,
            notificationFields({
                ...base,
                matchStatus: "vinculada",
                dailyPaymentId,
                pendingId: pending.id,
            })
        );
        tx.update(pending.ref, {
            status: "matched",
            matchedNotificationId: input.dedupeId,
            candidates: [],
        });
        return { duplicate: false, matchStatus: "vinculada", dailyPaymentId }; // pragma: allowlist secret
    }

    if (decision.action === "duda") {
        const incoming = toCandidate({
            id: input.dedupeId,
            amount,
            payerName: input.parsed.payerName,
            securityCode: input.parsed.securityCode,
            postTime: input.postTime,
            wallet: input.wallet,
        });
        const extras = others
            .map((notification) => candidateFromNotification(notification))
            .filter((candidate): candidate is NonNullable<typeof candidate> => candidate != null);
        const all = mergeCandidates(extras, [incoming]);
        tx.set(input.notifRef, notificationFields({ ...base, matchStatus: "duda" }));
        for (const pending of matchedPendings) {
            const visible = all.filter((candidate) =>
                notificationInPendingWindow(pending, candidate.postTime)
            );
            tx.update(pending.ref, {
                status: "doubt",
                candidates: mergeCandidates(pending.candidates, visible),
            });
        }
        for (const notification of others) {
            if (notification.matchStatus === "libre") {
                tx.update(notification.ref, { matchStatus: "duda" });
            }
        }
        return { duplicate: false, matchStatus: "duda" }; // pragma: allowlist secret
    }

    tx.set(input.notifRef, notificationFields({ ...base, matchStatus: "libre" }));
    return { duplicate: false, matchStatus: "libre" }; // pragma: allowlist secret
}
