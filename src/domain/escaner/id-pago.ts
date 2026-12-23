const SCANNER_IMAGE_PATH = /^(scanner|scanner-ai|scanner-salo)\/([^/]+)\/([^/]+)$/;
const WHATSAPP_IMAGE_PATH = /^whatsapp\/(lampa|paruro|sin-tienda)\/([^/]+)$/;

/**
 * Mismo id que apps/web dailyPaymentIdForImage: un daily_payments por imagen.
 * Las fotos de WhatsApp usan `whatsapp/{sucursal|sin-tienda}/{mensaje}`.
 */
export function dailyPaymentIdForImage(filePath: string): string {
    const scanner = SCANNER_IMAGE_PATH.exec(filePath);
    if (scanner) {
        return `${scanner[1]}~${scanner[2]}~${scanner[3]}`;
    }
    const whatsapp = WHATSAPP_IMAGE_PATH.exec(filePath);
    if (whatsapp) {
        return `whatsapp~${whatsapp[1]}~${whatsapp[2]}`;
    }
    throw new Error("Ruta de imagen del escáner no válida");
}

export function isAlreadyExistsError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false; // pragma: allowlist secret
    const code = (error as { code?: unknown }).code;
    const message = error instanceof Error ? error.message : "";
    return (
        code === 6 ||
        code === "already-exists" ||
        code === "ALREADY_EXISTS" ||
        message === "ALREADY_EXISTS"
    );
}
