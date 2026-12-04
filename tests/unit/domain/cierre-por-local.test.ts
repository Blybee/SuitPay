import { describe, expect, it } from 'vitest'
import { cierrePorLocal } from '../../../src/domain/comprobantes/cierre-por-local.ts'

describe('cierre de caja por local', () => {
  it('separa Lampa, Paruro y el historial, y no suma anulados ni guías', () => {
    const cierre = cierrePorLocal([
      { estado: 'aceptado', tipoDocumento: 'boleta', total: 1000, local: 'lampa' },
      { estado: 'aceptado', tipoDocumento: 'factura', total: 2000, local: 'lampa' },
      {
        estado: 'aceptado',
        tipoDocumento: 'nota_venta',
        total: 500,
        local: 'lampa',
      },
      { estado: 'anulado', tipoDocumento: 'boleta', total: 9000, local: 'lampa' },
      { estado: 'aceptado', tipoDocumento: 'boleta', total: 4000, local: 'paruro' },
      { estado: 'aceptado', tipoDocumento: 'boleta', total: 700, local: null },
      { estado: 'aceptado', tipoDocumento: 'guia', total: 300, local: 'lampa' },
    ])

    expect(cierre.lampa).toEqual({
      boleta: 1000,
      factura: 2000,
      notaVenta: 500,
      total: 3500,
      cantidad: 3,
    })
    expect(cierre.paruro.total).toBe(4000)
    expect(cierre.paruro.boleta).toBe(4000)
    expect(cierre.sinLocal.total).toBe(700)
    expect(cierre.totalAmbosCentimos).toBe(7500)
  })
})
