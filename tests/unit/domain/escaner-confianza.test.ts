import { describe, expect, it } from 'vitest'
import { porcentajeDeConfianza } from '#/domain/escaner/confianza.ts'
import { documentoDesdeTextoOcr } from '#/domain/escaner/documento-ocr.ts'
import { normalizarResultadoGemini } from '#/domain/escaner/gemini-pago.ts'

describe('porcentaje de confianza', () => {
  it('pasa una fracción 0.99 a 99 y deja 91 en 91', () => {
    expect(porcentajeDeConfianza(0.99)).toBe(99)
    expect(porcentajeDeConfianza(91)).toBe(91)
  })
})

describe('escritores de confianza', () => {
  it('el OCR guarda la confianza en 0–100, no como fracción', () => {
    const documento = documentoDesdeTextoOcr({
      texto: 'Yapeaste S/ 25.50\nNúmero de operación: 01234567\n10:15',
      imageUrl: 'gs://demo/cobro.jpg',
      userId: 'cajero-demo',
    })
    expect(documento?.confidence).toBe(67)
    expect(documento?.confidence).toBeGreaterThan(1)
  })

  it('la IA con monto, código, hora y destinatario guarda 100, no 1', () => {
    const resultado = normalizarResultadoGemini({
      amount: 25.5,
      paymentMethod: 'yape',
      transactionCode: '01234567',
      paymentTime: '10:15',
      destinatario: 'Distribuidora Salomon Pacifico',
      destinatarioIdentificado: true, // pragma: allowlist secret
      rawText: 'Yape',
    })
    expect(resultado.confidence).toBe(100)
  })
})
