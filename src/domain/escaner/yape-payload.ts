/**
 * Adapta el cuerpo del ingest (después de autenticar el dispositivo) a un
 * solo shape interno.
 *
 * Contrato documentado, que se sigue aceptando:
 *   { "type": "heartbeat", "deviceId" }
 *   { "type": "notification", "deviceId",
 *     "notification": { "key", "title", "text", "bigText", "postTime" } }
 *
 * Contrato que ya envía el APK instalado (salosuit-android-listener,
 * IngestPayload.kt), plano y con otro type:
 *   { "type": "yape_notification", "deviceId", "title", "text", "bigText",
 *     "postTime", "notificationKey", "packageName", "parsed",
 *     "schemaVersion", "sentAt" }
 *   notificationKey se mapea a key. parsed, schemaVersion y sentAt no
 *   entran al matcher: el texto se vuelve a interpretar aquí.
 *   packageName llega en la raíz (el APK no lo mete en `notification`).
 *   Solo com.bbva.GEMA.global es billetera bbva; vacío, Yape u otro
 *   paquete quedan en yape (APK actual y documentos viejos). parsed.wallet
 *   se ignora.
 *
 * Seguimiento (no bloquea el APK en producción): el listener debería pasar
 * a enviar type "notification" con el objeto anidado. Hasta ese cambio el
 * ingest tiene que entender los dos contratos.
 */

const TITLE_MAX = 300;
const TEXT_MAX = 2000;
const BIG_TEXT_MAX = 4000;
const KEY_MAX = 300;
const PACKAGE_MAX = 200;

/** Paquete de BBVA Empresas en Play Store. */
export const BBVA_EMPRESAS_PACKAGE = "com.bbva.GEMA.global";

export type IngestWallet = "yape" | "bbva";

export interface NormalizedYapeNotification {
    key: string;
    title: string;
    text: string;
    bigText: string;
    postTime: number;
}

export type NormalizedIngestPayload =
    | { type: "heartbeat" }
    | {
          type: "notification";
          notification: NormalizedYapeNotification;
          packageName: string;
          wallet: IngestWallet;
      }
    | { type: "invalid-type" | "invalid-notification" | "invalid-post-time" };

/**
 * Vacío, el paquete de Yape o cualquier otro paquete → yape.
 * Solo el paquete de BBVA Empresas selecciona el parser bbva.
 */
export function walletFromPackageName(packageName: string): IngestWallet {
    return packageName === BBVA_EMPRESAS_PACKAGE ? "bbva" : "yape";
}

function clip(value: unknown, max: number): string {
    if (typeof value !== "string") return "";
    return value.slice(0, max);
}

function isNoteObject(value: unknown): value is Record<string, unknown> {
    return value != null && typeof value === "object";
}

function finitePostTime(value: unknown): number | null {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return value;
}

/** title + text + postTime en la raíz, como manda el APK. */
function hasFlatNotification(body: Record<string, unknown>): boolean {
    return typeof body.title === "string"
        && typeof body.text === "string"
        && finitePostTime(body.postTime) != null;
}

function readKey(source: Record<string, unknown>): string {
    const fromAndroid = clip(source.notificationKey, KEY_MAX);
    if (fromAndroid.length > 0) return fromAndroid;
    return clip(source.key, KEY_MAX);
}

function readPackageName(body: Record<string, unknown>): string {
    return clip(body.packageName, PACKAGE_MAX).trim();
}

function readNotification(
    body: Record<string, unknown>,
    source: Record<string, unknown>
): NormalizedIngestPayload {
    const postTime = finitePostTime(source.postTime);
    if (postTime == null) {
        return { type: "invalid-post-time" };
    }
    const packageName = readPackageName(body);
    return {
        type: "notification",
        packageName,
        wallet: walletFromPackageName(packageName),
        notification: {
            key: readKey(source),
            title: clip(source.title, TITLE_MAX),
            text: clip(source.text, TEXT_MAX),
            bigText: clip(source.bigText, BIG_TEXT_MAX),
            postTime,
        },
    };
}

export function normalizeIngestPayload(body: Record<string, unknown>): NormalizedIngestPayload {
    if (body.type === "heartbeat") {
        return { type: "heartbeat" };
    }

    if (body.type === "notification") {
        if (isNoteObject(body.notification)) {
            return readNotification(body, body.notification);
        }
        if (hasFlatNotification(body)) {
            return readNotification(body, body);
        }
        return { type: "invalid-notification" };
    }

    // APK instalado: type "yape_notification" y campos en la raíz.
    if (body.type === "yape_notification") {
        if (isNoteObject(body.notification) && !hasFlatNotification(body)) {
            return readNotification(body, body.notification);
        }
        return readNotification(body, body);
    }

    // Type ausente u otro, pero el aviso plano sí está.
    if (!isNoteObject(body.notification) && hasFlatNotification(body)) {
        return readNotification(body, body);
    }

    return { type: "invalid-type" };
}
