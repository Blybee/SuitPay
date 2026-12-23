import { describe, expect, it } from 'vitest'
import { shouldEnqueueOcrVerification } from '#/domain/escaner/yape-match.ts'
import {
  inicioDeSemanaDeCierre,
  totalesDeCierre,
} from '#/domain/escaner/cierre-caja.ts'
import {
  dictadoDeCierreVacio,
  normalizarAudioDeCierre,
} from '#/domain/escaner/gemini-cierre.ts'

describe('verificación automática de un cobro leído', () => {
  it('un Yape o BBVA leído por IA con monto abre la misma espera que el OCR', () => {
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ai',
        paymentMethod: 'yape',
        amount: 25.5,
      }),
    ).toBe(true) // pragma: allowlist secret
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ai',
        paymentMethod: 'bbva',
        amount: 10,
      }),
    ).toBe(true) // pragma: allowlist secret
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ocr',
        paymentMethod: 'yape',
        amount: 25.5,
      }),
    ).toBe(true) // pragma: allowlist secret
  })

  it('un pago IA que no es Yape ni BBVA, o sin monto, no abre la espera', () => {
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ai',
        paymentMethod: 'plin',
        amount: 25.5,
      }),
    ).toBe(false) // pragma: allowlist secret
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ai',
        paymentMethod: 'yape',
        amount: 0,
      }),
    ).toBe(false) // pragma: allowlist secret
    expect(
      shouldEnqueueOcrVerification({
        mode: 'ocr',
        paymentMethod: 'bcp',
        amount: 40,
      }),
    ).toBe(false) // pragma: allowlist secret
    expect(
      shouldEnqueueOcrVerification({
        mode: 'manual',
        paymentMethod: 'yape',
        amount: 25.5,
      }),
    ).toBe(false) // pragma: allowlist secret
  })
})

describe('cierre de caja semanal', () => {
  it('el lunes de un domingo cae en la semana que termina ese día', () => {
    expect(inicioDeSemanaDeCierre('2026-12-23')).toBe('2026-12-21')
    expect(inicioDeSemanaDeCierre('2026-12-21')).toBe('2026-12-21')
    expect(inicioDeSemanaDeCierre('2026-12-27')).toBe('2026-12-21')
  })

  it('el resultado resta gastos y suma transferencias, efectivo y pendientes', () => {
    const totales = totalesDeCierre(
      {
        ventas: 500,
        caja: 100,
        gastos: [{ descripcion: 'bolsas', monto: 20 }],
        efectivoDia: 80,
        pagosPendientes: [{ cliente: 'Ana', deuda: 15 }],
      },
      195.5,
    )
    expect(totales.total1).toBe(600)
    expect(totales.total2).toBe(580)
    expect(totales.total3).toBe(290.5)
    expect(totales.resultado).toBe(-289.5)
  })
})

describe('dictado de cierre', () => {
  it('un JSON vacío no se toma como cierre dictado', () => {
    const vacio = normalizarAudioDeCierre({
      ventas: 0,
      caja: 0,
      gastos: [],
      efectivoDia: 0,
    })
    expect(dictadoDeCierreVacio(vacio)).toBe(true) // pragma: allowlist secret
    const conVenta = normalizarAudioDeCierre({
      ventas: 120,
      caja: 0,
      gastos: [],
      efectivoDia: 0,
    })
    expect(dictadoDeCierreVacio(conVenta)).toBe(false) // pragma: allowlist secret
  })
})
