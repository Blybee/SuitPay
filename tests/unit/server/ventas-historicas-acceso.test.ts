import { describe, expect, it } from 'vitest'
import type { Identidad } from '../../../src/server/auth/verificar.ts'
import {
  consultarResumenesHistoricos,
  previsualizarVentasHistoricas,
} from '../../../src/server/ventas-historicas/operaciones.ts'
import { pdfDeVentasHistoricas } from '../../ayudas/pdf-ventas-historicas.ts'

const jefe: Identidad = { uid: 'jefe-1', rol: 'jefe', nombre: 'Jefe' }
const vendedor: Identidad = {
  uid: 'vendedor-1',
  rol: 'vendedor',
  nombre: 'Ana',
}
const administrador: Identidad = {
  uid: 'admin-1',
  rol: 'administrador',
  nombre: 'Ada',
}

describe('quién importa y quién consulta el histórico', () => {
  it('un jefe no importa, aunque el PDF esté vacío', async () => {
    await expect(
      previsualizarVentasHistoricas(new Uint8Array(), jefe),
    ).rejects.toMatchObject({ codigo: 'rol_insuficiente' })
  })

  it('un vendedor no consulta', async () => {
    await expect(
      consultarResumenesHistoricos('lampa', vendedor),
    ).rejects.toMatchObject({ codigo: 'rol_insuficiente' })
  })

  it('el administrador ve el total nacional impreso del fixture', async () => {
    const vista = await previsualizarVentasHistoricas(
      pdfDeVentasHistoricas(),
      administrador,
    )
    expect(vista.cuadra).toBe(true)
    expect(vista.diferencias).toEqual([])
    expect(vista.calculado.general.nacional.total).toBe(379_591_629)
    expect(vista.impreso.general.extranjera.total).toBe(2_710)
    expect(vista.bytesMesMasGrande).toBeGreaterThan(0)
  })
})
