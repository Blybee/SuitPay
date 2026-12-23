/**
 * Monto que sí es un pago. 0, NaN, Infinity y negativos quedan como
 * "no reconocido": el parser compartido sigue devolviendo 0 por defecto
 * y el scanner público no usa esta función.
 */
export function isRecognizedAmount(amount: number): boolean {
    return Number.isFinite(amount) && amount > 0;
}
