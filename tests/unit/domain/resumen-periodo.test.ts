import { describe, expect, it } from 'vitest'
import {
  limitesDelMesEnLima,
  mesEnLima,
  periodoEstaCerrado,
} from '../../../src/domain/comprobantes/periodo-lima.ts'
import { resumirPeriodo } from '../../../src/domain/comprobantes/resumen-periodo.ts'
import type { FilaDeVenta } from '../../../src/domain/comprobantes/resumen-periodo.ts'
import { esquemaDeResumenDeVentas } from '../../../src/mcp/herramientas/resumen-ventas.ts'

function fila(
  parcial: Partial<FilaDeVenta> & Pick<FilaDeVenta, 'total'>,
): FilaDeVenta {
  return {
    tipoDocumento: 'boleta',
    estado: 'aceptado',
    vendedorId: 'vend',
    cliente: null,
    anulacion: null,
    lineas: [],
    local: null,
    ...parcial,
  }
}

describe('resumen de un periodo', () => {
  it('redondea el ticket y no trunca', () => {
    const resumen = resumirPeriodo(
      [fila({ total: 100 }), fila({ total: 101 })],
      '2020-11',
    )
    expect(resumen.totalCentimos).toBe(201)
    expect(resumen.cantidad).toBe(2)
    expect(resumen.ticketPromedioCentimos).toBe(101)
  })

  it('deja fuera el indeterminado, el anulado, el rechazado, el interno, la guía y la anulación', () => {
    const resumen = resumirPeriodo(
      [
        fila({ tipoDocumento: 'nota_venta', total: 100 }),
        fila({ estado: 'indeterminado', total: 50 }),
        fila({ estado: 'anulado', total: 400 }),
        fila({ estado: 'rechazado', total: 1600 }),
        fila({
          tipoDocumento: 'interno_contingencia',
          estado: 'indeterminado',
          total: 800,
        }),
        fila({ tipoDocumento: 'guia', estado: 'indeterminado', total: 3200 }),
        fila({
          estado: 'aceptado',
          total: 70,
          anulacion: { motivo: 'error' },
        }),
      ],
      '2020-11',
    )
    expect(resumen.totalCentimos).toBe(100)
    expect(resumen.cantidad).toBe(1)
    expect(resumen.ventasSinResolver).toBe(1)
    expect(resumen.porTipo).toEqual([
      { tipo: 'boleta', totalCentimos: 0, cantidad: 0 },
      { tipo: 'factura', totalCentimos: 0, cantidad: 0 },
      { tipo: 'nota_venta', totalCentimos: 100, cantidad: 1 },
    ])
  })

  it('conserva documento y razón social en el top de clientes', () => {
    const resumen = resumirPeriodo(
      [
        fila({
          total: 200,
          cliente: { numeroDocumento: '20100000001', denominacion: 'ACME' },
        }),
      ],
      '2020-11',
    )
    expect(resumen.topClientes[0]).toEqual({
      numeroDocumento: '20100000001',
      denominacion: 'ACME',
      totalCentimos: 200,
      cantidad: 1,
    })
  })
})

describe('mes civil de Lima', () => {
  it('cierra el mes a las 05:00 UTC, no a la medianoche UTC', () => {
    const { desde, hastaExclusivo } = limitesDelMesEnLima('2020-11')
    expect(desde.toISOString()).toBe('2020-11-01T05:00:00.000Z')
    expect(hastaExclusivo.toISOString()).toBe('2020-12-01T05:00:00.000Z')
    expect(mesEnLima(new Date('2020-12-01T04:30:00.000Z'))).toBe('2020-11')
    expect(mesEnLima(new Date('2020-12-01T05:30:00.000Z'))).toBe('2020-12')
    expect(
      periodoEstaCerrado('2020-11', new Date('2026-11-18T15:00:00.000Z')),
    ).toBe(true)
    expect(
      periodoEstaCerrado('2026-11', new Date('2026-11-18T15:00:00.000Z')),
    ).toBe(false)
  })
})

describe('desglose por local', () => {
  const filas = [
    fila({ total: 100, local: 'lampa' }),
    fila({ total: 40, local: 'paruro' }),
    fila({ total: 10, local: null }),
  ]

  it('suma el mes completo y deja el historial fuera del total de ambos', () => {
    const resumen = resumirPeriodo(filas, '2020-11')
    expect(resumen.totalCentimos).toBe(150)
    expect(resumen.porLocal.lampa.totalCentimos).toBe(100)
    expect(resumen.porLocal.paruro.totalCentimos).toBe(40)
    expect(resumen.sinLocal.totalCentimos).toBe(10)
    expect(resumen.totalAmbosLocalesCentimos).toBe(140)
  })

  it('un filtro de Lampa cambia el titular y conserva el desglose del mes', () => {
    const resumen = resumirPeriodo(filas, '2020-11', 'lampa')
    expect(resumen.totalCentimos).toBe(100)
    expect(resumen.cantidad).toBe(1)
    expect(resumen.porTipo.find((puesto) => puesto.tipo === 'boleta')).toEqual({
      tipo: 'boleta',
      totalCentimos: 100,
      cantidad: 1,
    })
    expect(resumen.porLocal.paruro.totalCentimos).toBe(40)
    expect(resumen.totalAmbosLocalesCentimos).toBe(140)
    expect(resumen.sinLocal.totalCentimos).toBe(10)
  })
})

describe('esquema de resumen_ventas', () => {
  it('rechaza un mes imposible y una clave de más', () => {
    expect(
      esquemaDeResumenDeVentas.safeParse({ periodo: '2020-11' }).success,
    ).toBe(true)
    expect(
      esquemaDeResumenDeVentas.safeParse({ periodo: '2020-11', local: 'lampa' })
        .success,
    ).toBe(true)
    expect(
      esquemaDeResumenDeVentas.safeParse({ periodo: '2020-11', local: 'lima' })
        .success,
    ).not.toBe(true)
    expect(
      esquemaDeResumenDeVentas.safeParse({ periodo: '2020-13' }).success,
    ).toBe(false)
    expect(
      esquemaDeResumenDeVentas.safeParse({ periodo: '2020-11', extra: 1 })
        .success,
    ).toBe(false)
  })
})
