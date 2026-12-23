import { describe, expect, it } from 'vitest'
import { emitirComprobante } from '../../../src/server/emision/emitir.ts'
import { montarEscenario, peticion } from './ayudas-emision.ts'

describe('medio de pago al emitir', () => {
  it('guarda yape tal cual, sin convertirlo a billetera ni a otra categoría', async () => {
    const { almacen, contexto } = montarEscenario()
    const pedido = peticion({
      tipoDocumento: 'boleta',
      medioPago: { medio: 'yape', montoRecibido: 2_500 },
    })

    await emitirComprobante(contexto, pedido)

    const guardado = almacen.todosLosComprobantes()[0]
    expect(guardado?.medioPago?.medio).toBe('yape')
    expect(guardado?.medioPago?.medio).not.toBe('billetera')
    expect(guardado?.medioPago?.medio).not.toBe('digital')
  })

  it('guarda plin, transferencia y tarjeta con el mismo valor elegido', async () => {
    for (const medio of ['plin', 'transferencia', 'tarjeta'] as const) {
      const { almacen, contexto } = montarEscenario()
      await emitirComprobante(
        contexto,
        peticion({ medioPago: { medio, montoRecibido: 2_500 } }),
      )
      expect(almacen.todosLosComprobantes()[0]?.medioPago?.medio).toBe(medio)
    }
  })
})
