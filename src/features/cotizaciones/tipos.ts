import type { Centimos, LineaDePedido } from '../../domain/totales/calculo.ts'
import type { Local } from '../../domain/locales/mapa.ts'
import type { ClienteDelPedido } from '../pedido/almacen.ts'

/** Solo `pendiente` mientras el documento existe (FR-019). */
export type EstadoDeCotizacion = 'pendiente'

export type CanalDeCotizacion = 'general' | 'vecino'

export interface LineaDeCotizacion extends LineaDePedido {}

export interface Cotizacion {
  readonly id: string
  readonly numero: number
  readonly estado: EstadoDeCotizacion
  readonly canal: CanalDeCotizacion
  /** Obligatorio si `canal === 'vecino'`; etiqueta del tab interno. */
  readonly aliasVecino: string | null
  readonly cliente: ClienteDelPedido | null
  readonly lineas: readonly LineaDeCotizacion[]
  readonly total: Centimos
  readonly creadoPor: string
  readonly creadoEn: Date
  readonly actualizadoEn: Date | null
  /** Celular del vecino (canal vecino). Ausente en cotizaciones generales. */
  readonly telefonoVecino: string | null
  /** Contador de generación del pedido vivo (canal vecino). */
  readonly generacionPedido: number
  /** Día civil America/Lima del pedido vivo. Nulo en documentos previos. */
  readonly diaCivilLineas: string | null
  /** Suma de deudas archivadas (céntimos). */
  readonly totalDeudas: number
  /**
   * Local del creador. Inmutable. Nulo en cotizaciones anteriores al
   * desglose por local y en las de quien no emite.
   */
  readonly local: Local | null
  readonly establecimientoId: string | null
}
