import { describe, expect, it } from 'vitest'
import { emitirComprobante } from '../../../src/server/emision/emitir.ts'
import {
  CLIENTE_IDENTIFICADO,
  montarEscenario,
  peticion,
} from './ayudas-emision.ts'

/**
 * Una cotización de Paruro que emite un vendedor de Lampa sale con la serie
 * de Lampa. El creadoPor de la cotización está en el documento a propósito:
 * si la emisión pasa a reclamar el correlativo de ese uid, esta prueba falla.
 */
describe('emisión de una cotización creada en el otro local', () => {
  it('conserva la serie del emisor y no mueve el correlativo del creador', async () => {
    const lampa = 'vendedor-lampa'
    const paruro = 'vendedor-paruro'
    const { almacen, proveedor, contexto } = montarEscenario({ series: [] })

    almacen.sembrarSerie({
      id: `${lampa}__boleta`,
      serie: 'B0LA',
      tipoDocumento: 'boleta',
      vendedorId: lampa,
      numeroInicial: 1,
      ultimoNumero: 7,
      ultimoNumeroConfirmado: 7,
      activa: true,
    })
    almacen.sembrarSerie({
      id: `${paruro}__boleta`,
      serie: 'B0PA',
      tipoDocumento: 'boleta',
      vendedorId: paruro,
      numeroInicial: 1,
      ultimoNumero: 3,
      ultimoNumeroConfirmado: 3,
      activa: true,
    })
    almacen.sembrarCotizacion({
      id: 'cot-paruro',
      estado: 'pendiente',
      creadoPor: paruro,
    })

    const resultado = await emitirComprobante(
      { ...contexto, vendedorId: lampa, local: 'lampa' },
      peticion({
        tipoDocumento: 'boleta',
        cliente: CLIENTE_IDENTIFICADO,
        cotizacionId: 'cot-paruro',
      }),
    )

    expect(resultado.serie).toBe('B0LA')
    expect(resultado.numero).toBe(8)
    const emitido = almacen.todosLosComprobantes()[0]
    expect(emitido?.vendedorId).toBe(lampa)
    expect(emitido?.local).toBe('lampa')
    expect(emitido?.cotizacionId).toBe('cot-paruro')

    const serieLampa = await almacen.leerSerie(`${lampa}__boleta`)
    const serieParuro = await almacen.leerSerie(`${paruro}__boleta`)
    expect(serieLampa?.ultimoNumero).toBe(8)
    expect(serieParuro?.ultimoNumero).toBe(3)

    const llamada = proveedor.historial.find((cada) => cada.operacion === 'emitir')
    expect(llamada?.serie).toBe('B0LA')
    expect(llamada?.numero).toBe(8)
    expect(proveedor.documentoDe('B0LA', 8)).toBeDefined()
    expect(proveedor.documentoDe('B0PA', 4)).toBeUndefined()
  })
})
