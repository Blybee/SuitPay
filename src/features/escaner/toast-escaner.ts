/**
 * Posición del toast en /scanner por debajo de 1024 px.
 * Queda 8 px bajo el más bajo entre pestañas, monto de Total del Día,
 * selector OCR/IA y la tarjeta que los contiene.
 */

export const ANCHO_TOAST_ESCANER_PX = 1024
export const HUECO_TOAST_ESCANER_PX = 8

export function desplazamientoDelToastEscaner(entrada: {
  readonly anchoVentana: number
  readonly fondoPestanas: number
  readonly fondoMontoTotal: number | null
  readonly fondoSelector: number | null
  readonly fondoTarjetaTotal: number | null
}): number | null {
  if (entrada.anchoVentana >= ANCHO_TOAST_ESCANER_PX) return null
  const fondos = [entrada.fondoPestanas]
  if (entrada.fondoMontoTotal !== null) fondos.push(entrada.fondoMontoTotal)
  if (entrada.fondoSelector !== null) fondos.push(entrada.fondoSelector)
  if (entrada.fondoTarjetaTotal !== null) fondos.push(entrada.fondoTarjetaTotal)
  return Math.max(
    HUECO_TOAST_ESCANER_PX,
    Math.ceil(Math.max(...fondos) + HUECO_TOAST_ESCANER_PX),
  )
}

/** Posición de la tercera pasada: solo bajo las pestañas. */
export function desplazamientoAnteriorBajoPestanas(
  fondoPestanas: number,
): number {
  return Math.max(
    HUECO_TOAST_ESCANER_PX,
    Math.ceil(fondoPestanas + HUECO_TOAST_ESCANER_PX),
  )
}
