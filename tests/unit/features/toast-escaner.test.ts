import { describe, expect, it } from 'vitest'
import {
  desplazamientoAnteriorBajoPestanas,
  desplazamientoDelToastEscaner,
} from '../../../src/features/escaner/toast-escaner.ts'

describe('toast de /scanner bajo 1024 px', () => {
  it('queda bajo la tarjeta de Total del Día, no bajo las pestañas', () => {
    const fondoPestanas = 124
    const fondoMontoTotal = 248
    const fondoSelector = 268
    const fondoTarjetaTotal = 292
    const top = desplazamientoDelToastEscaner({
      anchoVentana: 390,
      fondoPestanas,
      fondoMontoTotal,
      fondoSelector,
      fondoTarjetaTotal,
    })
    expect(top).toBe(300)
    expect(top).toBeGreaterThan(fondoTarjetaTotal)
    expect(top).toBeGreaterThan(fondoMontoTotal)
    expect(top).toBeGreaterThan(fondoSelector)

    const anterior = desplazamientoAnteriorBajoPestanas(fondoPestanas)
    expect(anterior).toBe(132)
    expect(anterior).toBeLessThan(fondoMontoTotal)
    expect(anterior).toBeLessThan(fondoSelector)
    expect(anterior).toBeLessThan(fondoTarjetaTotal)
  })

  it('a 768 también baja bajo el selector, no solo bajo las pestañas', () => {
    const top = desplazamientoDelToastEscaner({
      anchoVentana: 768,
      fondoPestanas: 71,
      fondoMontoTotal: 168,
      fondoSelector: 188,
      fondoTarjetaTotal: 210,
    })
    expect(top).toBe(218)
    expect(desplazamientoAnteriorBajoPestanas(71)).toBe(79)
    expect(desplazamientoAnteriorBajoPestanas(71)).toBeLessThan(188)
  })

  it('en Cierre, sin tarjeta de total, queda bajo las pestañas', () => {
    expect(
      desplazamientoDelToastEscaner({
        anchoVentana: 390,
        fondoPestanas: 124,
        fondoMontoTotal: null,
        fondoSelector: null,
        fondoTarjetaTotal: null,
      }),
    ).toBe(132)
  })

  it('a 1440 no desplaza el toast', () => {
    expect(
      desplazamientoDelToastEscaner({
        anchoVentana: 1440,
        fondoPestanas: 71,
        fondoMontoTotal: 168,
        fondoSelector: 188,
        fondoTarjetaTotal: 210,
      }),
    ).toBeNull()
  })
})
