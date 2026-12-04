import { describe, expect, it } from 'vitest'
import { filtrarPorLocal } from '../../../src/domain/locales/mapa.ts'

const LISTA = [
  { id: 'lampa', local: 'lampa' as const },
  { id: 'paruro', local: 'paruro' as const },
  { id: 'vieja', local: null },
]

describe('filtro de cotizaciones por local', () => {
  it('Lampa no muestra Paruro ni las que no tienen local', () => {
    expect(filtrarPorLocal(LISTA, 'lampa').map((cada) => cada.id)).toEqual([
      'lampa',
    ])
  })

  it('Todas incluye el otro local y las pendientes sin local', () => {
    expect(filtrarPorLocal(LISTA, 'todas').map((cada) => cada.id)).toEqual([
      'lampa',
      'paruro',
      'vieja',
    ])
  })
})
