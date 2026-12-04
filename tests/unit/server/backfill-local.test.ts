import { describe, expect, it } from 'vitest'
import { aplicarBackfill } from '../../../src/server/cotizaciones/backfill-local.ts'

describe('plan de backfill del local', () => {
  it('escribe solo la pendiente sin local y no cambia la que ya tiene origen', () => {
    const plan = aplicarBackfill(
      [
        {
          id: 'ya',
          estado: 'pendiente',
          local: 'paruro',
          creadoPor: 'vendedor-lampa',
        },
        {
          id: 'nueva',
          estado: 'pendiente',
          local: null,
          creadoPor: 'vendedor-lampa',
        },
        {
          id: 'cerrada',
          estado: 'convertida',
          local: null,
          creadoPor: 'vendedor-lampa',
        },
      ],
      () => ({
        estado: 'local',
        local: 'lampa',
        establecimientoId: 'est-lampa',
      }),
    )
    expect(plan.escrituras).toEqual([
      {
        id: 'nueva',
        local: 'lampa',
        establecimientoId: 'est-lampa',
      },
    ])
    expect(plan.omitidas['ya_tiene_local']).toBe(1)
    expect(plan.omitidas['no_pendiente']).toBe(1)
  })
})
