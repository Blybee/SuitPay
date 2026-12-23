import { describe, expect, it } from 'vitest'
import { formatVentasDelSistema } from '../../../src/features/escaner/cierre-caja.tsx'

describe('campo Ventas del cierre', () => {
  it('muestra 167.50 y 0.00, no 167.5 ni 0', () => {
    expect(formatVentasDelSistema(167.5)).toBe('167.50')
    expect(formatVentasDelSistema(167.5)).not.toBe('167.5')
    expect(formatVentasDelSistema(0)).toBe('0.00')
    expect(formatVentasDelSistema(0)).not.toBe('0')
  })
})
