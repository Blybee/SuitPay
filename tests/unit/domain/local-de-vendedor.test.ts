import { describe, expect, it } from 'vitest'
import { LOCALES_HISTORICOS } from '../../../src/domain/ventas-historicas/tipos.ts'
import {
  LOCALES,
  SERIE_NOTA_VENTA,
  camposDeOrigen,
  decisionDeBackfill,
  idDeSerieNotaVenta,
  localDeSerieNotaVenta,
  localDesdeNombre,
  resolverLocalDeVendedor,
  serieNotaVentaEsValida,
  vistaPorDefecto,
} from '../../../src/domain/locales/mapa.ts'
import type { SerieAsignadaParaLocal } from '../../../src/domain/locales/mapa.ts'

const LAMPA = { id: 'est-lampa', nombre: 'Sucursal Lampa' }
const PARURO = { id: 'est-paruro', nombre: 'Paruro' }

function serie(
  tipoDocumento: 'boleta' | 'factura',
  establecimientoId: string | null,
  extra: Partial<SerieAsignadaParaLocal> = {},
): SerieAsignadaParaLocal {
  return {
    tipoDocumento,
    establecimientoId,
    activa: true,
    ...extra,
  }
}

describe('mapa de local del vendedor', () => {
  it('usa los mismos locales que el historial de escritorio', () => {
    expect(LOCALES).toEqual(LOCALES_HISTORICOS)
  })

  it('un vendedor con boleta y factura en Lampa queda en Lampa', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [
        serie('boleta', LAMPA.id),
        serie('factura', LAMPA.id),
      ],
      establecimientos: [LAMPA, PARURO],
    })
    expect(resultado).toEqual({
      estado: 'local',
      local: 'lampa',
      establecimientoId: LAMPA.id,
    })
    expect(vistaPorDefecto(resultado)).toBe('lampa')
  })

  it('un vendedor solo con factura en Paruro queda en Paruro', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [serie('factura', PARURO.id)],
      establecimientos: [LAMPA, PARURO],
    })
    expect(resultado).toEqual({
      estado: 'local',
      local: 'paruro',
      establecimientoId: PARURO.id,
    })
  })

  it('boleta y factura en establecimientos distintos no eligen un local', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [
        serie('boleta', LAMPA.id, { local: 'lampa' }),
        serie('factura', PARURO.id, { local: 'paruro' }),
      ],
      establecimientos: [LAMPA, PARURO],
    })
    expect(resultado.estado).toBe('conflicto')
    if (resultado.estado !== 'conflicto') return
    expect(resultado.establecimientoIds).toEqual([LAMPA.id, PARURO.id])
    expect(vistaPorDefecto(resultado)).toBe('todas')
    expect(camposDeOrigen(resultado)).toBeNull()
  })

  it('el mismo establecimiento con locales guardados distintos tampoco elige', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [
        serie('boleta', LAMPA.id, { local: 'lampa' }),
        serie('factura', LAMPA.id, { local: 'paruro' }),
      ],
    })
    expect(resultado.estado).toBe('conflicto')
  })

  it('administrador y jefe no reciben el local de una serie de prueba', () => {
    const series = [serie('boleta', LAMPA.id), serie('factura', LAMPA.id)]
    for (const rol of ['administrador', 'jefe'] as const) {
      const resultado = resolverLocalDeVendedor({
        rol,
        series,
        establecimientos: [LAMPA, PARURO],
      })
      expect(resultado).toEqual({ estado: 'sin_emision' })
      expect(vistaPorDefecto(resultado)).toBe('todas')
      expect(camposDeOrigen(resultado)).toBeNull()
    }
  })

  it('un vendedor sin boleta ni factura no tiene local', () => {
    expect(
      resolverLocalDeVendedor({
        rol: 'vendedor',
        series: [
          {
            tipoDocumento: 'guia',
            establecimientoId: LAMPA.id,
            activa: true,
            local: 'lampa',
          },
        ],
        establecimientos: [LAMPA],
      }),
    ).toEqual({ estado: 'sin_serie' })
  })

  it('una serie desactivada no pisa el local de la serie vigente', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [
        serie('boleta', PARURO.id, { activa: !1 }),
        serie('boleta', LAMPA.id),
        serie('factura', LAMPA.id),
      ],
      establecimientos: [LAMPA, PARURO],
    })
    expect(resultado).toEqual({
      estado: 'local',
      local: 'lampa',
      establecimientoId: LAMPA.id,
    })
  })

  it('sin catálogo usa el local guardado en la serie', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [
        serie('boleta', LAMPA.id, { local: 'lampa' }),
        serie('factura', LAMPA.id, { local: 'lampa' }),
      ],
    })
    expect(resultado).toEqual({
      estado: 'local',
      local: 'lampa',
      establecimientoId: LAMPA.id,
    })
  })

  it('un establecimiento cuyo nombre no es un local queda desconocido', () => {
    const resultado = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [serie('boleta', 'est-demo')],
      establecimientos: [{ id: 'est-demo', nombre: 'Local demo' }],
    })
    expect(resultado).toEqual({
      estado: 'desconocido',
      establecimientoId: 'est-demo',
    })
  })

  it('el nombre tiene que ser la palabra del local', () => {
    expect(localDesdeNombre('Sucursal Lampa')).toBe('lampa')
    expect(localDesdeNombre('Jr. Paruro 123')).toBe('paruro')
    expect(localDesdeNombre('Lampazo industrial')).toBeNull()
    expect(localDesdeNombre('Lampa y Paruro')).toBeNull()
  })
})

describe('series de nota de venta por local', () => {
  it('NVL y NVP no se pisan ni parecen serie de SUNAT', () => {
    expect(SERIE_NOTA_VENTA.lampa).toBe('NVL')
    expect(SERIE_NOTA_VENTA.paruro).toBe('NVP')
    expect(SERIE_NOTA_VENTA.lampa).not.toBe(SERIE_NOTA_VENTA.paruro)
    expect(idDeSerieNotaVenta('lampa')).toBe('lampa__nota_venta')
    expect(idDeSerieNotaVenta('paruro')).toBe('paruro__nota_venta')
    expect(idDeSerieNotaVenta('lampa')).not.toBe('compartida__nota_venta')
    expect(localDeSerieNotaVenta('NVL')).toBe('lampa')
    expect(localDeSerieNotaVenta('nvp')).toBe('paruro')
    expect(localDeSerieNotaVenta('')).toBeNull()
    expect(localDeSerieNotaVenta('B001')).toBeNull()
    expect(serieNotaVentaEsValida('NVL')).toBe(true)
    expect(serieNotaVentaEsValida('')).toBe(true)
    expect(serieNotaVentaEsValida('B001')).not.toBe(true)
    expect(serieNotaVentaEsValida('F001')).not.toBe(true)
  })
})

describe('backfill del local de una cotización', () => {
  const creadorLampa = resolverLocalDeVendedor({
    rol: 'vendedor',
    series: [serie('boleta', LAMPA.id)],
    establecimientos: [LAMPA],
  })

  it('escribe el local del creador en una pendiente sin local', () => {
    expect(
      decisionDeBackfill({
        estado: 'pendiente',
        localActual: undefined,
        resultadoCreador: creadorLampa,
      }),
    ).toEqual({
      accion: 'escribir',
      local: 'lampa',
      establecimientoId: LAMPA.id,
    })
  })

  it('no reescribe una cotización que ya tiene local', () => {
    expect(
      decisionDeBackfill({
        estado: 'pendiente',
        localActual: 'paruro',
        resultadoCreador: creadorLampa,
      }),
    ).toEqual({ accion: 'omitir', motivo: 'ya_tiene_local' })
  })

  it('no toca una cotización que ya no está pendiente', () => {
    expect(
      decisionDeBackfill({
        estado: 'convertida',
        localActual: null,
        resultadoCreador: creadorLampa,
      }),
    ).toEqual({ accion: 'omitir', motivo: 'no_pendiente' })
  })

  it('no inventa local si el creador tiene las series partidas', () => {
    const conflicto = resolverLocalDeVendedor({
      rol: 'vendedor',
      series: [serie('boleta', LAMPA.id), serie('factura', PARURO.id)],
      establecimientos: [LAMPA, PARURO],
    })
    expect(
      decisionDeBackfill({
        estado: 'pendiente',
        localActual: null,
        resultadoCreador: conflicto,
      }),
    ).toEqual({ accion: 'omitir', motivo: 'conflicto' })
  })
})
