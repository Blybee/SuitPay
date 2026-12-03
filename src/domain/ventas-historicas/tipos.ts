/**
 * Ventas del sistema de escritorio. No son comprobantes de SuitPay:
 * viven en otra colección y no se emiten.
 */

export const LOCALES_HISTORICOS = ['lampa', 'paruro'] as const
export type LocalHistorico = (typeof LOCALES_HISTORICOS)[number]

export interface CeldaHistorica {
  readonly valor: number
  readonly igv: number
  readonly total: number
}

export interface MontosHistoricos {
  readonly nacional: CeldaHistorica
  readonly extranjera: CeldaHistorica
}

export interface ComprobanteHistorico {
  readonly fecha: string
  readonly local: LocalHistorico
  readonly tipo: string
  readonly serie: string
  readonly numero: string
  readonly cliente: string
  readonly estado: 'emitido' | 'anulado'
  readonly montos: MontosHistoricos
}

export type CampoDeMonto =
  | 'nacional.valor'
  | 'nacional.igv'
  | 'nacional.total'
  | 'extranjera.valor'
  | 'extranjera.igv'
  | 'extranjera.total'

export interface DiferenciaDeCuadre {
  readonly ambito: 'tipo' | 'general' | 'meses'
  readonly tipo?: string
  readonly campo: CampoDeMonto
  readonly impreso: number
  readonly calculado: number
}

export interface TotalesHistoricos {
  readonly general: MontosHistoricos
  readonly porTipo: readonly {
    readonly tipo: string
    readonly montos: MontosHistoricos
  }[]
}

export interface MesHistorico {
  readonly id: string
  readonly local: LocalHistorico
  readonly periodo: string
  readonly comprobantes: readonly ComprobanteHistorico[]
  readonly totales: TotalesHistoricos
}

export interface InformeDeVentasHistoricas {
  readonly comprobantes: readonly ComprobanteHistorico[]
  readonly impreso: TotalesHistoricos
  readonly calculado: TotalesHistoricos
  readonly meses: readonly MesHistorico[]
  readonly sumaMeses: MontosHistoricos
  readonly diferencias: readonly DiferenciaDeCuadre[]
  readonly filasSinLocal: number
  readonly localDelArchivo: LocalHistorico | null
  readonly cuadra: boolean
}
