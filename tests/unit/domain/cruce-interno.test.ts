import { describe, expect, it } from 'vitest'
import {
  confirmarPropuesta,
  instanteDeCobroEnLima,
  proponerCruces,
} from '../../../src/domain/conciliacion/cruce-interno.ts'
import type {
  CobroParaCruce,
  VentaParaCruce,
} from '../../../src/domain/conciliacion/cruce-interno.ts'
import { esquemaDeMedioDePago } from '../../../src/domain/esquemas/comunes.ts'

const T0_CRUDO = instanteDeCobroEnLima('2026-12-23', '10:00')
if (T0_CRUDO === null) throw new Error('hora de prueba inválida')
const T0 = T0_CRUDO

function venta(
  cambios: Partial<VentaParaCruce> & Pick<VentaParaCruce, 'id'>,
): VentaParaCruce {
  return {
    totalCentimos: 2500,
    medio: 'yape',
    sucursal: 'lampa',
    emitidoEnMs: T0,
    condicion: 'contado',
    anulada: false, // pragma: allowlist secret
    etiqueta: cambios.id,
    ...cambios,
  }
}

function cobro(
  cambios: Partial<CobroParaCruce> & Pick<CobroParaCruce, 'id'>,
): CobroParaCruce {
  return {
    montoCentimos: 2500,
    medio: 'yape',
    sucursal: 'lampa',
    instanteMs: T0 + 2 * 60_000,
    ...cambios,
  }
}

describe('cruce interno de cobros', () => {
  it('no propone una venta si el monto no es exacto', () => {
    const [propuesta] = proponerCruces(
      [venta({ id: 'v1', totalCentimos: 2500 })],
      [cobro({ id: 'c1', montoCentimos: 2501 })],
    )
    expect(propuesta?.ventaId).toBeNull()
    expect(propuesta?.candidatos).toEqual([])
  })

  it('deja el efectivo fuera aunque el monto y la hora coincidan', () => {
    const [propuesta] = proponerCruces(
      [venta({ id: 'v-efectivo', medio: 'efectivo' })],
      [cobro({ id: 'c1' })],
    )
    expect(propuesta?.ventaId).toBeNull()
  })

  it('marca como ambiguas dos ventas del mismo monto y medio en minutos cercanos', () => {
    const propuestas = proponerCruces(
      [
        venta({ id: 'v1', emitidoEnMs: T0 }),
        venta({ id: 'v2', emitidoEnMs: T0 + 3 * 60_000 }),
      ],
      [cobro({ id: 'c1', instanteMs: T0 + 60_000 })],
    )
    expect(propuestas[0]?.ambiguo).toBe(true)
    expect(propuestas[0]?.certeza).toBe('ambigua')
    expect(propuestas[0]?.certeza).not.toBe('alta')
  })

  it('si dos candidatos quedan parejos la certeza no es alta', () => {
    const [propuesta] = proponerCruces(
      [
        venta({ id: 'v1', emitidoEnMs: T0 }),
        venta({ id: 'v2', emitidoEnMs: T0 + 4 * 60_000 }),
      ],
      [cobro({ id: 'c1', instanteMs: T0 + 2 * 60_000 })],
    )
    expect(propuesta?.candidatos).toHaveLength(2)
    expect(propuesta?.certeza).not.toBe('alta')
    expect(propuesta?.ambiguo).toBe(true)
  })

  it('la propuesta nunca queda confirmada sin acción humana', () => {
    const [propuesta] = proponerCruces(
      [venta({ id: 'v1' })],
      [cobro({ id: 'c1' })],
    )
    expect(propuesta?.estado).toBe('propuesto')
    expect(propuesta?.ventaId).toBe('v1')
    expect(() =>
      confirmarPropuesta({
        propuesta: propuesta!,
        decididoPor: '',
      }),
    ).toThrow(/persona identificada/)
    const confirmado = confirmarPropuesta({
      propuesta: propuesta!,
      decididoPor: 'cajero-1',
    })
    expect(confirmado.estado).toBe('confirmado')
    expect(confirmado.decididoPor).toBe('cajero-1')
  })

  it('un candidato único y cercano sí puede salir con certeza alta', () => {
    const [propuesta] = proponerCruces(
      [venta({ id: 'v1' })],
      [cobro({ id: 'c1' })],
    )
    expect(propuesta?.certeza).toBe('alta')
    expect(propuesta?.ambiguo).toBe(false) // pragma: allowlist secret
  })
})

describe('medio de pago de la venta', () => {
  it('acepta yape y plin tal cual, sin pasarlos a billetera', () => {
    expect(
      esquemaDeMedioDePago.parse({ medio: 'yape', montoRecibido: 2500 }).medio,
    ).toBe('yape')
    expect(
      esquemaDeMedioDePago.parse({ medio: 'plin', montoRecibido: 1800 }).medio,
    ).toBe('plin')
    expect(
      esquemaDeMedioDePago.safeParse({ medio: 'digital', montoRecibido: 100 })
        .success,
    ).toBe(false) // pragma: allowlist secret
  })
})
