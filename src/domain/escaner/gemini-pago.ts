import type { PaymentMethod } from './parsear-pago.ts'
import { porcentajeDeConfianza } from './confianza.ts'
import { isRecognizedAmount } from './monto.ts'

export const METODOS_DE_PAGO: readonly PaymentMethod[] = [
  'yape',
  'plin',
  'lemon',
  'bcp',
  'nacion',
  'interbank',
  'bbva',
  'pos',
  'other',
]

export interface ResultadoGeminiPago {
  readonly amount: number
  readonly paymentMethod: PaymentMethod
  readonly transactionCode: string
  readonly paymentTime: string
  readonly destinatario: string
  readonly destinatarioIdentificado: boolean
  readonly confidence: number
  readonly rawText: string
}

export const PROMPT_IMAGEN_PAGO = `
Analiza esta captura de pantalla o foto de un comprobante de pago peruano (Yape, Plin, BCP, Interbank, BBVA, Banco de la Nación, Lemon, POS/Culqi, u otro).
Devuelve SOLO JSON con los datos del comprobante.

Reglas:
- "amount": monto transferido en soles (número, sin símbolo S/). Si no se ve claro, 0.
- "paymentMethod": uno de: yape, plin, lemon, bcp, nacion, interbank, bbva, pos, other.
- "transactionCode": código de operación / nro. de operación / ID. Si no aparece, "".
- "paymentTime": hora del pago en formato HH:mm (24h). Si no aparece, "".
- "destinatario": nombre o cuenta de QUIÉN RECIBIÓ el dinero, tal cual se ve en la captura (sin inventar ni normalizar).
- "destinatarioIdentificado": true solo si el destinatario corresponde a "Distribuidora Salomon Pacifico" (acepta variantes ruidosas). Si no hay match claro, no.
- "rawText": texto relevante leído del comprobante (resumen breve).
- NO inventes montos ni códigos. Si dudoso, usa amount 0.
`.trim()

export const SCHEMA_IMAGEN_PAGO = {
  type: 'OBJECT',
  properties: {
    amount: { type: 'NUMBER' },
    paymentMethod: { type: 'STRING', enum: [...METODOS_DE_PAGO] },
    transactionCode: { type: 'STRING' },
    paymentTime: { type: 'STRING' },
    destinatario: { type: 'STRING' },
    destinatarioIdentificado: { type: 'BOOLEAN' },
    rawText: { type: 'STRING' },
  },
  required: [
    'amount',
    'paymentMethod',
    'transactionCode',
    'paymentTime',
    'destinatario',
    'destinatarioIdentificado',
    'rawText',
  ],
}

function metodoDePago(valor: unknown): PaymentMethod {
  const crudo = String(valor ?? '')
    .toLowerCase()
    .trim()
  return (METODOS_DE_PAGO as readonly string[]).includes(crudo)
    ? (crudo as PaymentMethod)
    : 'other'
}

export function normalizarResultadoGemini(valor: unknown): ResultadoGeminiPago {
  const datos =
    valor && typeof valor === 'object' ? (valor as Record<string, unknown>) : {}
  const amount = Number(datos.amount) || 0
  const transactionCode = String(datos.transactionCode ?? '').trim()
  const paymentTime = String(datos.paymentTime ?? '').trim()
  const destinatario = String(datos.destinatario ?? '').trim()
  const destinatarioIdentificado = datos.destinatarioIdentificado === true
  let aciertos = 0
  if (isRecognizedAmount(amount)) aciertos += 1
  if (transactionCode) aciertos += 1
  if (paymentTime) aciertos += 1
  if (destinatarioIdentificado) aciertos += 1
  return {
    amount,
    paymentMethod: metodoDePago(datos.paymentMethod),
    transactionCode,
    paymentTime,
    destinatario,
    destinatarioIdentificado,
    confidence: porcentajeDeConfianza(Math.round((aciertos / 4) * 100)),
    rawText: String(datos.rawText ?? '').trim(),
  }
}
