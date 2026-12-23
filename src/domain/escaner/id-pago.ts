const SCANNER_IMAGE_PATH = /^(scanner|scanner-ai|scanner-salo)\/([^/]+)\/([^/]+)$/;

/**
 * Mismo id que apps/web dailyPaymentIdForImage: un daily_payments por imagen.
 */
export function dailyPaymentIdForImage(filePath: string): string {
    const match = SCANNER_IMAGE_PATH.exec(filePath);
    if (!match) {
        throw new Error("Ruta de imagen del escáner no válida");
    }
    return `${match[1]}~${match[2]}~${match[3]}`;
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
