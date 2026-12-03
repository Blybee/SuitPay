import { describe, expect, it } from 'vitest'
import {
  HOLGURA_DE_CENTIMO_POR_LINEA_PARTIDA,
  partirPedido,
  repartirCantidades,
} from '#/domain/pedido/partir.ts'
import type { RepartoDeLinea } from '#/domain/pedido/partir.ts'
import { calcularTotal } from '#/domain/totales/calculo.ts'
import type { LineaDePedido } from '#/domain/totales/calculo.ts'

function linea(
  codigo: string,
  cantidad: number,
  precio: number,
  extra: Partial<LineaDePedido> = {},
): LineaDePedido {
  return {
    codigo,
    descripcion: codigo,
    unidad: 'NIU',
    cantidad,
    precio,
    ...extra,
  }
}

function miles(cantidad: number): number {
  return Math.round(cantidad * 1000)
}

function todo(
  lineas: readonly LineaDePedido[],
  seQueda: number,
): RepartoDeLinea[] {
  return lineas.map((cada) => ({ codigo: cada.codigo, seQueda }))
}

describe('partirPedido', () => {
  it('mueve líneas enteras y conserva cantidad, precio y total', () => {
    const origen = [
      linea('CODO', 10, 180),
      linea('TUBO', 4, 1_250),
      linea('PEGA', 2, 850, { textoOriginal: 'pegamento' }),
    ]
    const foto = structuredClone(origen)

    const resultado = partirPedido(origen, [
      { codigo: 'CODO', seQueda: 10 },
      { codigo: 'TUBO', seQueda: 0 },
      { codigo: 'PEGA', seQueda: 2 },
    ])

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.propias.map((cada) => cada.codigo)).toEqual([
      'CODO',
      'PEGA',
    ])
    expect(resultado.ajenas.map((cada) => cada.codigo)).toEqual(['TUBO'])
    expect(resultado.propias[0]).not.toBe(origen[0])
    expect(resultado.ajenas[0]?.precio).toBe(1_250)
    expect(resultado.propias[1]?.textoOriginal).toBe('pegamento')
    expect(
      calcularTotal(resultado.propias) + calcularTotal(resultado.ajenas),
    ).toBe(calcularTotal(origen))
    expect(origen).toEqual(foto)
  })

  it('parte una cantidad y las dos mitades suman las milésimas originales', () => {
    const origen = [linea('CODO', 10, 180), linea('TEE', 1, 90)]
    const resultado = partirPedido(origen, [
      { codigo: 'CODO', seQueda: 3 },
      { codigo: 'TEE', seQueda: 0 },
    ])

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    const propia = resultado.propias.find((cada) => cada.codigo === 'CODO')
    const ajena = resultado.ajenas.find((cada) => cada.codigo === 'CODO')
    expect(propia?.cantidad).toBe(3)
    expect(ajena?.cantidad).toBe(7)
    expect(propia?.precio).toBe(180)
    expect(ajena?.precio).toBe(180)
    expect(miles(propia?.cantidad ?? 0) + miles(ajena?.cantidad ?? 0)).toBe(
      10_000,
    )
    expect(resultado.ajenas.map((cada) => cada.codigo)).toEqual(['CODO', 'TEE'])
  })

  it('conserva tres decimales al partir un metro', () => {
    const origen = [linea('MANGUERA', 1.5, 400), linea('ABRA', 1, 50)]
    const resultado = partirPedido(origen, [
      { codigo: 'MANGUERA', seQueda: 0.333 },
      { codigo: 'ABRA', seQueda: 1 },
    ])

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    const propia = resultado.propias[0]
    const ajena = resultado.ajenas[0]
    expect(propia?.cantidad).toBe(0.333)
    expect(ajena?.cantidad).toBe(1.167)
    expect(miles(propia?.cantidad ?? 0) + miles(ajena?.cantidad ?? 0)).toBe(
      miles(1.5),
    )
  })

  it('no esconde el céntimo cuando las dos mitades redondean .5 hacia arriba', () => {
    // 1 × 5 céntimos = 5. Cada mitad es 0,5 × 5 = 2,5, y Math.round(2,5) = 3.
    // 3 + 3 = 6. El total de las mitades queda 1 céntimo por encima. La
    // cantidad pedida y el precio siguen iguales: no se reparte el céntimo.
    const origen = [linea('MEDIA', 1, 5), linea('ANCLA', 2, 100)]
    const resultado = partirPedido(origen, [
      { codigo: 'MEDIA', seQueda: 0.5 },
      { codigo: 'ANCLA', seQueda: 2 },
    ])

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    const descuadre =
      calcularTotal(resultado.propias) +
      calcularTotal(resultado.ajenas) -
      calcularTotal(origen)
    expect(descuadre).toBe(HOLGURA_DE_CENTIMO_POR_LINEA_PARTIDA)
    expect(
      resultado.propias.find((cada) => cada.codigo === 'MEDIA')?.precio,
    ).toBe(5)
    expect(resultado.ajenas[0]?.precio).toBe(5)
    expect(miles(resultado.ajenas[0]?.cantidad ?? 0)).toBe(500)
  })

  it('rechaza una mitad vacía y no altera el origen', () => {
    const origen = [linea('CODO', 4, 180), linea('TEE', 1, 90)]
    const foto = structuredClone(origen)

    const todoSeQueda = partirPedido(
      origen,
      origen.map((cada) => ({ codigo: cada.codigo, seQueda: cada.cantidad })),
    )
    const todoSeVa = partirPedido(origen, todo(origen, 0))

    expect(todoSeQueda).toEqual({ ok: false, error: { tipo: 'mitad_vacia' } })
    expect(todoSeVa).toEqual({ ok: false, error: { tipo: 'mitad_vacia' } })
    expect(origen).toEqual(foto)
  })

  it('rechaza una cantidad fuera de la línea', () => {
    const origen = [linea('CODO', 4, 180), linea('TEE', 1, 90)]
    expect(
      partirPedido(origen, [
        { codigo: 'CODO', seQueda: 4.001 },
        { codigo: 'TEE', seQueda: 0 },
      ]),
    ).toEqual({
      ok: false,
      error: { tipo: 'cantidad_invalida', codigo: 'CODO' },
    })
    expect(
      partirPedido(origen, [
        { codigo: 'CODO', seQueda: -1 },
        { codigo: 'TEE', seQueda: 0 },
      ]),
    ).toEqual({
      ok: false,
      error: { tipo: 'cantidad_invalida', codigo: 'CODO' },
    })
    expect(origen[0]?.cantidad).toBe(4)
  })

  it('rechaza códigos repetidos, de más o de menos', () => {
    const origen = [linea('CODO', 2, 10), linea('CODO', 1, 10)]
    expect(
      partirPedido(origen, [{ codigo: 'CODO', seQueda: 1 }]),
    ).toMatchObject({
      ok: false,
      error: { tipo: 'codigo_duplicado', codigo: 'CODO' },
    })

    const unico = [linea('CODO', 2, 10)]
    expect(
      partirPedido(unico, [
        { codigo: 'CODO', seQueda: 1 },
        { codigo: 'CODO', seQueda: 0 },
      ]),
    ).toMatchObject({ error: { tipo: 'codigo_duplicado', codigo: 'CODO' } })
    expect(partirPedido(unico, [{ codigo: 'OTRO', seQueda: 1 }])).toEqual({
      ok: false,
      error: { tipo: 'reparto_ajeno', codigo: 'OTRO' },
    })
    expect(partirPedido(unico, [])).toEqual({
      ok: false,
      error: { tipo: 'reparto_incompleto', codigo: 'CODO' },
    })
  })

  it('la vista previa muestra un lado en cero sin mutar el origen', () => {
    const origen = [linea('CODO', 4, 180)]
    const vista = repartirCantidades(origen, [{ codigo: 'CODO', seQueda: 4 }])
    expect(vista.ok).toBe(true)
    if (!vista.ok) return
    expect(vista.ajenas).toEqual([])
    expect(vista.propias[0]?.cantidad).toBe(4)
    expect(calcularTotal(vista.propias)).toBe(calcularTotal(origen))
    expect(partirPedido(origen, [{ codigo: 'CODO', seQueda: 4 }]).ok).toBe(
      false,
    )
  })
})
