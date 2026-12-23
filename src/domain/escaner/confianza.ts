/**
 * Porcentaje entero de confianza de un cobro.
 *
 * OCR, IA y Yape de SuitPay escriben 0–100. Un dato guardado también puede
 * llegar en 0–1 (siembra o un cobro viejo). Esas dos escalas se distinguen así:
 * un valor mayor que 0 y menor o igual que 1 es fracción y se pasa a 0–100;
 * un valor mayor que 1 ya es porcentaje y se deja. El 1 se lee como 100 %,
 * porque ningún escritor de SuitPay guarda 1 como «1 %»: el OCR salta de 0 a
 * 33 y la IA de 0 a 25.
 */
export function porcentajeDeConfianza(valor: number): number {
  if (!Number.isFinite(valor) || valor <= 0) return 0
  const porcentaje = valor <= 1 ? valor * 100 : valor
  return Math.min(100, Math.round(porcentaje))
}
