/**
 * Desglose tributario de un comprobante, en céntimos.
 *
 * Sale de lo que calculó el emisor electrónico (respuesta o XML). No se
 * obtiene dividiendo el total entre 1.18.
 */

export interface DesgloseTributario {
  readonly baseImponibleCentimos: number
  readonly igvCentimos: number
  readonly exoneradoCentimos: number
  readonly inafectoCentimos: number
  readonly icbperCentimos: number
  readonly totalCentimos: number
}
