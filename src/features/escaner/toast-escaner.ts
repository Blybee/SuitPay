/**
 * Posición del toast en /scanner.
 * Queda 8 px bajo el más bajo entre pestañas, Total del Día, botón de
 * escaneo y el título «Últimos pagos». En Cierre, sin esos controles,
 * bajo 1024 px queda bajo las pestañas; desde 1024 px no se desplaza.
 */

export const ANCHO_TOAST_ESCANER_PX = 1024
export const HUECO_TOAST_ESCANER_PX = 8

export function desplazamientoDelToastEscaner(entrada: {
  readonly anchoVentana: number
  readonly fondoPestanas: number
  readonly fondoMontoTotal: number | null
  readonly fondoSelector: number | null
  readonly fondoTarjetaTotal: number | null
  readonly fondoBotonEscanear: number | null
  readonly fondoUltimosPagos: number | null
}): number | null {
  if (
    entrada.anchoVentana >= ANCHO_TOAST_ESCANER_PX &&
    entrada.fondoBotonEscanear === null
  ) {
    return null
  }
  const fondos = [entrada.fondoPestanas]
  if (entrada.fondoMontoTotal !== null) fondos.push(entrada.fondoMontoTotal)
  if (entrada.fondoSelector !== null) fondos.push(entrada.fondoSelector)
  if (entrada.fondoTarjetaTotal !== null) fondos.push(entrada.fondoTarjetaTotal)
  if (entrada.fondoBotonEscanear !== null) {
    fondos.push(entrada.fondoBotonEscanear)
  }
  if (entrada.fondoUltimosPagos !== null) {
    fondos.push(entrada.fondoUltimosPagos)
  }
  return Math.max(
    HUECO_TOAST_ESCANER_PX,
    Math.ceil(Math.max(...fondos) + HUECO_TOAST_ESCANER_PX),
  )
}

/** Posición de la cuarta pasada: bajo la tarjeta de Total del Día. */
export function desplazamientoAnteriorBajoTotal(entrada: {
  readonly fondoPestanas: number
  readonly fondoMontoTotal: number | null
  readonly fondoSelector: number | null
  readonly fondoTarjetaTotal: number | null
}): number {
  const fondos = [entrada.fondoPestanas]
  if (entrada.fondoMontoTotal !== null) fondos.push(entrada.fondoMontoTotal)
  if (entrada.fondoSelector !== null) fondos.push(entrada.fondoSelector)
  if (entrada.fondoTarjetaTotal !== null) fondos.push(entrada.fondoTarjetaTotal)
  return Math.max(
    HUECO_TOAST_ESCANER_PX,
    Math.ceil(Math.max(...fondos) + HUECO_TOAST_ESCANER_PX),
  )
}
