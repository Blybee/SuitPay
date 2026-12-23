import { getPeruDateString, parsePaymentData } from './parsear-pago.ts'
import { isRecognizedAmount } from './monto.ts'
import { porcentajeDeConfianza } from './confianza.ts'
import type { SucursalDeCaja } from './sucursal.ts'

export interface DocumentoOcr {
  readonly imageUrl: string
  readonly amount: number
  readonly paymentMethod: string
  readonly transactionCode: string
  readonly paymentTime: string
  readonly ocrRawText: string
  readonly confidence: number
  readonly paymentDate: string
  readonly source: 'ocr'
  readonly userId: string
  readonly sucursal?: SucursalDeCaja
  readonly ocrEngine?: 'salo'
}

/**
 * Texto OCR → documento de cobro. Sin `expiresAt`: el cobro se conserva
 * para conciliación bancaria.
 */
export function documentoDesdeTextoOcr(entrada: {
  readonly texto: string
  readonly imageUrl: string
  readonly userId: string
  readonly sucursal?: SucursalDeCaja
  readonly ocrEngine?: 'salo'
}): DocumentoOcr | null {
  const parsed = parsePaymentData(entrada.texto)
  if (!isRecognizedAmount(parsed.amount)) return null
  return {
    imageUrl: entrada.imageUrl,
    amount: parsed.amount,
    paymentMethod: parsed.paymentMethod,
    transactionCode: parsed.transactionCode,
    paymentTime: parsed.paymentTime,
    ocrRawText: entrada.texto,
    confidence: porcentajeDeConfianza(parsed.confidence),
    paymentDate: getPeruDateString(),
    source: 'ocr',
    userId: entrada.userId,
    ...(entrada.sucursal !== undefined ? { sucursal: entrada.sucursal } : {}),
    ...(entrada.ocrEngine === 'salo' ? { ocrEngine: 'salo' as const } : {}),
  }
}
