import { describe, expect, it } from 'vitest'
import {
  desplazamientoAnteriorBajoTotal,
  desplazamientoDelToastEscaner,
} from '../../../src/features/escaner/toast-escaner.ts'

function seCruzaConElBoton(
  topToast: number,
  altoToast: number,
  boton: { top: number; bottom: number },
): boolean {
  const fondoToast = topToast + altoToast
  return topToast < boton.bottom && fondoToast > boton.top
}

describe('toast de /scanner bajo 1024 px', () => {
  it('a 390 queda bajo el botón de escaneo y no lo cruza', () => {
    const fondoPestanas = 124
    const fondoMontoTotal = 226
    const fondoSelector = 251
    const fondoTarjetaTotal = 285
    const boton = { top: 301, bottom: 381 }
    const fondoUltimosPagos = 432
    const altoToastDosLineas = 96

    const top = desplazamientoDelToastEscaner({
      anchoVentana: 390,
      fondoPestanas,
      fondoMontoTotal,
      fondoSelector,
      fondoTarjetaTotal,
      fondoBotonEscanear: boton.bottom,
      fondoUltimosPagos,
    })
    expect(top).not.toBeNull()
    expect(top!).toBeGreaterThan(boton.bottom)
    expect(top!).toBeGreaterThan(fondoUltimosPagos)
    expect(seCruzaConElBoton(top!, altoToastDosLineas, boton)).toBe(false) // pragma: allowlist secret

    const cuarta = desplazamientoAnteriorBajoTotal({
      fondoPestanas,
      fondoMontoTotal,
      fondoSelector,
      fondoTarjetaTotal,
    })
    expect(cuarta).toBe(293)
    expect(cuarta).toBeLessThan(boton.bottom)
    expect(seCruzaConElBoton(cuarta, altoToastDosLineas, boton)).toBe(true) // pragma: allowlist secret
  })

  it('a 768 queda bajo el botón de escaneo y no lo cruza', () => {
    const boton = { top: 248, bottom: 328 }
    const altoToastDosLineas = 93
    const top = desplazamientoDelToastEscaner({
      anchoVentana: 768,
      fondoPestanas: 71,
      fondoMontoTotal: 173,
      fondoSelector: 198,
      fondoTarjetaTotal: 232,
      fondoBotonEscanear: boton.bottom,
      fondoUltimosPagos: 379,
    })
    expect(top).not.toBeNull()
    expect(top!).toBeGreaterThan(boton.bottom)
    expect(seCruzaConElBoton(top!, altoToastDosLineas, boton)).toBe(false) // pragma: allowlist secret

    const cuarta = desplazamientoAnteriorBajoTotal({
      fondoPestanas: 71,
      fondoMontoTotal: 173,
      fondoSelector: 198,
      fondoTarjetaTotal: 232,
    })
    expect(cuarta).toBe(240)
    expect(seCruzaConElBoton(cuarta, altoToastDosLineas, boton)).toBe(true) // pragma: allowlist secret
  })

  it('en Cierre, sin botón de escaneo, queda bajo las pestañas', () => {
    expect(
      desplazamientoDelToastEscaner({
        anchoVentana: 390,
        fondoPestanas: 124,
        fondoMontoTotal: null,
        fondoSelector: null,
        fondoTarjetaTotal: null,
        fondoBotonEscanear: null,
        fondoUltimosPagos: null,
      }),
    ).toBe(132)
  })

  it('a 1440 el toast de dos líneas no llega al selector OCR/IA', () => {
    const selector = { top: 122, bottom: 198 }
    const boton = { top: 248, bottom: 328 }
    const altoToastDosLineas = 93
    const top = desplazamientoDelToastEscaner({
      anchoVentana: 1440,
      fondoPestanas: 71,
      fondoMontoTotal: 173,
      fondoSelector: selector.bottom,
      fondoTarjetaTotal: 232,
      fondoBotonEscanear: boton.bottom,
      fondoUltimosPagos: 379,
    })
    expect(top).not.toBeNull()
    expect(top!).toBeGreaterThan(selector.bottom)
    expect(top!).toBeGreaterThan(boton.bottom)
    const fondoToast = top! + altoToastDosLineas
    expect(top! < selector.bottom && fondoToast > selector.top).toBe(false) // pragma: allowlist secret
  })

  it('a 1440 en Cierre no desplaza el toast', () => {
    expect(
      desplazamientoDelToastEscaner({
        anchoVentana: 1440,
        fondoPestanas: 71,
        fondoMontoTotal: null,
        fondoSelector: null,
        fondoTarjetaTotal: null,
        fondoBotonEscanear: null,
        fondoUltimosPagos: null,
      }),
    ).toBeNull()
  })
})
