import { describe, expect, it } from 'vitest'
import {
  ventasDelDiaDeSucursal,
  ventasDelDiaDeSucursalEnSoles,
} from '../../../src/domain/comprobantes/cierre-por-local.ts'
import {
  aplicarDictadoDeCierre,
  ventasAlAbrirCierre,
} from '../../../src/domain/escaner/cierre-caja.ts'

const DIA = '2026-12-23'
const MANANA_LIMA = new Date('2026-12-23T15:00:00.000Z')
const NOCHE_LIMA = new Date('2026-12-24T04:30:00.000Z')
const DIA_SIGUIENTE_LIMA = new Date('2026-12-24T05:30:00.000Z')

const comprobantes = [
  {
    estado: 'aceptado',
    tipoDocumento: 'boleta',
    total: 1250,
    local: 'lampa' as const,
    emitidoEn: MANANA_LIMA,
  },
  {
    estado: 'aceptado',
    tipoDocumento: 'factura',
    total: 3400,
    local: 'lampa' as const,
    emitidoEn: NOCHE_LIMA,
  },
  {
    estado: 'enviado',
    tipoDocumento: 'nota_venta',
    total: 800,
    local: 'lampa' as const,
    emitidoEn: MANANA_LIMA,
  },
  {
    estado: 'aceptado',
    tipoDocumento: 'boleta',
    total: 9900,
    local: 'paruro' as const,
    emitidoEn: MANANA_LIMA,
  },
  {
    estado: 'anulado',
    tipoDocumento: 'boleta',
    total: 5000,
    local: 'lampa' as const,
    emitidoEn: MANANA_LIMA,
  },
  {
    estado: 'aceptado',
    tipoDocumento: 'guia',
    total: 2200,
    local: 'lampa' as const,
    emitidoEn: MANANA_LIMA,
  },
  {
    estado: 'aceptado',
    tipoDocumento: 'boleta',
    total: 1111,
    local: 'lampa' as const,
    emitidoEn: DIA_SIGUIENTE_LIMA,
  },
  {
    estado: 'aceptado',
    tipoDocumento: 'nota_credito',
    total: 250,
    local: 'lampa' as const,
    emitidoEn: MANANA_LIMA,
  },
]

describe('ventas del día para el cierre de caja', () => {
  it('suma solo Lampa y deja fuera Paruro', () => {
    const lampa = ventasDelDiaDeSucursal(comprobantes, 'lampa', DIA)
    const paruro = ventasDelDiaDeSucursal(comprobantes, 'paruro', DIA)
    expect(lampa).toBe(1250 + 3400 + 800 - 250)
    expect(paruro).toBe(9900)
    expect(lampa).not.toBe(lampa + paruro)
  })

  it('no suma un comprobante anulado de Lampa', () => {
    const conAnulado = ventasDelDiaDeSucursal(comprobantes, 'lampa', DIA)
    const sinAnulado = ventasDelDiaDeSucursal(
      comprobantes.filter((cada) => cada.estado !== 'anulado'),
      'lampa',
      DIA,
    )
    expect(conAnulado).toBe(sinAnulado)
    expect(conAnulado).not.toBe(sinAnulado + 5000)
  })

  it('no suma una guía de remisión', () => {
    const conGuia = ventasDelDiaDeSucursal(comprobantes, 'lampa', DIA)
    const sinGuia = ventasDelDiaDeSucursal(
      comprobantes.filter((cada) => cada.tipoDocumento !== 'guia'),
      'lampa',
      DIA,
    )
    expect(conGuia).toBe(sinGuia)
    expect(conGuia).not.toBe(sinGuia + 2200)
  })

  it('usa el día de Lima: la noche del 23 entra y la madrugada del 24 no', () => {
    expect(ventasDelDiaDeSucursal(comprobantes, 'lampa', DIA)).toBe(5200)
    expect(
      ventasDelDiaDeSucursal(
        comprobantes.filter((cada) => cada.emitidoEn !== NOCHE_LIMA),
        'lampa',
        DIA,
      ),
    ).toBe(5200 - 3400)
  })

  it('entrega el total en soles para el campo Ventas', () => {
    expect(ventasDelDiaDeSucursalEnSoles(comprobantes, 'lampa', DIA)).toBe(52)
  })
})

describe('apertura y dictado del cierre', () => {
  it('si ya hay cierre guardado, no lo pisa con el total del sistema', () => {
    expect(ventasAlAbrirCierre({ guardado: 18.5, sistema: 52 })).toBe(18.5)
    expect(ventasAlAbrirCierre({ guardado: null, sistema: 52 })).toBe(52)
  })

  it('el dictado no reemplaza Ventas y sí actualiza caja, efectivo y gastos', () => {
    const despues = aplicarDictadoDeCierre(
      { ventas: 52, caja: 10, efectivoDia: 0, gastos: [] },
      {
        ventas: 999,
        caja: 30,
        efectivoDia: 40,
        gastos: [{ descripcion: 'agua', monto: 5 }],
      },
    )
    expect(despues.ventas).toBe(52)
    expect(despues.ventas).not.toBe(999)
    expect(despues.caja).toBe(30)
    expect(despues.efectivoDia).toBe(40)
    expect(despues.gastos).toEqual([{ descripcion: 'agua', monto: 5 }])
  })
})
