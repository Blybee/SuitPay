import { describe, expect, it } from 'vitest'
import {
  mensajeDeErrorDeCierre,
  textoDeVentas,
} from '../../../src/domain/escaner/cierre-caja.ts'

describe('formato del campo Ventas', () => {
  it('precarga 167.5 como 167.50 y 0 como 0.00', () => {
    expect(textoDeVentas(167.5)).toBe('167.50')
    expect(textoDeVentas(167.5)).not.toBe('167.5')
    expect(textoDeVentas(0)).toBe('0.00')
    expect(textoDeVentas(0)).not.toBe('0')
  })
})

describe('error de permiso del cierre', () => {
  it('añade a quién pedir el acceso y no altera otros errores', () => {
    expect(
      mensajeDeErrorDeCierre(
        'Tu usuario no tiene permiso para esta operación.',
      ),
    ).toBe(
      'Tu usuario no tiene permiso para esta operación. Pide el acceso al administrador.',
    )
    expect(mensajeDeErrorDeCierre('No se pudo guardar el cierre.')).toBe(
      'No se pudo guardar el cierre.',
    )
  })
})
