import { describe, expect, it } from 'vitest'
import { itemsParaRol } from '../../../src/ui/componentes/BarraLateral.tsx'
import { degradacionParaRuta } from '../../../src/features/degradacion/estado.ts'

describe('menú de Pagos', () => {
  it('jefe y administrador tienen Pagos; el vendedor no', () => {
    expect(itemsParaRol('jefe').map((item) => item.to)).toContain('/scanner/pagos')
    expect(itemsParaRol('administrador').map((item) => item.to)).toContain(
      '/scanner/pagos',
    )
    expect(itemsParaRol('cajero').map((item) => item.to)).toContain(
      '/scanner/pagos',
    )
    expect(itemsParaRol('vendedor').map((item) => item.to)).not.toContain(
      '/scanner/pagos',
    )
  })
})

describe('banda sin conexión en Pagos', () => {
  const red = {
    causa: 'red' as const,
    desde: 1,
    capacidadPerdida: 'Sin conexión: no se puede emitir ni guardar cotizaciones.',
    loQueSiFunciona:
      'Puedes seguir armando el pedido; no se pierde. Prueba con el wifi del teléfono.',
  }

  it('en /scanner/pagos no habla de emitir ni de cotizaciones', () => {
    const vista = degradacionParaRuta(red, '/scanner/pagos')
    expect(vista?.capacidadPerdida).toBe(
      'Sin conexión: no se pueden leer los pagos recibidos.',
    )
    expect(vista?.capacidadPerdida).not.toMatch(/emitir|cotizaciones/)
  })

  it('en el mostrador conserva el aviso de emitir', () => {
    expect(degradacionParaRuta(red, '/')?.capacidadPerdida).toBe(
      'Sin conexión: no se puede emitir ni guardar cotizaciones.',
    )
  })
})
